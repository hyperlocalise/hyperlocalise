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
/**
 * Records what a released Harmonia client sends, for the compatibility tests (HL-1117). It runs the
 * released client itself, with a made-up server, so the bytes are those that installed copies send.
 *
 *   bun scripts/record-harmonia-client.ts --app iris --version 1.0.0-rc.2 --name iris-1.0.0-rc.2 \
 *     --repo ../../../iris --rev v1.0.0-rc.2 --path apps/desktop/renderer/lib/harmonia/vendor
 *   bun scripts/record-harmonia-client.ts --app web --version 0.1.0 --name web-2026-12-27 \
 *     --repo ../.. --rev 4bfa5ccbd --path apps/hyperlocalise-web/src/lib/harmonia
 *
 * It writes two new files, and never replaces one:
 * - `internal/harmonia/recordings/<name>.binpb`: every frame it sent, each after its length.
 * - `src/lib/harmonia/recorded-queues/<name>.json`: the edits as the browser stored them.
 */
import "fake-indexeddb/auto";

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { BinaryWriter } from "@bufbuild/protobuf/wire";

import { ClientKind } from "../src/lib/harmonia/gen/harmonia/v1/connect_pb";
import { CommentType, TranslationStatus } from "../src/lib/harmonia/gen/harmonia/v1/entities_pb";
import {
  type ClientMessage,
  ClientMessageSchema,
  ServerMessageSchema,
} from "../src/lib/harmonia/gen/harmonia/v1/envelope_pb";
import { type Scope, ScopeKind } from "../src/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import type { EditIntent } from "../src/lib/harmonia/replica";

const { values: flags } = parseArgs({
  options: {
    app: { type: "string" },
    version: { type: "string" },
    name: { type: "string" },
    repo: { type: "string" },
    rev: { type: "string" },
    path: { type: "string" },
  },
});
const { app, version, name, repo, rev, path } = flags;
if ((app !== "iris" && app !== "web") || !version || !name || !repo || !rev || !path)
  throw new Error("--app (iris or web), --version, --name, --repo, --rev and --path are required");

const web = resolve(import.meta.dirname, "..");
const framesFile = join(web, "../../internal/harmonia/recordings", `${name}.binpb`);
const queueFile = join(web, "src/lib/harmonia/recorded-queues", `${name}.json`);

// Below node_modules, so that the client finds its packages.
const released = join(web, "node_modules/.cache/recorded-harmonia-client");
rmSync(released, { recursive: true, force: true });
mkdirSync(released, { recursive: true });
const archive = execFileSync("git", ["-C", resolve(repo), "archive", `${rev}:${path}`], {
  maxBuffer: 64 * 1024 * 1024,
});
execFileSync("tar", ["xf", "-", "-C", released], { input: archive });

type ClientModule = typeof import("../src/lib/harmonia/harmonia-client");
type ReplicaModule = typeof import("../src/lib/harmonia/indexed-db-replica");
type ScopeModule = typeof import("../src/lib/harmonia/gen/harmonia/v1/subscribe_pb");
const { HarmoniaClient }: ClientModule = await import(join(released, "harmonia-client.ts"));
const { IndexedDbReplica }: ReplicaModule = await import(join(released, "indexed-db-replica.ts"));
const { ScopeSchema }: ScopeModule = await import(
  join(released, "gen/harmonia/v1/subscribe_pb.ts")
);

// The tests replace these with the ids of real rows, which are as long.
const KEY = "00000000-0000-4000-8000-000000000001";
const COMMENT = "00000000-0000-4000-8000-000000000002";
const REPLY = "00000000-0000-4000-8000-000000000003";
const QUERY = "00000000-0000-4000-8000-000000000004";
const QUERY_REPLY = "00000000-0000-4000-8000-000000000005";

let ids = 0;
crypto.randomUUID = () => `00000000-0000-4000-9000-${String(++ids).padStart(12, "0")}`;

const owner = { userId: "ada", organizationId: "org-1" };
const projectId = "project-1";
const scope = (value: MessageInitShape<typeof ScopeSchema>) =>
  create(ScopeSchema, { organizationId: owner.organizationId, ...value });
const file = scope({ projectId, branch: "main", fileId: "file-1", locale: "fr" });
const queries = scope({ projectId, kind: ScopeKind.PROJECT_QUERIES, recentQueries: true });

// What the app at that revision follows and sends. Add what a newer one does too.
const comment = { keyId: KEY, locale: "fr", type: CommentType.COMMENT };
const addComment = (commentId: string, text: string, parentId?: string): EditIntent => ({
  case: "addComment",
  value: { ...comment, commentId, text, parentId },
});
const irisEdits: [Scope, EditIntent][] = [
  // oxlint-disable-next-line hyperlocalise/save-states-its-base -- Older clients leave it out, and the server must still take that.
  [file, { case: "saveTranslation", value: { keyId: KEY, locale: "fr", text: "Bonjour" } }],
  [
    file,
    {
      case: "saveTranslation",
      value: {
        keyId: KEY,
        locale: "fr",
        text: "Salut",
        approve: true,
        baseSourceText: "Hello",
        group: {
          sourcePath: "locales/app.json",
          occurrenceIds: [KEY],
          base: { texts: ["Bonjour"] },
        },
        qa: {
          overridden: true,
          failed: [{ id: "terminology", status: "warning", category: "terminology" }],
        },
      },
    },
  ],
  [
    file,
    {
      case: "setTranslationStatus",
      value: {
        keyId: KEY,
        locale: "fr",
        status: TranslationStatus.NEEDS_REVIEW,
        baseSourceText: "Hello",
      },
    },
  ],
  [file, addComment(COMMENT, "Question")],
  [file, { case: "resolveComment", value: { commentId: COMMENT, resolved: true } }],
];
const webEdits: [Scope, EditIntent][] = [
  ...irisEdits.slice(0, 4),
  [file, addComment(REPLY, "Reply", COMMENT)],
  ...irisEdits.slice(4),
  [
    queries,
    { case: "addQueryReply", value: { queryId: QUERY, replyId: QUERY_REPLY, body: "A greeting." } },
  ],
  [
    queries,
    {
      case: "updateQuery",
      value: { queryId: QUERY, title: "Which greeting?", status: "resolved", targetLocale: "" },
    },
  ],
  [
    queries,
    { case: "setQueryValue", value: { queryId: QUERY, columnKey: "priority", value: '"P1"' } },
  ],
];
const sessions = {
  iris: { kind: ClientKind.IRIS, scopes: [file], edits: irisEdits },
  web: {
    kind: ClientKind.WEB,
    scopes: [
      file,
      queries,
      scope({ projectId, locale: "fr", kind: ScopeKind.LANGUAGE_RESOURCES }),
      scope({ projectId, kind: ScopeKind.PROJECT_STATUS }),
      scope({ projectId, kind: ScopeKind.PROJECT_FILES }),
      scope({ projectId, kind: ScopeKind.PROJECT_PROGRESS }),
      scope({ kind: ScopeKind.WORKSPACE_PROJECTS }),
      scope({ kind: ScopeKind.WORKSPACE_TASKS }),
      scope({ kind: ScopeKind.WORKSPACE_GUIDELINES }),
      scope({ kind: ScopeKind.PERSON_TASKS, userId: owner.userId }),
    ],
    edits: webEdits,
  },
};
const session = sessions[app];

const frames: Uint8Array[] = [];
const sent: ClientMessage["body"][] = [];
const count = (kind: ClientMessage["body"]["case"]) =>
  sent.filter((body) => body.case === kind).length;
let translationVersion = BigInt(0);
const inSeconds = (seconds: number) => ({
  seconds: BigInt(Math.floor(Date.now() / 1000) + seconds),
});

/** The made-up server. It accepts everything. */
function answer(body: ClientMessage["body"]): MessageInitShape<typeof ServerMessageSchema>["body"] {
  switch (body.case) {
    case "hello":
      return {
        case: "welcome",
        value: {
          protocolVersion: body.value.protocolVersion,
          heartbeatInterval: { seconds: BigInt(1) },
          // Soon, so that the client renews its token.
          authenticated: { userId: owner.userId, expiresAt: inSeconds(4) },
        },
      };
    case "authenticate":
      return {
        case: "authenticated",
        value: { userId: owner.userId, expiresAt: inSeconds(3600) },
      };
    case "subscribe": {
      const { subscriptionId } = body.value;
      return { case: "snapshot", value: { subscriptionId, cursor: "c1", complete: true } };
    }
    case "push":
      return {
        case: "pushResult",
        value: {
          results: body.value.mutations.map(({ mutationId, counter, intent }) => {
            const isTranslation =
              intent.case === "saveTranslation" || intent.case === "setTranslationStatus";
            if (isTranslation) translationVersion += BigInt(1);
            const applied = { version: isTranslation ? translationVersion : BigInt(1) };
            return { mutationId, counter, outcome: { case: "applied" as const, value: applied } };
          }),
        },
      };
    case "ping":
      return { case: "pong", value: { nonce: body.value.nonce } };
    default:
      return undefined;
  }
}

class RecordingSocket {
  onopen?: () => void;
  onclose?: (() => void) | null;
  onmessage?: (event: { data: Uint8Array }) => void;
  constructor() {
    queueMicrotask(() => this.onopen?.());
  }
  close() {}
  send(data: Uint8Array) {
    frames.push(data);
    const { body } = fromBinary(ClientMessageSchema, data);
    sent.push(body);
    const reply = answer(body);
    if (!reply) return;
    const message = create(ServerMessageSchema, { body: reply });
    queueMicrotask(() => this.onmessage?.({ data: toBinary(ServerMessageSchema, message) }));
  }
}
globalThis.WebSocket = RecordingSocket as unknown as typeof WebSocket;

async function until(what: string, isDone: () => boolean) {
  const deadline = Date.now() + 15_000;
  while (!isDone()) {
    if (Date.now() > deadline) throw new Error(`The client did not finish: ${what}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}

const replica = new IndexedDbReplica();
const failures: unknown[] = [];
const client = new HarmoniaClient({
  owner,
  replica,
  kind: session.kind,
  version,
  baseUrl: "https://harmonia.example.org",
  session: async () => ({ ...owner, token: "recorded" }),
  onError: (error) => failures.push(error),
  onRejected: (_edit, rejection) => failures.push(rejection),
});

// Written offline, before the first connection.
for (const [target, intent] of session.edits) await client.edit(target, intent);
const stored = JSON.stringify(
  await replica.queue(owner),
  (_key, value: unknown) => (typeof value === "bigint" ? { $bigint: String(value) } : value),
  2,
);

const stops = session.scopes.map((target) =>
  client.subscribe(
    target,
    () => {},
    () => {},
  ),
);
await client.start();
await until("edits", () => count("push") === session.edits.length);
client.setFocus({ scope: file, keyId: KEY, editing: true });
await until("focus", () => count("presenceUpdate") > 0);
await until("ping and token", () => count("ping") > 0 && count("authenticate") > 0);
for (const stop of stops) stop();
await until("unsubscribe", () => count("unsubscribe") >= session.scopes.length);
client.close();
if (failures.length) throw new AggregateError(failures, "The client reported errors");

const writer = new BinaryWriter();
// `bytes` writes the length and then the frame as it was sent.
for (const frame of frames) writer.bytes(frame);
const output = writer.finish();
for (const [target, data] of [
  [framesFile, output],
  [queueFile, `${stored}\n`],
] as const) {
  mkdirSync(join(target, ".."), { recursive: true });
  // Installed copies go on sending what was recorded, so a file that exists stays.
  writeFileSync(target, data, { flag: "wx" });
}
rmSync(released, { recursive: true, force: true });
console.log(`${name}: ${frames.length} frames, ${session.edits.length} edits`);
process.exit(0);
