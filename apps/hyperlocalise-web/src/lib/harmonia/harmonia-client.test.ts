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
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  FOCUS_INTERVAL_MS,
  HarmoniaClient,
  STABLE_AFTER_MS,
  type EditsState,
  type ScopeView,
} from "./harmonia-client";
import { HARMONIA_DATABASE, IndexedDbReplica } from "./indexed-db-replica";
import irisRc1Queue from "./recorded-queues/iris-1.0.0-rc.1.json";
import irisRc2Queue from "./recorded-queues/iris-1.0.0-rc.2.json";
import webQueue from "./recorded-queues/web-2026-12-27.json";
import { pendingEdit } from "./replica";
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
} from "./gen/harmonia/v1/envelope_pb";
import {
  CommentType,
  EntityKind,
  RecordSchema,
  TranslationStatus,
} from "./gen/harmonia/v1/entities_pb";
import { ErrorCode } from "./gen/harmonia/v1/error_pb";
import { ScopeKind, ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import { RejectReason } from "./gen/harmonia/v1/mutation_pb";
import {
  PullRequestSchema,
  PullResponseSchema,
  PushRequestSchema,
  PushResponseSchema,
} from "./gen/harmonia/v1/http_pb";
import type { DeltaSchema } from "./gen/harmonia/v1/delta_pb";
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
const applied = vi.fn();
const edits = vi.fn<(state: EditsState) => void>();
const errors = vi.fn();
const session = vi.fn(async (refresh: boolean) => ({
  ...owner,
  token: refresh ? "fresh" : "first",
}));
function client(person = owner, signIn = session) {
  const instance = new HarmoniaClient({
    owner: person,
    version: "1.0.0",
    baseUrl: "https://api.example.org",
    session: signIn,
    replica: new IndexedDbReplica(),
    onError: errors,
    onRejected: rejected,
    onApplied: applied,
    onEdits: edits,
  });
  clients.push(instance);
  return instance;
}
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.stubGlobal("WebSocket", Socket);
});
afterEach(() => {
  for (const instance of clients) instance.close();
  clients.length = 0;
  sockets.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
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
  let view: ScopeView;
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
  let view: ScopeView;
  const observe = (v: ScopeView) => {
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

it("does not say it is offline when a WebSocket is still blocked", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "setInterval", "clearInterval", "clearTimeout", "Date"],
  });
  const instance = client();
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  expect(edits.mock.lastCall?.[0].connection).toBe("offline");
  await instance.start();
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  await vi.waitFor(() => expect(sockets).toHaveLength(3));
  sockets[2].close();
  expect(edits.mock.lastCall?.[0].connection).toBe("connecting");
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

const entity = (value: MessageInitShape<typeof RecordSchema>["entity"]) => ({ entity: value });
const keyRecord = (id: string, version = 1, sourceText = "Hello") =>
  entity({ case: "key", value: { id, fileId: "file", sourceText, version: BigInt(version) } });
const commentRecord = (id: string, keyId: string) =>
  entity({ case: "comment", value: { id, keyId, locale: "fr", text: id, version: BigInt(1) } });
const lockRecord = (id: string, keyId: string) =>
  entity({ case: "segmentLock", value: { id, keyId, locale: "fr", version: BigInt(1) } });

function follow(instance: HarmoniaClient, target = scope) {
  const views: ScopeView[] = [];
  const stop = instance.subscribe(target, (view) => views.push(view));
  return { views, stop, last: () => views.at(-1)! };
}

function sendSnapshot(socket: Socket, records: MessageInitShape<typeof RecordSchema>[]) {
  socket.reply({
    case: "snapshot",
    value: {
      subscriptionId: socket.messages("subscribe").at(-1)!.subscriptionId,
      cursor: "c1",
      records,
      complete: true,
    },
  });
}

it("follows keys, comments and locks, and drops what a deleted key held", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [
    keyRecord("a"),
    keyRecord("b"),
    record("a", "A", 1),
    commentRecord("ca", "a"),
    commentRecord("cb", "b"),
    lockRecord("la", "a"),
    lockRecord("lb", "b"),
  ]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  expect([...last().keys.keys()]).toEqual(["a", "b"]);
  expect([...last().locks.keys()]).toEqual(["a", "b"]);
  const before = last();
  socket.reply({
    case: "delta",
    value: {
      subscriptionId: socket.messages("subscribe").at(-1)!.subscriptionId,
      cursor: "c2",
      changes: [
        { change: { case: "tombstone", value: { kind: EntityKind.KEY, id: "a" } } },
        { change: { case: "tombstone", value: { kind: EntityKind.SEGMENT_LOCK, id: "lb" } } },
        { change: { case: "upsert", value: keyRecord("b", 2, "Changed") } },
        { change: { case: "upsert", value: keyRecord("b", 1, "Older") } },
      ],
    },
  });
  await vi.waitFor(() => expect(last().keys.get("b")?.sourceText).toBe("Changed"));
  expect([last().keys.size, last().rows.size, last().locks.size]).toEqual([1, 0, 0]);
  expect([...last().comments.keys()]).toEqual(["cb"]);
  expect(before.keys.size).toBe(2);
  const stored = await new IndexedDbReplica().load(owner, scope);
  expect(stored.keys.get("b")?.sourceText).toBe("Changed");
});

it("shows stored rows before it connects, and is live after an empty first delta", async () => {
  const first = client();
  const { last: firstLast } = follow(first);
  const socket = await connect(first);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(firstLast().status).toBe("live"));
  first.close();
  expect(firstLast().status).toBe("unavailable");

  const second = client();
  const { last, views } = follow(second);
  await vi.waitFor(() => expect(views).not.toHaveLength(0));
  expect([last().status, last().rows.get("a")?.text]).toEqual(["connecting", "A"]);
  const resumed = await connect(second);
  expect(resumed.messages("subscribe")[0].cursor).toBe("c1");
  resumed.reply({
    case: "delta",
    value: { subscriptionId: resumed.messages("subscribe")[0].subscriptionId, cursor: "c1" },
  });
  await vi.waitFor(() => expect(last().status).toBe("live"));
});

it("keeps the old rows on screen while a reset scope is read again", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  socket.reply({
    case: "reset",
    value: { subscriptionId: socket.messages("subscribe")[0].subscriptionId },
  });
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  expect([last().status, last().rows.get("a")?.text]).toEqual(["connecting", "A"]);
  expect(socket.messages("subscribe")[1].cursor).toBe("");
  sendSnapshot(socket, [keyRecord("b")]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  expect([last().rows.size, [...last().keys.keys()]]).toEqual([0, ["b"]]);
});

it("reads the terms again once they are few enough to sync", async () => {
  const language = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    locale: "fr",
    kind: ScopeKind.LANGUAGE_RESOURCES,
  });
  const resources = (glossaryTooLarge: boolean) =>
    entity({ case: "languageResources", value: { id: "fr", glossaryTooLarge } });
  const instance = client();
  const { last } = follow(instance, language);
  const socket = await connect(instance);
  sendSnapshot(socket, [resources(true)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const sendResources = (cursor: string, glossaryTooLarge: boolean) =>
    socket.reply({
      case: "delta",
      value: {
        subscriptionId: socket.messages("subscribe").at(-1)!.subscriptionId,
        cursor,
        changes: [{ change: { case: "upsert", value: resources(glossaryTooLarge) } }],
      },
    });

  sendResources("c2", true);
  sendResources("c3", false);
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  expect(socket.messages("subscribe")[1].cursor).toBe("");
  sendSnapshot(socket, [
    resources(false),
    entity({ case: "glossaryConcept", value: { id: "cart" } }),
  ]);
  await vi.waitFor(() => expect([...last().concepts.keys()]).toEqual(["cart"]));

  sendResources("c4", false);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  expect(socket.messages("subscribe")).toHaveLength(2);
});

it("forgets a scope the person may not read and leaves the others live", async () => {
  const instance = client();
  const kept = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a")]);
  const denied = follow(instance, create(ScopeSchema, { ...scope, fileId: "secret" }));
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  sendSnapshot(socket, [keyRecord("s")]);
  await vi.waitFor(() => expect(denied.last().status).toBe("live"));
  socket.reply({
    case: "error",
    value: {
      code: ErrorCode.PERMISSION_DENIED,
      subscriptionId: socket.messages("subscribe")[1].subscriptionId,
    },
  });
  await vi.waitFor(() => expect(denied.last().status).toBe("denied"));
  expect(denied.last().keys.size).toBe(0);
  const stored = await new IndexedDbReplica().load(owner, { ...scope, fileId: "secret" });
  expect([stored.cursor, stored.keys.size]).toEqual(["", 0]);
  expect(kept.last().status).toBe("live");
});

it("asks again for a scope the server could not read", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  const { subscriptionId } = socket.messages("subscribe")[0];
  socket.reply({
    case: "error",
    value: { code: ErrorCode.UNAVAILABLE, retryable: true, subscriptionId },
  });
  await vi.waitFor(() => expect(errors).toHaveBeenCalled());
  expect(socket.messages("subscribe")).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.messages("subscribe")).toHaveLength(2);
  sendSnapshot(socket, [keyRecord("a")]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
});

it("keeps unsent edits when the stored rows move to a new format", async () => {
  const edit = { mutation: { mutationId: "m1" }, scope };
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("harmonia", 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("translations");
      request.result.createObjectStore("queues");
    };
    request.onsuccess = () => {
      const tx = request.result.transaction("queues", "readwrite");
      tx.objectStore("queues").put({ clientId: "device", counter: BigInt(1), edits: [edit] }, [
        owner.userId,
        owner.organizationId,
      ]);
      tx.oncomplete = () => {
        request.result.close();
        resolve();
      };
    };
  });
  const queue = await new IndexedDbReplica().queue(owner);
  expect([queue.clientId, queue.edits.length]).toEqual(["device", 1]);
});

it("shows the other people in a scope until the connection is lost", async () => {
  const instance = client();
  const peers = vi.fn();
  instance.subscribe(scope, vi.fn(), peers);
  const socket = await connect(instance);
  socket.snapshot([]);
  const { subscriptionId } = socket.messages("subscribe")[0];
  socket.reply({
    case: "presence",
    value: {
      subscriptionId,
      peers: [
        { connectionId: "1", userId: owner.userId, userName: "Alice" },
        { connectionId: "2", userId: "bob", userName: "Bob", keyId: "a", editing: true },
      ],
    },
  });
  await vi.waitFor(() => expect(peers).toHaveBeenCalled());
  expect(peers.mock.lastCall![0]).toMatchObject([{ userId: "bob", keyId: "a", editing: true }]);
  expect(peers.mock.lastCall![0]).toHaveLength(1);
  socket.close();
  expect(peers).toHaveBeenLastCalledWith([]);
});

it("reports the focus once live, repeats it while the page is in view, and clears it", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "setInterval", "clearInterval", "clearTimeout", "Date"],
  });
  const page = { visibilityState: "visible" };
  vi.stubGlobal("document", page);
  const instance = client();
  instance.subscribe(scope, vi.fn());
  instance.setFocus({ scope, keyId: "a", editing: false });
  const socket = await connect(instance);
  const reports = () => socket.messages("presenceUpdate");
  expect(reports()).toHaveLength(0);
  socket.snapshot([]);
  await vi.waitFor(() => expect(reports()).toHaveLength(1));
  expect(reports()[0]).toMatchObject({ keyId: "a", editing: false });
  await vi.advanceTimersByTimeAsync(FOCUS_INTERVAL_MS);
  expect(reports()).toHaveLength(2);
  page.visibilityState = "hidden";
  await vi.advanceTimersByTimeAsync(FOCUS_INTERVAL_MS * 2);
  expect(reports()).toHaveLength(2);
  instance.setFocus(null);
  expect(reports().at(-1)).toMatchObject({ keyId: "", editing: false });
});

type PushOutcome = NonNullable<
  Extract<
    NonNullable<MessageInitShape<typeof ServerMessageSchema>["body"]>,
    { case: "pushResult" }
  >["value"]["results"]
>[number]["outcome"];

function answer(socket: Socket, outcome: PushOutcome) {
  const [{ mutationId }] = socket.messages("push").at(-1)!.mutations;
  socket.reply({ case: "pushResult", value: { results: [{ mutationId, outcome }] } });
}

it("shows an approval, a comment and its resolution at once, before the server has them", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1), commentRecord("c", "a")]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const save = { keyId: "a", locale: "fr", text: "A" };
  await instance.edit(
    scope,
    { case: "saveTranslation", value: { ...save, approve: true } },
    { baseVersion: BigInt(1), baseText: "A" },
  );
  await instance.edit(scope, {
    case: "addComment",
    value: { commentId: "new", keyId: "a", locale: "fr", text: "Why?", type: CommentType.COMMENT },
  });
  await instance.edit(scope, {
    case: "resolveComment",
    value: { commentId: "c", resolved: true },
  });
  expect(last().rows.get("a")).toMatchObject({ text: "A", status: TranslationStatus.APPROVED });
  expect(last().comments.get("new")).toMatchObject({ text: "Why?", authorUserId: "alice" });
  expect(last().comments.get("c")?.resolvedAt).toBeDefined();
  expect(edits.mock.lastCall![0]).toMatchObject({ connection: "online", rejected: [] });
  expect(edits.mock.lastCall![0].pending).toHaveLength(3);
  // One at a time, in the order they were made.
  expect(socket.messages("push")).toHaveLength(1);
});

it("keeps refused text until the person saves the string again or dismisses it", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const refuse = async (text: string) => {
    const pushes = socket.messages("push").length;
    await instance.saveTranslation(scope, "a", text, BigInt(1));
    expect(socket.messages("push")).toHaveLength(pushes + 1);
    answer(socket, { case: "rejected", value: { reason: RejectReason.LOCKED } });
    await vi.waitFor(() => expect(edits.mock.lastCall![0].rejected).toHaveLength(1));
    expect(last().rows.get("a")?.text).toBe("A");
  };
  await refuse("mine");
  // It outlives the page.
  expect((await new IndexedDbReplica().queue(owner)).rejected).toHaveLength(1);
  await refuse("mine again");
  const [{ mutation }] = edits.mock.lastCall![0].rejected;
  expect(mutation.intent.value).toMatchObject({ text: "mine again" });
  await instance.dismiss([mutation.mutationId]);
  expect(edits.mock.lastCall![0].rejected).toEqual([]);
});

it("does not take the person's own save for someone else's", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  await instance.saveTranslation(scope, "a", "one", BigInt(1));
  answer(socket, { case: "applied", value: { version: BigInt(2) } });
  await vi.waitFor(() => expect(applied).toHaveBeenCalledTimes(1));
  // Typed over version 1, and saved after version 2 was confirmed.
  await instance.saveTranslation(scope, "a", "two", BigInt(1));
  expect(socket.messages("push").at(-1)!.mutations[0].baseVersion).toBe(BigInt(2));
});

it("approves the text the person just saved, also when both were queued offline", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const approve = () =>
    instance.edit(
      scope,
      {
        case: "setTranslationStatus",
        value: { keyId: "a", locale: "fr", status: TranslationStatus.APPROVED },
      },
      { baseVersion: BigInt(1) },
    );
  await instance.saveTranslation(scope, "a", "mine", BigInt(1));
  await approve();
  expect(last().rows.get("a")).toMatchObject({ text: "mine", status: TranslationStatus.APPROVED });
  answer(socket, { case: "applied", value: { version: BigInt(2) } });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  expect(socket.messages("push")[1].mutations[0]).toMatchObject({
    baseVersion: BigInt(2),
    intent: { case: "setTranslationStatus" },
  });
  // A save typed over version 1 follows the approval too.
  answer(socket, { case: "applied", value: { version: BigInt(3) } });
  await vi.waitFor(() => expect(applied).toHaveBeenCalledTimes(2));
  await instance.saveTranslation(scope, "a", "again", BigInt(1));
  expect(socket.messages("push").at(-1)!.mutations[0].baseVersion).toBe(BigInt(3));
});

it("keeps a refused approval, and never drops refused text for one", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const conflict = { reason: RejectReason.CONFLICT, current: record("a", "theirs", 2) };
  await instance.saveTranslation(scope, "a", "mine", BigInt(1));
  await instance.edit(
    scope,
    {
      case: "setTranslationStatus",
      value: { keyId: "a", locale: "fr", status: TranslationStatus.APPROVED },
    },
    { baseVersion: BigInt(1) },
  );
  answer(socket, { case: "rejected", value: conflict });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  // The save was refused, so the approval still names the version the person saw.
  expect(socket.messages("push")[1].mutations[0].baseVersion).toBe(BigInt(1));
  answer(socket, { case: "rejected", value: conflict });
  const kinds = () => edits.mock.lastCall![0].rejected.map((edit) => edit.mutation.intent.case);
  await vi.waitFor(() => expect(kinds()).toEqual(["saveTranslation", "setTranslationStatus"]));
  expect((await new IndexedDbReplica().queue(owner)).rejected).toHaveLength(2);

  // Saving the string again answers both.
  await instance.saveTranslation(scope, "a", "mine", BigInt(2));
  expect(kinds()).toEqual([]);
});

it("sends an edit in a file the person lost, so that the edits behind it can go", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  socket.reply({
    case: "error",
    value: {
      code: ErrorCode.PERMISSION_DENIED,
      subscriptionId: socket.messages("subscribe")[0].subscriptionId,
    },
  });
  await vi.waitFor(() => expect(last().status).toBe("denied"));
  await instance.saveTranslation(scope, "a", "mine", BigInt(1));
  expect(socket.messages("push")).toHaveLength(1);
  answer(socket, { case: "rejected", value: { reason: RejectReason.PERMISSION_DENIED } });
  await vi.waitFor(() => expect(edits.mock.lastCall![0].pending).toEqual([]));
  expect(edits.mock.lastCall![0].rejected).toHaveLength(1);
  // The text of a file they may not read is not kept in the browser.
  expect((await new IndexedDbReplica().load(owner, scope)).rows.size).toBe(0);
});

it("says when the connection is down, and tries again as soon as the network is back", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const instance = client();
  follow(instance);
  const socket = await connect(instance);
  await vi.waitFor(() => expect(edits.mock.lastCall![0].connection).toBe("online"));
  socket.close();
  expect(edits.mock.lastCall![0].connection).toBe("connecting");
  await vi.advanceTimersByTimeAsync(500);
  await vi.waitFor(() => expect(sockets).toHaveLength(2));
  sockets[1].close();
  expect(edits.mock.lastCall![0].connection).toBe("offline");
  instance.wake();
  await vi.waitFor(() => expect(sockets).toHaveLength(3));
  sockets[2].welcome();
  await vi.waitFor(() => expect(edits.mock.lastCall![0].connection).toBe("online"));
});

it("settles an edit and stays connected when the browser cannot store the rows", async () => {
  const full = new DOMException("Full", "QuotaExceededError");
  vi.spyOn(IndexedDbReplica.prototype, "store").mockRejectedValue(full);
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  await instance.saveTranslation(scope, "a", "mine", BigInt(1));
  answer(socket, { case: "applied", value: { version: BigInt(2) } });
  await vi.waitFor(() => expect(applied).toHaveBeenCalledTimes(1));
  expect(last().rows.get("a")).toMatchObject({ text: "mine", version: BigInt(2) });
  expect(edits.mock.lastCall![0]).toMatchObject({ pending: [], connection: "online" });
  expect((await new IndexedDbReplica().queue(owner)).edits).toEqual([]);
  expect(errors).toHaveBeenCalledWith(full);
  expect(sockets).toHaveLength(1);
});

it("reads a file from the server when the browser cannot read its copy", async () => {
  const lost = new DOMException("Lost", "UnknownError");
  vi.spyOn(IndexedDbReplica.prototype, "load").mockRejectedValue(lost);
  const instance = client();
  const { last } = follow(instance);
  sendSnapshot(await connect(instance), [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last()).toMatchObject({ status: "live" }));
  expect(last().rows.get("a")?.text).toBe("A");
  expect(errors).toHaveBeenCalledWith(lost);
});

it("goes on with the next edit when the browser cannot take a confirmed one off the queue", async () => {
  const instance = client();
  const { last } = follow(instance);
  const socket = await connect(instance);
  sendSnapshot(socket, [keyRecord("a"), record("a", "A", 1)]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  await instance.saveTranslation(scope, "a", "one", BigInt(1));
  await instance.saveTranslation(scope, "a", "two", BigInt(1));
  vi.spyOn(IndexedDbReplica.prototype, "settle").mockRejectedValue(
    new DOMException("Full", "QuotaExceededError"),
  );
  answer(socket, { case: "applied", value: { version: BigInt(2) } });
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(2));
  expect(socket.messages("push")[1].mutations[0]).toMatchObject({
    baseVersion: BigInt(2),
    intent: { value: { text: "two" } },
  });
  answer(socket, { case: "applied", value: { version: BigInt(3) } });
  await vi.waitFor(() => expect(edits.mock.lastCall![0].pending).toEqual([]));
  expect(sockets).toHaveLength(1);
});

it("waits longer each time a connection is lost right after it opened", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(Math, "random").mockReturnValue(1);
  const instance = client();
  follow(instance);
  (await connect(instance)).close();
  await vi.advanceTimersByTimeAsync(500);
  await vi.waitFor(() => expect(sockets).toHaveLength(2));
  await vi.waitFor(() => expect(sockets[1].messages("hello")).toHaveLength(1));
  sockets[1].welcome();
  await vi.waitFor(() => expect(sockets[1].messages("subscribe")).toHaveLength(1));
  sockets[1].close();
  expect(edits.mock.lastCall![0].connection).toBe("offline");

  // One that lasted starts from the shortest wait again.
  instance.wake();
  await vi.waitFor(() => expect(sockets).toHaveLength(3));
  await vi.waitFor(() => expect(sockets[2].messages("hello")).toHaveLength(1));
  sockets[2].welcome();
  await vi.waitFor(() => expect(sockets[2].messages("subscribe")).toHaveLength(1));
  await vi.advanceTimersByTimeAsync(STABLE_AFTER_MS);
  sockets[2].close();
  expect(edits.mock.lastCall![0].connection).toBe("connecting");
});

it("follows a project's status, and leaves nothing of it in the browser", async () => {
  const status = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    kind: ScopeKind.PROJECT_STATUS,
  });
  const job = (value: string) =>
    entity({ case: "jobStatus", value: { id: "job_1", status: value } });
  const instance = client();
  const { last } = follow(instance, status);
  const socket = await connect(instance);
  sendSnapshot(socket, [
    job("running"),
    entity({ case: "qaScanStatus", value: { id: "scan", status: "running" } }),
    entity({ case: "sourceImportStatus", value: { id: "version", state: "pending" } }),
  ]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  expect(last().scans.get("scan")?.status).toBe("running");
  expect(last().imports.get("version")?.state).toBe("pending");

  const { subscriptionId } = socket.messages("subscribe").at(-1)!;
  const send = (cursor: string, change: MessageInitShape<typeof DeltaSchema>["changes"]) =>
    socket.reply({ case: "delta", value: { subscriptionId, cursor, changes: change } });
  // It has no version, so the last one received wins.
  send("c2", [{ change: { case: "upsert", value: job("succeeded") } }]);
  await vi.waitFor(() => expect(last().jobs.get("job_1")?.status).toBe("succeeded"));
  send("c3", [
    { change: { case: "tombstone", value: { kind: EntityKind.JOB_STATUS, id: "job_1" } } },
    { change: { case: "tombstone", value: { kind: EntityKind.QA_SCAN_STATUS, id: "scan" } } },
    {
      change: {
        case: "tombstone",
        value: { kind: EntityKind.SOURCE_IMPORT_STATUS, id: "version" },
      },
    },
  ]);
  await vi.waitFor(() => expect(last().jobs.size).toBe(0));
  expect(last().scans.size).toBe(0);
  expect(last().imports.size).toBe(0);
  expect((await new IndexedDbReplica().load(owner, status)).cursor).toBe("");
});

it("leaves a project's status to the page's own polling over HTTP", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const instance = client();
  const { last } = follow(
    instance,
    create(ScopeSchema, {
      organizationId: "org",
      projectId: "project",
      kind: ScopeKind.PROJECT_STATUS,
    }),
  );
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  await instance.start();
  expect(sockets).toHaveLength(2);
  expect(fetcher).not.toHaveBeenCalled();
  expect(last().status).not.toBe("live");
});

it("sends replies and a status that were written offline, in order, and shows them meanwhile", async () => {
  const instance = client();
  const queries = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    kind: ScopeKind.PROJECT_QUERIES,
  });
  let view: ScopeView;
  instance.subscribe(queries, (next) => {
    view = next;
  });
  expect(instance.canEdit(queries)).toBe(false);
  const socket = await connect(instance);
  const { subscriptionId } = socket.messages("subscribe")[0];
  const query = { id: "query", status: "open", version: BigInt(1) };
  socket.reply({
    case: "snapshot",
    value: {
      subscriptionId,
      cursor: "c1",
      complete: true,
      records: [
        { entity: { case: "query", value: query } },
        { entity: { case: "queryReply", value: { id: "first", queryId: "query", path: "1" } } },
      ],
    },
  });
  await vi.waitFor(() => expect(view.status).toBe("live"));
  expect(instance.canEdit(queries)).toBe(true);

  socket.close();
  await vi.waitFor(() => expect(view.status).not.toBe("live"));
  // REST may still work while only the feed is down.
  vi.stubGlobal("navigator", { onLine: true });
  expect(instance.canEdit(queries)).toBe(false);
  vi.stubGlobal("navigator", { onLine: false });
  expect(instance.canEdit(queries)).toBe(true);
  const value = { queryId: "query", replyId: "mine", parentId: "first", body: "Written offline" };
  await instance.edit(queries, { case: "addQueryReply", value });
  await instance.edit(queries, {
    case: "setQueryStatus",
    value: { queryId: "query", status: "resolved" },
  });
  await vi.waitFor(() => expect(view.pending).toHaveLength(2));
  expect(view!.queries.get("query")).toMatchObject({ status: "resolved" });
  expect(view!.queries.get("query")?.resolvedAt).toBeDefined();
  expect(view!.queryReplies.get("mine")).toMatchObject({
    authorUserId: "alice",
    body: "Written offline",
    depth: 1,
    path: "",
  });

  vi.stubGlobal("navigator", { onLine: true });
  instance.wake();
  await vi.waitFor(() => expect(sockets).toHaveLength(2));
  const again = sockets[1];
  await vi.waitFor(() => expect(again.sent[0]?.case).toBe("hello"));
  again.welcome();
  const answer = async (index: number, version: number) => {
    await vi.waitFor(() => expect(again.messages("push")).toHaveLength(index + 1));
    const [mutation] = again.messages("push")[index].mutations;
    again.reply({
      case: "pushResult",
      value: {
        results: [
          {
            mutationId: mutation.mutationId,
            outcome: { case: "applied", value: { version: BigInt(version) } },
          },
        ],
      },
    });
    return mutation.intent.case;
  };
  expect(await answer(0, 5)).toBe("addQueryReply");
  expect(await answer(1, 6)).toBe("setQueryStatus");
  await vi.waitFor(() => expect(view.pending).toHaveLength(0));
  expect(view!.queries.get("query")).toMatchObject({ status: "resolved", version: BigInt(6) });
  expect(view!.queryReplies.get("mine")?.version).toBe(BigInt(5));

  // A deleted query takes its replies with it.
  again.reply({
    case: "delta",
    value: {
      subscriptionId: again.messages("subscribe")[0].subscriptionId,
      cursor: "c2",
      changes: [{ change: { case: "tombstone", value: { kind: EntityKind.QUERY, id: "query" } } }],
    },
  });
  await vi.waitFor(() => expect(view.queries.size).toBe(0));
  expect(view!.queryReplies.size).toBe(0);
});

it("follows a project's progress over HTTP, and leaves nothing of it in the browser", async () => {
  const progress = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    kind: ScopeKind.PROJECT_PROGRESS,
  });
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { subscribe } = fromBinary(PullRequestSchema, init.body as Uint8Array);
    const value = {
      subscriptionId: subscribe?.subscriptionId,
      cursor: "c1",
      complete: true,
      records: [entity({ case: "listStatus", value: { id: "progress", mark: "1" } })],
    };
    const answer = create(PullResponseSchema, {
      messages: [{ body: { case: "snapshot", value } }],
    });
    return new Response(new Uint8Array(toBinary(PullResponseSchema, answer)));
  });
  vi.stubGlobal("fetch", fetcher);
  const instance = client();
  const { last } = follow(instance, progress);
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  await instance.start();
  await vi.waitFor(() => expect(last().status).toBe("live"));
  expect(last().lists.get("progress")?.mark).toBe("1");
  expect((await new IndexedDbReplica().load(owner, progress)).cursor).toBe("");
});

it.each([
  {
    name: "a query",
    intent: { case: "createQuery", value: { queryId: "new", projectId: "project", title: "New" } },
    deleted: { kind: EntityKind.QUERY, id: "new" },
  },
  {
    name: "a reply",
    intent: { case: "addQueryReply", value: { replyId: "new", queryId: "query", body: "New" } },
    deleted: { kind: EntityKind.QUERY_REPLY, id: "new" },
  },
  {
    name: "a reply to a deleted query",
    intent: { case: "addQueryReply", value: { replyId: "new", queryId: "query", body: "New" } },
    deleted: { kind: EntityKind.QUERY, id: "query" },
  },
  {
    name: "a comment",
    intent: { case: "addComment", value: { commentId: "new", keyId: "a", text: "New" } },
    deleted: { kind: EntityKind.COMMENT, id: "new" },
  },
] as const)("does not bring $name back when its lost answer comes again", async (added) => {
  const instance = client();
  const queries = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    kind: ScopeKind.PROJECT_QUERIES,
  });
  const { last } = follow(instance, queries);
  const socket = await connect(instance);
  sendSnapshot(socket, []);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  await instance.edit(queries, added.intent);
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(1));

  // The server saved it, but the answer never arrived. Someone deletes it before the reconnect.
  socket.close();
  await vi.waitFor(() => expect(sockets).toHaveLength(2), { timeout: 2000 });
  const again = sockets[1];
  await vi.waitFor(() => expect(again.sent[0]?.case).toBe("hello"));
  again.welcome();
  await vi.waitFor(() => expect(again.messages("push")).toHaveLength(1));
  const { subscriptionId } = again.messages("subscribe")[0];
  const changes = [{ change: { case: "tombstone" as const, value: added.deleted } }];
  again.reply({ case: "delta", value: { subscriptionId, cursor: "c2", changes } });
  const { mutationId } = again.messages("push")[0].mutations[0];
  const outcome = { case: "applied" as const, value: { version: BigInt(5) } };
  again.reply({ case: "pushResult", value: { results: [{ mutationId, outcome }] } });
  await vi.waitFor(() => expect(last().pending).toHaveLength(0));

  const stored = await new IndexedDbReplica().load(owner, queries);
  expect(stored.cursor).toBe("c2");
  for (const { queries, queryReplies, comments } of [last(), stored])
    expect([queries.size, queryReplies.size, comments.size]).toEqual([0, 0, 0]);
});

it("counts deletes of queries and replies that are too old to be in the rows", async () => {
  const instance = client();
  const queries = create(ScopeSchema, {
    organizationId: "org",
    projectId: "project",
    kind: ScopeKind.PROJECT_QUERIES,
    recentQueries: true,
  });
  const { last } = follow(instance, queries);
  const socket = await connect(instance);
  sendSnapshot(socket, [{ entity: { case: "query", value: { id: "held" } } }]);
  await vi.waitFor(() => expect(last().status).toBe("live"));
  const { subscriptionId } = socket.messages("subscribe")[0];
  const deleted = (kind: EntityKind, id: string) => ({
    change: { case: "tombstone" as const, value: { kind, id } },
  });
  const changes = [
    deleted(EntityKind.QUERY, "held"),
    deleted(EntityKind.QUERY, "old"),
    deleted(EntityKind.QUERY_REPLY, "old reply"),
  ];
  socket.reply({ case: "delta", value: { subscriptionId, cursor: "c2", changes } });
  await vi.waitFor(() => expect(last().queries.size).toBe(0));
  expect(last().oldQueryDeletes).toBe(2);
});

it("shows a confirmed edit without publishing the scopes it does not change", async () => {
  const instance = client();
  let view: ScopeView;
  instance.subscribe(scope, (next) => {
    view = next;
  });
  const socket = await connect(instance);
  socket.snapshot([record("a", "old", 1)]);
  await vi.waitFor(() => expect(view.status).toBe("live"));
  const other = create(ScopeSchema, { ...scope, fileId: "other" });
  const onOther = vi.fn<(view: ScopeView) => void>();
  instance.subscribe(other, onOther);
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  socket.snapshot([record("b", "old", 1)]);
  await vi.waitFor(() => expect(onOther.mock.lastCall?.[0].status).toBe("live"));
  onOther.mockClear();
  const answer = async (index: number, version: number) => {
    await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(index + 1));
    const { mutationId, counter } = socket.messages("push")[index].mutations[0];
    socket.reply({
      case: "pushResult",
      value: {
        results: [
          {
            mutationId,
            counter,
            outcome: { case: "applied", value: { version: BigInt(version) } },
          },
        ],
      },
    });
  };

  await instance.saveTranslation(scope, "a", "mine", BigInt(1));
  await answer(0, 2);
  await vi.waitFor(() => expect(view.pending).toHaveLength(0));
  expect(view!.rows.get("a")).toMatchObject({ text: "mine", version: BigInt(2) });
  expect(onOther).not.toHaveBeenCalled();

  // Another tab shares the queue. What it adds shows here once this tab reads the queue again.
  const value = { keyId: "b", text: "elsewhere", locale: "fr" };
  await instance.saveTranslation(scope, "a", "again", BigInt(2));
  await new IndexedDbReplica().enqueue(
    owner,
    pendingEdit(other, { case: "saveTranslation", value }, { baseVersion: BigInt(1) }),
  );
  await answer(1, 3);
  await vi.waitFor(() => expect(onOther.mock.lastCall?.[0].rows.get("b")?.text).toBe("elsewhere"));
});

const activityScope = create(ScopeSchema, { ...scope, kind: ScopeKind.FILE_ACTIVITY });
const stringsScope = (...keyIds: string[]) =>
  create(ScopeSchema, { ...scope, kind: ScopeKind.FILE_STRINGS, keyIds });

/** Answers each subscription to a part of a file with a snapshot of its own strings. */
function answerParts(socket: Socket, translations: Record<string, string>) {
  for (const { subscriptionId, scope: part } of socket.messages("subscribe")) {
    const records = (part?.keyIds ?? []).map((id) => record(id, translations[id], 1));
    socket.reply({
      case: "snapshot",
      value: { subscriptionId, cursor: "c1", records, complete: true },
    });
  }
}

it("shows an edit to a large file in the part that has the string, and never asks for the file", async () => {
  const instance = client();
  const activity = vi.fn<(view: ScopeView) => void>();
  const one = vi.fn<(view: ScopeView) => void>();
  const two = vi.fn<(view: ScopeView) => void>();
  instance.subscribe(activityScope, activity);
  const socket = await connect(instance);
  instance.subscribe(stringsScope("a"), one);
  instance.subscribe(stringsScope("b"), two);
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(3));
  answerParts(socket, { a: "Bonjour", b: "Salut" });
  await vi.waitFor(() => expect(two.mock.lastCall?.[0].status).toBe("live"));
  two.mockClear();

  await instance.saveTranslation(activityScope, "a", "Coucou", BigInt(1));
  expect(one.mock.lastCall?.[0].rows.get("a")?.text).toBe("Coucou");
  expect(one.mock.lastCall?.[0].pending).toHaveLength(1);
  expect(activity.mock.lastCall?.[0].pending).toHaveLength(1);
  expect(activity.mock.lastCall?.[0].rows.size).toBe(0);
  expect(two).not.toHaveBeenCalled();

  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(1));
  const [{ mutationId }] = socket.messages("push")[0].mutations;
  socket.reply({
    case: "pushResult",
    value: {
      results: [{ mutationId, outcome: { case: "applied", value: { version: BigInt(2) } } }],
    },
  });
  await vi.waitFor(() => expect(one.mock.lastCall?.[0].pending).toHaveLength(0));
  expect(one.mock.lastCall?.[0].rows.get("a")).toMatchObject({
    text: "Coucou",
    version: BigInt(2),
  });
  expect(socket.messages("subscribe").every(({ scope: part }) => part?.kind)).toBe(true);
});

it("shows a comment in a large file as resolved before the server has the comment", async () => {
  const instance = client();
  const part = vi.fn<(view: ScopeView) => void>();
  instance.subscribe(activityScope, () => {});
  const socket = await connect(instance);
  instance.subscribe(stringsScope("a"), part);
  await vi.waitFor(() => expect(socket.messages("subscribe")).toHaveLength(2));
  answerParts(socket, { a: "Bonjour" });
  await vi.waitFor(() => expect(part.mock.lastCall?.[0].status).toBe("live"));
  await instance.edit(activityScope, {
    case: "addComment",
    value: { commentId: "new", keyId: "a", locale: "fr", text: "Why?", type: CommentType.COMMENT },
  });
  await instance.edit(activityScope, {
    case: "resolveComment",
    value: { commentId: "new", resolved: true },
  });
  expect(part.mock.lastCall?.[0].comments.get("new")?.resolvedAt).toBeDefined();
  expect(part.mock.lastCall?.[0].pending).toHaveLength(2);
});

it("sends an edit left from an earlier visit to a large file without asking for its strings", async () => {
  const replica = new IndexedDbReplica();
  await replica.enqueue(
    owner,
    pendingEdit(activityScope, {
      case: "saveTranslation",
      value: { keyId: "a", locale: "fr", text: "Coucou" },
    }),
  );
  const socket = await connect(client());
  answerParts(socket, {});
  await vi.waitFor(() => expect(socket.messages("push")).toHaveLength(1));
  expect(socket.messages("subscribe").map(({ scope: part }) => part?.kind)).toEqual([
    ScopeKind.FILE_ACTIVITY,
  ]);
});

it("does not keep the parts of a large file in the browser", async () => {
  const instance = client();
  const listener = vi.fn<(view: ScopeView) => void>();
  instance.subscribe(stringsScope("a"), listener);
  const socket = await connect(instance);
  answerParts(socket, { a: "Bonjour" });
  await vi.waitFor(() => expect(listener.mock.lastCall?.[0].status).toBe("live"));
  const stored = await new IndexedDbReplica().load(owner, stringsScope("a"));
  expect(stored.cursor).toBe("");
});

/** Puts a queue in the browser as a released version of the app stored it. */
async function storeRecordedQueue(person: typeof owner, recorded: unknown) {
  await new IndexedDbReplica().queue(person); // creates the database
  const queue = JSON.parse(JSON.stringify(recorded), (_key, value) =>
    typeof value?.$bigint === "string" ? BigInt(value.$bigint) : value,
  );
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(HARMONIA_DATABASE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction("queues", "readwrite");
      tx.objectStore("queues").put(queue, [person.userId, person.organizationId]);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        request.result.close();
        resolve();
      };
    };
  });
}

it.each([
  ["iris-1.0.0-rc.1", irisRc1Queue],
  ["iris-1.0.0-rc.2", irisRc2Queue],
  ["web-2026-12-27", webQueue],
])("sends the edits that %s left in the browser", async (_name, recorded) => {
  const person = { userId: "ada", organizationId: "org-1" };
  await storeRecordedQueue(person, recorded);
  const instance = client(
    person,
    vi.fn(async () => ({ ...person, token: "first" })),
  );
  await instance.start();
  const socket = sockets.at(-1)!;
  await vi.waitFor(() => expect(socket.sent[0]?.case).toBe("hello"));
  socket.welcome(person.userId);
  let answered = 0;
  for (const [index, { mutation }] of recorded.edits.entries()) {
    // An edit goes once the scope it belongs to has loaded.
    await vi.waitFor(() => {
      for (const { subscriptionId } of socket.messages("subscribe").slice(answered)) {
        answered++;
        socket.reply({
          case: "snapshot",
          value: { subscriptionId, cursor: "c1", complete: true },
        });
      }
      expect(socket.messages("push")).toHaveLength(index + 1);
    });
    const [sent] = socket.messages("push")[index].mutations;
    expect(sent.mutationId).toBe(mutation.mutationId);
    expect(sent.intent.case).toBe(mutation.intent.case);
    socket.reply({
      case: "pushResult",
      value: {
        results: [
          {
            mutationId: sent.mutationId,
            counter: sent.counter,
            outcome: { case: "applied", value: { version: BigInt(index + 1) } },
          },
        ],
      },
    });
  }
  await vi.waitFor(async () =>
    expect((await new IndexedDbReplica().queue(person)).edits).toHaveLength(0),
  );
  expect(errors).not.toHaveBeenCalled();
  expect(rejected).not.toHaveBeenCalled();
});

const updateRequired = { code: ErrorCode.UPDATE_REQUIRED, message: "Update the app" };

async function expectEditsToWait(instance: HarmoniaClient) {
  await vi.waitFor(() =>
    expect(edits.mock.lastCall?.[0]).toMatchObject({
      connection: "offline",
      isUpdateRequired: true,
    }),
  );
  expect(errors.mock.lastCall?.[0]).toMatchObject(updateRequired);
  await instance.saveTranslation(scope, "b", "later", BigInt(0));
  const connections = sockets.length;
  instance.wake();
  await instance.start();
  expect(sockets).toHaveLength(connections);
  const { edits: waiting } = await new IndexedDbReplica().queue(owner);
  expect(waiting.map(({ mutation }) => mutation.intent.value)).toMatchObject([
    { keyId: "a", text: "first" },
    { keyId: "b", text: "later" },
  ]);
}

it("keeps edits, and takes more, once the server asks for a newer app", async () => {
  const instance = client();
  const listener = vi.fn<(view: ScopeView) => void>();
  instance.subscribe(scope, listener);
  await instance.saveTranslation(scope, "a", "first", BigInt(0));
  await instance.start();
  const socket = sockets.at(-1)!;
  await vi.waitFor(() => expect(socket.sent[0]?.case).toBe("hello"));
  socket.reply({ case: "error", value: updateRequired });
  await expectEditsToWait(instance);
  expect(listener.mock.lastCall?.[0].status).toBe("unavailable");
});

it("keeps edits when the server asks for a newer app over HTTP", async () => {
  const message = { body: { case: "error" as const, value: updateRequired } };
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) => {
    const reply = create(PushResponseSchema, { message });
    return new Response(new Uint8Array(toBinary(PushResponseSchema, reply)));
  });
  vi.stubGlobal("fetch", fetcher);
  const instance = client();
  await instance.saveTranslation(scope, "a", "first", BigInt(0));
  for (let i = 0; i < 2; i++) {
    await instance.start();
    sockets[i].close();
  }
  await instance.start();
  await expectEditsToWait(instance);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
