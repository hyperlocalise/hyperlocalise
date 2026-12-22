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
import { create } from "@bufbuild/protobuf";
import {
  EntityKind,
  TranslationSchema,
  type Comment,
  type Key,
  type Record as EntityRecord,
  type SegmentLock,
  type Translation,
} from "./gen/harmonia/v1/entities_pb";
import { type Mutation, MutationSchema } from "./gen/harmonia/v1/mutation_pb";
import type { Scope } from "./gen/harmonia/v1/subscribe_pb";
import type { Delta } from "./gen/harmonia/v1/delta_pb";

export type Owner = { userId: string; organizationId: string };
/** One scope's synced rows. Never change a row in place: readers compare them by reference. */
export type Cache = {
  cursor: string;
  /** Translations by key id. */
  rows: Map<string, Translation>;
  /** Keys by id. */
  keys: Map<string, Key>;
  /** Comments by id. */
  comments: Map<string, Comment>;
  /** Segment locks by key id. */
  locks: Map<string, SegmentLock>;
};
export type Pending = { scope: Scope; mutation: Mutation };
export type Queue = { clientId: string; counter: bigint; edits: Pending[] };

export function emptyCache(cursor = ""): Cache {
  return { cursor, rows: new Map(), keys: new Map(), comments: new Map(), locks: new Map() };
}

export function scopeKey(scope: Scope) {
  return JSON.stringify([
    scope.organizationId,
    scope.projectId,
    scope.branch,
    scope.fileId,
    scope.locale,
  ]);
}

export interface Replica {
  load(owner: Owner, scope: Scope): Promise<Cache>;
  store(owner: Owner, scope: Scope, cache: Cache): Promise<void>;
  /** Forgets a scope's rows, for one the owner may no longer read. */
  remove(owner: Owner, scope: Scope): Promise<void>;
  queue(owner: Owner): Promise<Queue>;
  enqueue(owner: Owner, edit: Pending): Promise<Queue>;
  settle(owner: Owner, mutationId: string, appliedVersion?: bigint): Promise<Queue>;
}

export function saveIntent(
  scope: Scope,
  keyId: string,
  text: string,
  baseVersion: bigint,
): Pending {
  return {
    scope,
    mutation: create(MutationSchema, {
      mutationId: crypto.randomUUID(),
      baseVersion,
      intent: { case: "saveTranslation", value: { keyId, text, locale: scope.locale } },
    }),
  };
}

export function overlay(rows: Map<string, Translation>, mutation: Mutation, version?: bigint) {
  if (mutation.intent.case !== "saveTranslation") return;
  const { keyId, locale, text } = mutation.intent.value;
  const existing = rows.get(keyId);
  if (version !== undefined && existing && existing.version >= version) return;
  rows.set(
    keyId,
    create(TranslationSchema, {
      ...(existing ?? create(TranslationSchema)),
      keyId,
      locale,
      text,
      version: version ?? existing?.version ?? BigInt(0),
    }),
  );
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
    }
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
  }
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
