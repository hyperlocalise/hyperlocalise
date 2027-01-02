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
import {
  create,
  type DescField,
  type DescMessage,
  isMessage,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  CommentSchema,
  CommentType,
  EntityKind,
  type GlossaryConcept,
  type LanguageResources,
  type ListStatus,
  TranslationOrigin,
  TranslationSchema,
  TranslationStatus,
  type Comment,
  type JobStatus,
  type Key,
  type QaScanStatus,
  type Query,
  type QueryReply,
  QueryReplySchema,
  QuerySchema,
  type Record as EntityRecord,
  type SegmentLock,
  type SourceImportStatus,
  type Translation,
} from "./gen/harmonia/v1/entities_pb";
import {
  type Mutation,
  MutationSchema,
  type Rejected,
  RejectedSchema,
} from "./gen/harmonia/v1/mutation_pb";
import { type Scope, ScopeKind, ScopeSchema } from "./gen/harmonia/v1/subscribe_pb";
import type { Delta } from "./gen/harmonia/v1/delta_pb";

export type Owner = { userId: string; organizationId: string };
/** The kinds of synced row. A scope of one kind leaves the maps of the others empty. */
export type CacheRows = {
  /** Translations. */
  rows: Translation;
  keys: Key;
  comments: Comment;
  locks: SegmentLock;
  jobs: JobStatus;
  /** QA scans. */
  scans: QaScanStatus;
  /** Source file imports. */
  imports: SourceImportStatus;
  queries: Query;
  /** Replies to queries. */
  queryReplies: QueryReply;
  /** The approved terms that apply to a project in one locale. */
  concepts: GlossaryConcept;
  /** The one row that a language resources scope always has, with its accepted words. */
  languageResources: LanguageResources;
  /** Whether a list that REST answers has changed. */
  lists: ListStatus;
};
export type CacheKind = keyof CacheRows;
/** What each kind of row is found by in the cache, and stored by in the browser. */
export const ROW_ID: { [K in CacheKind]: (row: CacheRows[K]) => string } = {
  rows: (row) => row.keyId,
  keys: (row) => row.id,
  comments: (row) => row.id,
  locks: (row) => row.keyId,
  jobs: (row) => row.id,
  scans: (row) => row.id,
  imports: (row) => row.id,
  queries: (row) => row.id,
  queryReplies: (row) => row.id,
  concepts: (row) => row.id,
  languageResources: (row) => row.id,
  lists: (row) => row.id,
};
export const CACHE_KINDS = Object.keys(ROW_ID) as CacheKind[];
/** One scope's synced rows. Never change a row in place: readers compare them by reference. */
export type Cache = { cursor: string } & { [K in CacheKind]: Map<string, CacheRows[K]> };
/** What the editor knew when the person made an edit. It stays in the browser. */
export type EditContext = {
  /** Version of the row the person saw, or 0 for none. */
  baseVersion?: bigint;
  /** The translation before a save. A save of the same text only changes its status. */
  baseText?: string;
  /** What the person wrote in a query's column. Other values, such as a choice, have none. */
  valueText?: string;
  /** The name of a query's new assignee, which the edit itself has no room for. */
  assigneeName?: string;
};
export type Pending = {
  scope: Scope;
  mutation: Mutation;
  baseText?: string;
  valueText?: string;
  assigneeName?: string;
  /** Milliseconds since 1970. */
  createdAt?: number;
};
/** An edit the server refused for good, kept so that the person does not lose what they wrote. */
export type RejectedEdit = Pending & {
  rejection: Rejected;
  /** It was never sent: the workspace stopped using Harmonia first. */
  isUnsent?: boolean;
};
export type Outcome = { version: bigint } | { rejection: Rejected };
export type EditIntent = NonNullable<MessageInitShape<typeof MutationSchema>["intent"]>;
export type Queue = {
  /**
   * Stays the same for as long as the queue is stored. Another one means that the browser cleared
   * its storage. Missing in queues stored before this existed.
   */
  storedId?: string;
  clientId: string;
  counter: bigint;
  edits: Pending[];
  /** Missing in queues stored before this existed. */
  rejected?: RejectedEdit[];
};

/** Whether a change brings back terms that were too many to sync, which it does not include. */
export function bringsTermsBack({ languageResources }: Cache, { changes }: Delta) {
  return changes.some(({ change }) => {
    if (change.case !== "upsert" || change.value.entity.case !== "languageResources") return false;
    const { id, glossaryTooLarge } = change.value.entity.value;
    return !glossaryTooLarge && languageResources.get(id)?.glossaryTooLarge;
  });
}

export function emptyCache(cursor = ""): Cache {
  const maps = Object.fromEntries(CACHE_KINDS.map((kind) => [kind, new Map()]));
  return { cursor, ...maps } as Cache;
}

/**
 * Browsers hold rows under this key, so a file's must stay as it is. It leaves out whether a scope of
 * queries is for recent ones only: a browser that has all of them can keep them.
 */
export function scopeKey(scope: Scope) {
  const { organizationId, projectId, branch, fileId, locale, kind, userId, keyIds } = scope;
  const parts: (string | number)[] = [organizationId, projectId, branch, fileId, locale];
  // A scope queued with an edit before kinds existed has none.
  if (kind) parts.push(kind);
  if (userId) parts.push(userId);
  if (keyIds?.length) parts.push(keyIds.join());
  return JSON.stringify(parts);
}

/** Whether a {@link scopeKey} is of a whole file in one language. Every other scope has more parts. */
export function isWholeFileKey(key: string) {
  const parts: unknown[] = JSON.parse(key);
  return parts.length === 5 && parts[3] !== "";
}

/** The most strings that one scope can name. The server refuses more. */
export const MAX_SCOPE_STRINGS = 500;

/** The kinds that cover a part of a file, for files too large to follow whole. */
const FILE_PART_KINDS: readonly ScopeKind[] = [ScopeKind.FILE_STRINGS, ScopeKind.FILE_ACTIVITY];

/**
 * What the edits of a scope are kept together by. An edit belongs to its file, whichever part of the
 * file is followed when it is made, shown or answered.
 */
export function editsKey(scope: Scope) {
  return FILE_PART_KINDS.includes(scope.kind)
    ? scopeKey({ ...scope, kind: ScopeKind.UNSPECIFIED, keyIds: [] })
    : scopeKey(scope);
}

/** Finds the string of a comment. */
type CommentStrings = { comments: Pick<ReadonlyMap<string, { keyId: string }>, "get"> };

/** The string an edit is about. */
export function editedKey(cache: CommentStrings | undefined, { mutation: { intent } }: Pending) {
  if (intent.case === "resolveComment") return cache?.comments.get(intent.value.commentId)?.keyId;
  return intent.value && "keyId" in intent.value ? intent.value.keyId : undefined;
}

/** Whether the rows of a scope are the ones that an edit with the same {@link editsKey} changes. */
export function holdsEdit(scope: Scope, cache: CommentStrings, edit: Pending) {
  if (scope.kind === ScopeKind.FILE_ACTIVITY) return false;
  if (scope.kind !== ScopeKind.FILE_STRINGS) return true;
  const keyId = editedKey(cache, edit);
  return keyId !== undefined && scope.keyIds.includes(keyId);
}

/** The server compares these every second or two, and tells only those on a WebSocket. */
const WEBSOCKET_KINDS: readonly ScopeKind[] = [
  ScopeKind.PROJECT_STATUS,
  ScopeKind.WORKSPACE_PROJECTS,
  ScopeKind.PROJECT_FILES,
  ScopeKind.WORKSPACE_TASKS,
  ScopeKind.PERSON_TASKS,
  ScopeKind.WORKSPACE_GUIDELINES,
];

/** Whether a scope can only be followed over a WebSocket, and not over the HTTP fallback. */
export const needsWebSocket = ({ kind }: Scope) => WEBSOCKET_KINDS.includes(kind);

/** Progress comes from the change log, so unlike the other signals it also works over HTTP. */
const SIGNAL_KINDS: readonly ScopeKind[] = [...WEBSOCKET_KINDS, ScopeKind.PROJECT_PROGRESS];

/**
 * Whether the browser keeps a scope's rows. A status is of no use on the next visit. The parts of a
 * large file are small to read again, and every scroll and filter makes new ones.
 */
export const isStored = ({ kind }: Scope) =>
  !SIGNAL_KINDS.includes(kind) && !FILE_PART_KINDS.includes(kind);

export interface Replica {
  load(owner: Owner, scope: Scope): Promise<Cache>;
  store(owner: Owner, scope: Scope, cache: Cache): Promise<void>;
  /** Says that a loaded scope is no longer open, so that its rows can make room for others. */
  release?(owner: Owner, scope: Scope): void;
  /** Forgets a scope's rows, for one the owner may no longer read. */
  remove(owner: Owner, scope: Scope): Promise<void>;
  queue(owner: Owner): Promise<Queue>;
  enqueue(owner: Owner, edit: Pending): Promise<Queue>;
  /**
   * Takes the first edit off the queue. One the server refused is kept in `rejected` when the
   * person would otherwise not learn what was lost: see {@link isKeptWhenRefused}.
   */
  settle(owner: Owner, mutationId: string, outcome: Outcome): Promise<Queue>;
  /** Forgets refused edits the person has dealt with. */
  dismiss(owner: Owner, mutationIds: readonly string[]): Promise<Queue>;
}

export function pendingEdit(
  scope: Scope,
  intent: EditIntent,
  { baseVersion = BigInt(0), ...context }: EditContext = {},
): Pending {
  return {
    scope,
    mutation: create(MutationSchema, { mutationId: crypto.randomUUID(), baseVersion, intent }),
    ...context,
    createdAt: Date.now(),
  };
}

/** Text only this edit holds, which must not be lost when the server refuses it. */
export function ownText(edit: Pending): string | undefined {
  const { intent } = edit.mutation;
  return intent.case === "saveTranslation" && intent.value.text === edit.baseText
    ? undefined
    : editText(edit);
}

/** The text an edit carries, also when the server may have it already. */
export function editText({ mutation: { intent }, valueText }: Pending): string | undefined {
  switch (intent.case) {
    case "addComment":
    case "saveTranslation":
      return intent.value.text;
    case "addQueryReply":
      return intent.value.body;
    case "createQuery":
    case "updateQuery":
      return (
        [intent.value.title, intent.value.description].filter(Boolean).join("\n\n") || undefined
      );
    case "setQueryValue":
      return valueText || undefined;
    default:
      return undefined;
  }
}

/** The query whose own fields or column values an edit changes. A reply changes neither. */
export function changedQueryId({ mutation: { intent } }: Pending) {
  return intent.case === "setQueryStatus" ||
    intent.case === "updateQuery" ||
    intent.case === "setQueryValue"
    ? intent.value.queryId
    : undefined;
}

/** The ids of the row an edit adds, and of the row it goes away with. */
function addedIds({ mutation: { intent } }: Pending) {
  switch (intent.case) {
    case "addComment":
      return [intent.value.commentId, intent.value.keyId];
    case "createQuery":
      return [intent.value.queryId];
    case "addQueryReply":
      return [intent.value.replyId, intent.value.queryId];
    default:
      return [];
  }
}

/** Whether a delta says that the row an edit adds is deleted already. */
export function deletesAddedRow({ changes }: Delta, edit: Pending) {
  const ids = addedIds(edit);
  return changes.some(({ change }) => change.case === "tombstone" && ids.includes(change.value.id));
}

/** Whether a refused edit waits for the person: it holds their own text, or their decision. */
export function isKeptWhenRefused(edit: Pending) {
  return ownText(edit) !== undefined || edit.mutation.intent.case === "setTranslationStatus";
}

/** The string whose translation an edit changes, by saving text or by setting its status. */
function translationKeyId({ mutation: { intent } }: Pending) {
  return intent.case === "saveTranslation" || intent.case === "setTranslationStatus"
    ? intent.value.keyId
    : undefined;
}

/** Whether both edits change the translation of the same string in the same language. */
export function changesSameCell(left: Pending, right: Pending) {
  const keyId = translationKeyId(left);
  return (
    keyId !== undefined &&
    keyId === translationKeyId(right) &&
    editsKey(left.scope) === editsKey(right.scope)
  );
}

/**
 * Whether an edit takes the place of a refused one. A new status leaves refused text alone, since
 * that text is nowhere else.
 */
export function supersedes(edit: Pending, refused: Pending) {
  return (
    changesSameCell(edit, refused) &&
    (edit.mutation.intent.case === "saveTranslation" ||
      refused.mutation.intent.case === "setTranslationStatus")
  );
}

/** The messages that a field holds. */
function messagesIn(field: DescField, value: unknown): unknown[] {
  if (!value) return [];
  if (field.fieldKind === "list") return value as unknown[];
  return field.fieldKind === "map" ? Object.values(value) : [value];
}

/**
 * Adds the fields that a stored message lacks, because the app that stored it did not have them yet.
 * Encoding fails without them. Fields that this version does not know stay as they are.
 */
function addMissingFields(schema: DescMessage, message: unknown) {
  if (!isMessage(message, schema)) return;
  const values = message as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(create(schema))) values[name] ??= value;
  for (const member of schema.members) {
    let field: DescField | undefined;
    let value = values[member.localName];
    if (member.kind === "oneof") {
      const chosen = value as { case?: string; value?: unknown };
      field = member.fields.find(({ localName }) => localName === chosen.case);
      value = chosen.value;
    } else {
      field = member;
    }
    if (!field?.message) continue;
    for (const nested of messagesIn(field, value)) addMissingFields(field.message, nested);
  }
}

/** Makes a queue that an older version of the app stored one that this version can send. */
export function restoreQueue(queue: Queue): Queue {
  for (const edit of [...queue.edits, ...(queue.rejected ?? [])]) {
    addMissingFields(ScopeSchema, edit.scope);
    addMissingFields(MutationSchema, edit.mutation);
  }
  for (const { rejection } of queue.rejected ?? []) addMissingFields(RejectedSchema, rejection);
  return queue;
}

/** Takes the first edit off the queue, as {@link Replica.settle} does. */
export function settleQueue(queue: Queue, mutationId: string, outcome: Outcome) {
  const head = queue.edits[0];
  if (head?.mutation.mutationId !== mutationId) return;
  queue.edits.shift();
  if ("rejection" in outcome) {
    if (!isKeptWhenRefused(head)) return;
    queue.rejected = [
      ...(queue.rejected ?? []).filter((rejected) => !supersedes(head, rejected)),
      { ...head, rejection: outcome.rejection },
    ];
    return;
  }
  // Only advance edits based on our own successful edit, such as an approval of the text just
  // saved. A concurrent writer must still produce a conflict, including after a reconnect.
  for (const edit of queue.edits) {
    if (changesSameCell(edit, head) && edit.mutation.baseVersion === head.mutation.baseVersion)
      edit.mutation.baseVersion = outcome.version;
  }
}

type EditedRows = Pick<Cache, "rows" | "comments" | "queries" | "queryReplies">;

const CLOSED_QUERY_STATUSES: readonly string[] = ["resolved", "wont_fix"];

/** What a new status, and the time of the change, make of a query. */
function withStatus(status: string, changedAt: Query["updatedAt"]) {
  return { status, resolvedAt: CLOSED_QUERY_STATUSES.includes(status) ? changedAt : undefined };
}

/**
 * Shows an edit in the rows as the server will write it: before it is confirmed, or at `version`
 * once it is, until the feed brings the server's own row.
 */
export function overlay(cache: EditedRows, edit: Pending, owner: Owner, version?: bigint) {
  const { intent } = edit.mutation;
  switch (intent.case) {
    case "saveTranslation": {
      const { keyId, locale, text, approve } = intent.value;
      const existing = cache.rows.get(keyId);
      if (isKnown(existing, version)) return;
      // Saving the same text again leaves its status and review as they are.
      const unchanged = !approve && existing?.text === text;
      cache.rows.set(
        keyId,
        create(TranslationSchema, {
          ...(existing ?? create(TranslationSchema)),
          keyId,
          locale,
          text,
          version: version ?? existing?.version ?? BigInt(0),
          ...(unchanged
            ? {}
            : {
                status: approve ? TranslationStatus.APPROVED : TranslationStatus.DRAFT,
                origin: TranslationOrigin.HUMAN,
                sourceOutdated: false,
              }),
        }),
      );
      return;
    }
    case "setTranslationStatus": {
      const existing = cache.rows.get(intent.value.keyId);
      if (!existing || isKnown(existing, version)) return;
      cache.rows.set(
        intent.value.keyId,
        create(TranslationSchema, {
          ...existing,
          status: intent.value.status,
          version: version ?? existing.version,
        }),
      );
      return;
    }
    case "addComment": {
      const { commentId, keyId, locale, text, parentId, mentionedUserIds } = intent.value;
      const existing = cache.comments.get(commentId);
      if (existing && (version === undefined || isKnown(existing, version))) return;
      const createdAt = timestampFromMs(edit.createdAt ?? 0);
      cache.comments.set(
        commentId,
        create(CommentSchema, {
          id: commentId,
          keyId,
          locale,
          text,
          parentId,
          mentionedUserIds,
          type: CommentType.COMMENT,
          authorUserId: owner.userId,
          createdAt,
          updatedAt: createdAt,
          version: version ?? BigInt(0),
        }),
      );
      return;
    }
    case "resolveComment": {
      const existing = cache.comments.get(intent.value.commentId);
      if (!existing || isKnown(existing, version)) return;
      const { resolved } = intent.value;
      cache.comments.set(
        existing.id,
        create(CommentSchema, {
          ...existing,
          resolvedAt: resolved ? timestampFromMs(edit.createdAt ?? 0) : undefined,
          resolvedByUserId: resolved ? owner.userId : "",
          resolvedByName: "",
          version: version ?? existing.version,
        }),
      );
      return;
    }
    case "createQuery": {
      const {
        queryId,
        issueType,
        status,
        $typeName: _type,
        $unknown: _unknown,
        ...fields
      } = intent.value;
      const existing = cache.queries.get(queryId);
      if (existing && (version === undefined || isKnown(existing, version))) return;
      const createdAt = timestampFromMs(edit.createdAt ?? 0);
      cache.queries.set(
        queryId,
        create(QuerySchema, {
          ...fields,
          id: queryId,
          issueType: issueType || "general_question",
          ...withStatus(status || "open", createdAt),
          reporterUserId: owner.userId,
          assigneeName: edit.assigneeName ?? "",
          createdAt,
          updatedAt: createdAt,
          version: version ?? BigInt(0),
        }),
      );
      return;
    }
    case "addQueryReply": {
      const { replyId, queryId, parentId, body, mentionedUserIds, mentionedQueryIds } =
        intent.value;
      const existing = cache.queryReplies.get(replyId);
      if (existing && (version === undefined || isKnown(existing, version))) return;
      const createdAt = timestampFromMs(edit.createdAt ?? 0);
      const parent = cache.queryReplies.get(parentId);
      cache.queryReplies.set(
        replyId,
        create(QueryReplySchema, {
          id: replyId,
          queryId,
          parentId,
          body,
          mentionedUserIds,
          mentionedQueryIds,
          depth: parent ? parent.depth + 1 : 0,
          authorUserId: owner.userId,
          createdAt,
          updatedAt: createdAt,
          version: version ?? BigInt(0),
        }),
      );
      return;
    }
    case "setQueryStatus": {
      const existing = cache.queries.get(intent.value.queryId);
      if (!existing || isKnown(existing, version)) return;
      const changedAt = timestampFromMs(edit.createdAt ?? 0);
      const { status } = intent.value;
      cache.queries.set(
        existing.id,
        create(QuerySchema, {
          ...existing,
          ...withStatus(status, changedAt),
          updatedAt: changedAt,
          version: version ?? existing.version,
        }),
      );
      return;
    }
    case "updateQuery": {
      const {
        queryId,
        status,
        baseTitle: _baseTitle,
        baseDescription: _baseDescription,
        $typeName: _type,
        $unknown: _unknown,
        ...fields
      } = intent.value;
      const existing = cache.queries.get(queryId);
      if (!existing || isKnown(existing, version)) return;
      const changedAt = timestampFromMs(edit.createdAt ?? 0);
      const changes = Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined),
      );
      const isMoved =
        fields.translationKeyId !== undefined &&
        fields.translationKeyId !== existing.translationKeyId;
      cache.queries.set(
        existing.id,
        create(QuerySchema, {
          ...existing,
          ...changes,
          ...(status === undefined ? {} : withStatus(status, changedAt)),
          ...(fields.assigneeUserId === undefined ? {} : { assigneeName: edit.assigneeName ?? "" }),
          // Only the server knows the other string.
          ...(isMoved ? { keyName: "", sourceText: "" } : {}),
          updatedAt: changedAt,
          version: version ?? existing.version,
        }),
      );
      return;
    }
    case "setQueryValue": {
      const { queryId, columnKey, value } = intent.value;
      const existing = cache.queries.get(queryId);
      if (!existing || isKnown(existing, version)) return;
      cache.queries.set(
        existing.id,
        create(QuerySchema, {
          ...existing,
          values: { ...existing.values, [columnKey]: value },
          version: version ?? existing.version,
        }),
      );
    }
  }
}

/** The feed can bring an edit's row, or a newer one, before the edit's own answer. */
function isKnown(row: { version: bigint } | undefined, version: bigint | undefined) {
  return row !== undefined && version !== undefined && row.version >= version;
}

export function upsert(rows: Map<string, Translation>, row: Translation) {
  const existing = rows.get(row.keyId);
  // A translation deleted and written again is a new row, whose version starts over.
  const replaced = Boolean(existing?.id && row.id && existing.id !== row.id);
  if (!existing || replaced || existing.version <= row.version) rows.set(row.keyId, row);
}

function upsertVersion<T extends { version: bigint }>(rows: Map<string, T>, id: string, row: T) {
  if ((rows.get(id)?.version ?? BigInt(0)) <= row.version) rows.set(id, row);
}

export function applyRecord(cache: Cache, { entity }: EntityRecord) {
  switch (entity.case) {
    case "translation":
      return upsert(cache.rows, entity.value);
    case "key":
      return upsertVersion(cache.keys, entity.value.id, entity.value);
    case "comment":
      return upsertVersion(cache.comments, entity.value.id, entity.value);
    case "segmentLock": {
      // Unlocking and locking again makes a new row, whose version starts over.
      const { keyId, id } = entity.value;
      if (cache.locks.get(keyId)?.id !== id) cache.locks.set(keyId, entity.value);
      else upsertVersion(cache.locks, keyId, entity.value);
      return;
    }
    // A query's version goes back when a column is deleted. The last one received is the newest.
    case "query":
      cache.queries.set(entity.value.id, entity.value);
      return;
    case "queryReply":
      cache.queryReplies.set(entity.value.id, entity.value);
      return;
    // Terms and words are only read here, so what the server sent last is the newest.
    case "glossaryConcept":
      cache.concepts.set(entity.value.id, entity.value);
      return;
    case "languageResources":
      cache.languageResources.set(entity.value.id, entity.value);
      return;
    case "listStatus":
      cache.lists.set(entity.value.id, entity.value);
      return;
    // A status has no version: the last one received is the newest.
    case "jobStatus":
      cache.jobs.set(entity.value.id, entity.value);
      return;
    case "qaScanStatus":
      cache.scans.set(entity.value.id, entity.value);
      return;
    case "sourceImportStatus":
      cache.imports.set(entity.value.id, entity.value);
  }
}

function applyTombstone(
  cache: Cache,
  { kind, id, keyId }: { kind: EntityKind; id: string; keyId: string },
) {
  switch (kind) {
    case EntityKind.KEY:
      cache.keys.delete(id);
      cache.rows.delete(id);
      cache.locks.delete(id);
      for (const comment of cache.comments.values())
        if (comment.keyId === id) cache.comments.delete(comment.id);
      return;
    case EntityKind.TRANSLATION:
      if (cache.rows.get(keyId)?.id === id) cache.rows.delete(keyId);
      return;
    case EntityKind.COMMENT:
      cache.comments.delete(id);
      return;
    case EntityKind.SEGMENT_LOCK:
      // The log does not say which key a deleted lock was on.
      for (const lock of cache.locks.values()) if (lock.id === id) cache.locks.delete(lock.keyId);
      return;
    case EntityKind.JOB_STATUS:
      cache.jobs.delete(id);
      return;
    case EntityKind.QA_SCAN_STATUS:
      cache.scans.delete(id);
      return;
    case EntityKind.SOURCE_IMPORT_STATUS:
      cache.imports.delete(id);
      return;
    case EntityKind.QUERY:
      cache.queries.delete(id);
      // Its replies went with it, and get no tombstones of their own.
      for (const reply of cache.queryReplies.values())
        if (reply.queryId === id) cache.queryReplies.delete(reply.id);
      return;
    case EntityKind.QUERY_REPLY:
      cache.queryReplies.delete(id);
      return;
    case EntityKind.GLOSSARY_CONCEPT:
      cache.concepts.delete(id);
  }
}

/**
 * How many queries and replies a delta deletes that the browser does not have, because they belong to
 * a query that was closed long ago. A page that got them from REST has to read them again.
 */
export function deletesOfOldQueries(cache: Cache, { changes }: Delta) {
  return changes.filter(({ change }) => {
    if (change.case !== "tombstone") return false;
    const { kind, id } = change.value;
    return (
      (kind === EntityKind.QUERY && !cache.queries.has(id)) ||
      (kind === EntityKind.QUERY_REPLY && !cache.queryReplies.has(id))
    );
  }).length;
}

export function applyDelta(cache: Cache, delta: Delta) {
  for (const { change } of delta.changes) {
    if (change.case === "upsert") applyRecord(cache, change.value);
    else if (change.case === "tombstone") applyTombstone(cache, change.value);
  }
  cache.cursor = delta.cursor;
}

// A delta can precede the receipt. Only rebase on the actual saved text,
// since the feed can already contain a newer version of the same row.
export function confirmedVersion(delta: Delta, mutation: Mutation) {
  const { intent } = mutation;
  if (intent.case !== "saveTranslation") return;
  for (const { mutationId, change } of delta.changes) {
    if (mutationId !== mutation.mutationId || change.case !== "upsert") continue;
    const { entity } = change.value;
    if (
      entity.case === "translation" &&
      entity.value.keyId === intent.value.keyId &&
      entity.value.text === intent.value.text
    ) {
      return entity.value.version;
    }
  }
}
