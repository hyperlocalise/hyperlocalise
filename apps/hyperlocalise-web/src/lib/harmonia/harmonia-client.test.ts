/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { create, fromBinary, toBinary, type MessageInitShape } from "@bufbuild/protobuf";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { HarmoniaClient, type TranslationView } from "./harmonia-client";
import { IndexedDbReplica } from "./indexed-db-replica";
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
} from "./gen/harmonia/v1/envelope_pb";
import { ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { RejectReason } from "./gen/harmonia/v1/mutation_pb";
import {
  PullRequestSchema,
  PullResponseSchema,
  PushRequestSchema,
  PushResponseSchema,
} from "./gen/harmonia/v1/http_pb";
import { HARMONIA_PROTOCOL_VERSION } from "./codec";

const owner = { userId: "alice", organizationId: "org" };
const scope = create(ScopeSchema, {
  organizationId: "org",
  projectId: "project",
  fileId: "file",
  branch: "main",
  locale: "fr",
});
const record = (keyId: string, text: string, version: number) => ({
  entity: {
    case: "translation" as const,
    value: { keyId, id: keyId, locale: "fr", text, version: BigInt(version) },
  },
});
const sockets: Socket[] = [];
class Socket {
  onopen?: () => void;
  onclose?: (() => void) | null;
  onmessage?: (event: { data: Uint8Array }) => void;
  sent: ClientMessage["body"][] = [];
  constructor(readonly url: string) {
    sockets.push(this);
    queueMicrotask(() => this.onopen?.());
  }
  close() {
    this.onclose?.();
  }
  send(data: Uint8Array) {
    const { body } = fromBinary(ClientMessageSchema, data);
    this.sent.push(body);
    if (body.case === "ping") this.reply({ case: "pong", value: { nonce: body.value.nonce } });
  }
  reply(body: MessageInitShape<typeof ServerMessageSchema>["body"]) {
    this.onmessage?.({
      data: toBinary(ServerMessageSchema, create(ServerMessageSchema, { body })),
    });
  }
  welcome(userId = owner.userId) {
    this.reply({
      case: "welcome",
      value: {
        protocolVersion: HARMONIA_PROTOCOL_VERSION,
        authenticated: {
          userId,
          expiresAt: { seconds: BigInt(Math.floor(Date.now() / 1000) + 60) },
        },
      },
    });
  }
  messages<K extends ClientMessage["body"]["case"]>(kind: K) {
    return this.sent.flatMap((body) =>
      body.case === kind
        ? [body.value as Extract<ClientMessage["body"], { case: K }>["value"]]
        : [],
    );
  }
  snapshot(records: ReturnType<typeof record>[], complete = true) {
    this.reply({
      case: "snapshot",
      value: {
        subscriptionId: this.messages("subscribe").at(-1)!.subscriptionId,
        cursor: complete ? "c1" : "",
        records,
        complete,
      },
    });
  }
}
const clients: HarmoniaClient[] = [];
const rejected = vi.fn();
const errors = vi.fn();
const session = vi.fn(async (refresh: boolean) => ({
  ...owner,
  token: refresh ? "fresh" : "first",
}));
function client() {
  const instance = new HarmoniaClient({
    owner,
    version: "1.0.0",
    baseUrl: "https://api.example.org",
    session,
    replica: new IndexedDbReplica(),
    onError: errors,
    onRejected: rejected,
  });
  clients.push(instance);
  return instance;
}
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("WebSocket", Socket);
});
afterEach(() => {
  for (const instance of clients) instance.close();
  clients.length = 0;
  sockets.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});
async function connect(instance: HarmoniaClient) {
  await instance.start();
  const socket = sockets.at(-1)!;
  await vi.waitFor(() => expect(socket.sent[0]?.case).toBe("hello"));
  socket.welcome();
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(1));
  return socket;
}

it("shares a scope, stages pages, ignores stale versions and duplicate deltas, then renews in band", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "setInterval", "clearInterval", "clearTimeout", "Date"],
  });
  const instance = client();
  let view: TranslationView;
  const stop = instance.subscribe(scope, (v) => {
    view = v;
  });
  const other = instance.subscribe({ ...scope }, vi.fn());
  const socket = await connect(instance);
  expect(socket.url).toBe("wss://api.example.org/v1/harmonia/connect");
  expect(socket.messages("hello")[0].sessionToken).toBe("first");
  socket.snapshot([record("a", "A", 1)], false);
  expect(view!.rows.size).toBe(0);
  socket.snapshot([record("b", "B", 1)]);
  await vi.waitFor(() => expect(view.rows.size).toBe(2));
  const subscriptionId = socket.messages("subscribe")[0].subscriptionId;
  for (const [version, cursor] of [
    [3, "c2"],
    [3, "c2"],
    [2, "c3"],
  ] as const) {
    socket.reply({
      case: "delta",
      value: {
        subscriptionId,
        cursor,
        changes: [{ change: { case: "upsert", value: record("a", "v" + version, version) } }],
      },
    });
  }
  await vi.waitFor(async () =>
    expect((await new IndexedDbReplica().load(owner, scope)).cursor).toBe("c3"),
  );
  expect(view!.rows.get("a")?.text).toBe("v3");
  await vi.advanceTimersByTimeAsync(30000);
  expect(socket.messages("authenticate")[0].sessionToken).toBe("fresh");
  stop();
  await instance.start();
  expect(socket.messages("unsubscribe")).toHaveLength(0);
  other();
  await vi.waitFor(() => expect(socket.messages("unsubscribe")).toHaveLength(1));
});

it("replays offline edits after sign-in, reports conflicts, and retries a lost receipt exactly once on the server", async () => {
  const first = client();
  let view: TranslationView;
  const observe = (v: TranslationView) => {
    view = v;
  };
  first.subscribe(scope, observe);
  const initial = await connect(first);
  initial.snapshot([record("a", "old", 1), record("b", "old", 1)]);
  await vi.waitFor(() => expect(view.rows.size).toBe(2));
  initial.close();
  await first.saveTranslation(scope, "a", "mine", BigInt(1));
  await first.saveTranslation(scope, "c", "new", BigInt(0));
  expect(view!.rows.get("a")?.text).toBe("mine");
  first.close();
  const db = new IndexedDbReplica();
  expect((await db.queue({ ...owner, userId: "bob" })).edits).toHaveLength(0);
  expect((await db.queue({ ...owner, organizationId: "other" })).edits).toHaveLength(0);
  const second = client();
  second.subscribe(scope, observe);
  const socket = await connect(second);
  const sub = socket.messages("subscribe")[0];
  expect(sub.cursor).toBe("c1");
  const remote = [record("a", "theirs", 2), record("b", "remote", 2)];
  socket.reply({
    case: "delta",
    value: {
      subscriptionId: sub.subscriptionId,
      cursor: "c2",
      changes: remote.map((value) => ({ change: { case: "upsert", value } })),
    },
  });
  await vi.waitFor(() => expect(view.rows.get("b")?.text).toBe("remote"));
  expect(view!.rows.get("a")?.text).toBe("mine");
  const [conflict] = socket.messages("push")[0].mutations;
  expect(conflict.baseVersion).toBe(BigInt(1));
  socket.reply({
    case: "pushResult",
    value: {
      results: [
        {
          mutationId: conflict.mutationId,
          counter: conflict.counter,
          outcome: {
            case: "rejected",
            value: { reason: RejectReason.CONFLICT, current: remote[0] },
          },
        },
      ],
    },
  });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  expect(rejected).toHaveBeenCalledWith(
    expect.objectContaining({
      mutation: expect.objectContaining({ mutationId: conflict.mutationId }),
    }),
    expect.objectContaining({ reason: RejectReason.CONFLICT }),
  );
  const receipts = new Map<string, string>();
  let commits = 0;
  function commit(peer: Socket) {
    const [edit] = peer.messages("push").at(-1)!.mutations;
    if (!receipts.has(edit.mutationId) && edit.intent.case === "saveTranslation") {
      receipts.set(edit.mutationId, edit.intent.value.text);
      commits++;
    }
    return edit;
  }
  const saved = commit(socket);
  socket.close();
  await vi.waitFor(() => expect(sockets.length).toBe(3), { timeout: 2000 });
  const retry = sockets[2];
  retry.welcome();
  await vi.waitFor(() => expect(retry.messages("push")).toHaveLength(1));
  expect(retry.messages("subscribe")[0].cursor).toBe("c2");
  expect(commit(retry)).toEqual(saved);
  expect(commits).toBe(1);
  for (let i = 0; i < 2; i++)
    retry.reply({
      case: "pushResult",
      value: {
        results: [
          {
            mutationId: saved.mutationId,
            counter: saved.counter,
            outcome: { case: "applied", value: { version: BigInt(1) } },
          },
        ],
      },
    });
  await vi.waitFor(() => expect(view.pending).toHaveLength(0));
  expect(view!.rows.get("a")?.text).toBe("theirs");
  expect(view!.rows.get("b")?.text).toBe("remote");
  expect(view!.rows.get("c")?.text).toBe(receipts.get(saved.mutationId));
  expect((await db.queue(owner)).edits).toHaveLength(0);
});

it("keeps edits through reset and rebases consecutive saves only after confirmation", async () => {
  const instance = client();
  const observe = vi.fn();
  instance.subscribe(scope, observe);
  const socket = await connect(instance);
  const { subscriptionId } = socket.messages("subscribe")[0];
  await instance.saveTranslation(scope, "a", "first", BigInt(0));
  await instance.saveTranslation(scope, "a", "second", BigInt(0));
  socket.reply({ case: "reset", value: { subscriptionId } });
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  expect(socket.messages("subscribe")[1].cursor).toBe("");
  socket.snapshot([]);
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(1));
  const [first] = socket.messages("push")[0].mutations;
  socket.reply({
    case: "pushResult",
    value: {
      results: [
        {
          mutationId: first.mutationId,
          outcome: { case: "applied", value: { version: BigInt(7) } },
        },
      ],
    },
  });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  expect(socket.messages("push")[1].mutations[0].baseVersion).toBe(BigInt(7));
  expect(observe.mock.lastCall?.[0].rows.get("a").text).toBe("second");
});

it("falls back to authenticated protobuf pull and push when sockets are blocked", async () => {
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    expect(init.credentials).toBe("omit");
    const bytes = init.body as Uint8Array;
    if (url.endsWith("/pull")) {
      const { hello, subscribe } = fromBinary(PullRequestSchema, bytes);
      expect(hello?.sessionToken).toBe("first");
      return new Response(
        new Uint8Array(
          toBinary(
            PullResponseSchema,
            create(PullResponseSchema, {
              messages: [
                {
                  body: {
                    case: "snapshot",
                    value: {
                      subscriptionId: subscribe?.subscriptionId,
                      cursor: "c1",
                      complete: true,
                    },
                  },
                },
              ],
            }),
          ),
        ),
      );
    }
    const { hello, push } = fromBinary(PushRequestSchema, bytes);
    expect(hello?.sessionToken).toBe("first");
    const mutationId = push?.mutations[0].mutationId;
    return new Response(
      new Uint8Array(
        toBinary(
          PushResponseSchema,
          create(PushResponseSchema, {
            message: {
              body: {
                case: "pushResult",
                value: {
                  results: [
                    { mutationId, outcome: { case: "applied", value: { version: BigInt(1) } } },
                  ],
                },
              },
            },
          }),
        ),
      ),
    );
  });
  vi.stubGlobal("fetch", fetcher);
  const instance = client();
  await instance.saveTranslation(scope, "a", "saved", BigInt(0));
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  await instance.start();
  await vi.waitFor(async () =>
    expect((await new IndexedDbReplica().queue(owner)).edits).toHaveLength(0),
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("spreads reconnects over half of the backoff", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  for (const [random, delay] of [
    [0, 250],
    [0.5, 375],
  ]) {
    const spy = vi.spyOn(Math, "random").mockReturnValue(random);
    const instance = client();
    await instance.start();
    const opened = sockets.length;
    sockets.at(-1)!.close();
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(sockets).toHaveLength(opened);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(sockets).toHaveLength(opened + 1));
    instance.close();
    spy.mockRestore();
  }
});

it("tries a WebSocket again after a while on HTTP", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "setInterval", "clearInterval", "clearTimeout", "Date"],
  });
  const instance = client();
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  await instance.start();
  expect(sockets).toHaveLength(2);
  errors.mockClear();
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  await vi.waitFor(() => expect(sockets).toHaveLength(3));
  expect(errors).not.toHaveBeenCalled();
  sockets[2].welcome();
  await instance.saveTranslation(scope, "a", "back", BigInt(0));
  await vi.waitFor(() => expect(sockets[2].messages("subscribe")).toHaveLength(1));
});

it("never sends the queue to a different authenticated user or session organization", async () => {
  const instance = client();
  await instance.saveTranslation(scope, "a", "private", BigInt(0));
  await instance.start();
  const socket = sockets[0];
  await vi.waitFor(() => expect(socket.messages("hello")).toHaveLength(1));
  socket.welcome("bob");
  await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(1));
  expect(socket.sent.map((body) => body.case)).toEqual(["hello"]);
  session.mockResolvedValueOnce({ ...owner, organizationId: "other", token: "wrong" });
  await client().start();
  await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(2));
  expect(sockets[1].sent).toEqual([]);
  expect((await new IndexedDbReplica().queue(owner)).edits).toHaveLength(1);
});

it("confirms a delta before its receipt without dropping the next edit", async () => {
  const instance = client();
  const observe = vi.fn();
  instance.subscribe(scope, observe);
  const socket = await connect(instance);
  socket.snapshot([]);
  const mutationId = await instance.saveTranslation(scope, "a", "one", BigInt(0));
  const next = await instance.saveTranslation(scope, "a", "two", BigInt(0));
  const { subscriptionId } = socket.messages("subscribe")[0];
  socket.reply({
    case: "delta",
    value: {
      subscriptionId,
      cursor: "c2",
      changes: [{ mutationId, change: { case: "upsert", value: record("a", "one", 1) } }],
    },
  });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  socket.reply({
    case: "pushResult",
    value: {
      results: [{ mutationId, outcome: { case: "applied", value: { version: BigInt(1) } } }],
    },
  });
  await instance.start();
  const queue = await new IndexedDbReplica().queue(owner);
  expect(queue.edits.map((edit) => edit.mutation.mutationId)).toEqual([next]);
  expect(queue.edits[0].mutation.baseVersion).toBe(BigInt(1));
  expect(observe.mock.lastCall?.[0].rows.get("a").text).toBe("two");
});
