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
import { type Translation, TranslationSchema, EntityKind } from "./gen/harmonia/v1/entities_pb";
import { type Mutation, MutationSchema } from "./gen/harmonia/v1/mutation_pb";
import type { Scope } from "./gen/harmonia/v1/subscribe_pb";
import type { Delta } from "./gen/harmonia/v1/delta_pb";

export type Owner = { userId: string; organizationId: string };
export type Cache = { cursor: string; rows: Map<string, Translation> };
export type Pending = { scope: Scope; mutation: Mutation };
export type Queue = { clientId: string; counter: bigint; edits: Pending[] };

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
  if ((rows.get(row.keyId)?.version ?? BigInt(0)) <= row.version) rows.set(row.keyId, row);
}

export function applyDelta(cache: Cache, delta: Delta) {
  for (const { change } of delta.changes) {
    if (change.case === "upsert" && change.value.entity.case === "translation") {
      upsert(cache.rows, change.value.entity.value);
    } else if (change.case === "tombstone") {
      const { kind, id, keyId } = change.value;
      if (kind === EntityKind.KEY) cache.rows.delete(id);
      if (kind === EntityKind.TRANSLATION && cache.rows.get(keyId)?.id === id)
        cache.rows.delete(keyId);
    }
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
