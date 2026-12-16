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
import { and, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { tagSyncChanges, userOrSystemSyncActor } from "@/lib/sync/sync-changes";

export const maxCatSegmentLockBatch = 200;

export type ContentEditorSegmentLockResult = {
  updatedCount: number;
  isLocked: boolean;
  /** Segments whose lock rows were inserted or deleted. Unlock omits ids that were already unlocked. */
  externalStringIds: string[];
};

function uniqueExternalStringIds(externalStringIds: string[]) {
  return [...new Set(externalStringIds.map((id) => id.trim()).filter((id) => id.length > 0))];
}

export async function listLockedCatSegmentIds(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  externalStringIds: string[];
}): Promise<Set<string>> {
  const externalStringIds = uniqueExternalStringIds(input.externalStringIds);
  const locked = new Set<string>();
  if (externalStringIds.length === 0) {
    return locked;
  }

  const rows = await db
    .select({
      externalStringId: schema.projectContentEditorSegmentLocks.externalStringId,
    })
    .from(schema.projectContentEditorSegmentLocks)
    .where(
      and(
        eq(schema.projectContentEditorSegmentLocks.organizationId, input.organizationId),
        eq(schema.projectContentEditorSegmentLocks.projectId, input.projectId),
        eq(schema.projectContentEditorSegmentLocks.targetLocale, input.targetLocale),
        inArray(schema.projectContentEditorSegmentLocks.externalStringId, externalStringIds),
      ),
    );

  for (const row of rows) {
    locked.add(row.externalStringId);
  }

  return locked;
}

export async function isCatSegmentLocked(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  externalStringId: string;
}): Promise<boolean> {
  const locked = await listLockedCatSegmentIds({
    ...input,
    externalStringIds: [input.externalStringId],
  });
  return locked.has(input.externalStringId);
}

export async function setCatSegmentLocks(input: {
  organizationId: string;
  projectId: string;
  targetLocale: string;
  externalStringIds: string[];
  isLocked: boolean;
  actorUserId?: string | null;
}): Promise<ContentEditorSegmentLockResult> {
  const externalStringIds = uniqueExternalStringIds(input.externalStringIds).slice(
    0,
    maxCatSegmentLockBatch,
  );
  if (externalStringIds.length === 0) {
    return { updatedCount: 0, isLocked: input.isLocked, externalStringIds: [] };
  }

  if (!input.isLocked) {
    const deleted = await db.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: userOrSystemSyncActor(input.actorUserId) });
      return tx
        .delete(schema.projectContentEditorSegmentLocks)
        .where(
          and(
            eq(schema.projectContentEditorSegmentLocks.organizationId, input.organizationId),
            eq(schema.projectContentEditorSegmentLocks.projectId, input.projectId),
            eq(schema.projectContentEditorSegmentLocks.targetLocale, input.targetLocale),
            inArray(schema.projectContentEditorSegmentLocks.externalStringId, externalStringIds),
          ),
        )
        .returning({
          externalStringId: schema.projectContentEditorSegmentLocks.externalStringId,
        });
    });
    const deletedIds = new Set(deleted.map((row) => row.externalStringId));
    const unlockedIds = externalStringIds.filter((id) => deletedIds.has(id));

    return { updatedCount: unlockedIds.length, isLocked: false, externalStringIds: unlockedIds };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tagSyncChanges(tx, { actor: userOrSystemSyncActor(input.actorUserId) });
    await tx
      .insert(schema.projectContentEditorSegmentLocks)
      .values(
        externalStringIds.map((externalStringId) => ({
          organizationId: input.organizationId,
          projectId: input.projectId,
          targetLocale: input.targetLocale,
          externalStringId,
          lockedByUserId: input.actorUserId ?? null,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [
          schema.projectContentEditorSegmentLocks.organizationId,
          schema.projectContentEditorSegmentLocks.projectId,
          schema.projectContentEditorSegmentLocks.targetLocale,
          schema.projectContentEditorSegmentLocks.externalStringId,
        ],
        set: {
          lockedByUserId: input.actorUserId ?? null,
          updatedAt: now,
        },
      });
  });

  return { updatedCount: externalStringIds.length, isLocked: true, externalStringIds };
}

export async function attachCatSegmentLocks<
  T extends {
    targetLocale: string;
    segments: Array<{ externalStringId: string; isLocked?: boolean }>;
  },
>(input: { organizationId: string; projectId: string; contentEditorQueue: T }): Promise<T> {
  const lockedIds = await listLockedCatSegmentIds({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocale: input.contentEditorQueue.targetLocale,
    externalStringIds: input.contentEditorQueue.segments.map((segment) => segment.externalStringId),
  });
  if (lockedIds.size === 0) {
    return input.contentEditorQueue;
  }

  return {
    ...input.contentEditorQueue,
    segments: input.contentEditorQueue.segments.map((segment) =>
      lockedIds.has(segment.externalStringId) ? { ...segment, isLocked: true } : segment,
    ),
  };
}
