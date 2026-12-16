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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { and, asc, eq, gt, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import {
  projectTranslationRevisionColumns,
  recordProjectTranslationRevisions,
  writeProjectTranslations,
} from "@/lib/projects/translations/project-translation-revisions";
import { setCatSegmentLocks } from "@/lib/projects/content-editor/content-editor-segment-lock-service";
import { NativeContentEditorCommentService } from "@/lib/projects/content-editor/native-content-editor-comment-service";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import { SYNC_CHANGES_RESET_THRESHOLD, tagSyncChanges } from "./sync-changes";

const organizationIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  for (const id of organizationIds.splice(0)) {
    await db.delete(schema.organizations).where(eq(schema.organizations.id, id));
  }
  for (const id of userIds.splice(0)) {
    await db.delete(schema.users).where(eq(schema.users.id, id));
  }
});

/** A native project with one source file on main holding `keys` keys. */
async function seedProject(keys: number) {
  const suffix = randomUUID();
  const organizationId = randomUUID();
  const userId = randomUUID();
  const projectId = `project_${suffix.slice(0, 8)}`;
  organizationIds.push(organizationId);
  userIds.push(userId);
  await db.execute(sql`INSERT INTO users (id, workos_user_id, email)
    VALUES (${userId}, ${`user_${suffix}`}, ${`${suffix}@example.com`})`);
  await db.execute(sql`INSERT INTO organizations (id, workos_organization_id, name, slug, lifecycle_status)
    VALUES (${organizationId}, ${`org_${suffix}`}, ${`Sync ${suffix}`}, ${`sync-${suffix.slice(0, 12)}`}, 'active')`);
  await db.execute(sql`INSERT INTO projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
    VALUES (${projectId}, ${organizationId}, ${userId}, 'Project', ${`S${suffix.replaceAll("-", "").slice(0, 8).toUpperCase()}`},
      'native', 'en', '["fr"]'::jsonb)`);
  const file = await db.execute<{
    id: string;
  }>(sql`INSERT INTO repository_source_files (organization_id, project_id, source_path)
    VALUES (${organizationId}, ${projectId}, 'en.json') RETURNING id`);
  const keyRows = await db.execute<{ id: string }>(sql`INSERT INTO project_translation_keys
      (organization_id, project_id, repository_source_file_id, key, source_text, normalized_source_text)
    SELECT ${organizationId}, ${projectId}, ${file.rows[0]!.id}, 'key_' || n, 'Source ' || n, 'source ' || n
    FROM generate_series(1, ${keys}::int) n ORDER BY n RETURNING id`);
  return { organizationId, projectId, userId, keyIds: keyRows.rows.map((row) => row.id) };
}

async function lastSeq() {
  const result = await db.execute<{ seq: string }>(
    sql`SELECT coalesce(max(seq), 0)::text AS seq FROM sync_changes`,
  );
  return Number(result.rows[0]!.seq);
}

function changesAfter(projectId: string, seq: number) {
  return db
    .select()
    .from(schema.syncChanges)
    .where(and(eq(schema.syncChanges.projectId, projectId), gt(schema.syncChanges.seq, seq)))
    .orderBy(asc(schema.syncChanges.seq));
}

describe("sync_changes triggers with Drizzle writers", () => {
  it("logs one change per translation a Drizzle upsert writes", async () => {
    const { organizationId, projectId, keyIds } = await seedProject(1);
    const keyId = keyIds[0]!;
    const upsert = (text: string) =>
      writeProjectTranslations(
        db,
        {
          organizationId,
          translationKeyIds: [keyId],
          targetLocales: ["fr"],
          actor: { actorKind: "system" },
        },
        async (tx, before) => {
          const saved = await tx
            .insert(schema.projectTranslations)
            .values({
              organizationId,
              projectId,
              translationKeyId: keyId,
              targetLocale: "fr",
              text,
              status: "draft",
              provenance: "translation_job",
              origin: "machine",
            })
            .onConflictDoUpdate({
              target: [
                schema.projectTranslations.translationKeyId,
                schema.projectTranslations.targetLocale,
              ],
              set: { text: sql`excluded.text`, updatedAt: sql`now()` },
            })
            .returning(projectTranslationRevisionColumns);
          await recordProjectTranslationRevisions(tx, { before, saved });
        },
      );

    const start = await lastSeq();
    await upsert("Bonjour");
    await upsert("Salut");
    await upsert("Salut");

    const changes = await changesAfter(projectId, start);
    expect(changes.map((change) => [change.entityKind, change.branchName, change.version])).toEqual(
      [
        ["translation", "main", 1],
        ["translation", "main", 2],
      ],
    );
  });

  it("turns an import over the threshold into reset markers", async () => {
    const rows = SYNC_CHANGES_RESET_THRESHOLD + 100;
    const { organizationId, projectId } = await seedProject(rows);
    const entries: Record<string, string> = {};
    for (let i = 1; i <= rows; i++) entries[`key_${i}`] = `Importé ${i}`;

    const start = await lastSeq();
    const counts = await new ProjectTranslationService(db).importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries,
    });
    expect(counts.imported).toBe(rows);

    const changes = await changesAfter(projectId, start);
    // One marker per write transaction, and no row-by-row changes.
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.length).toBeLessThan(rows / 100);
    for (const change of changes) {
      expect(change.entityKind).toBe("reset");
      expect(change.branchName).toBe("main");
      expect(change.operationId).toMatch(/^import:/);
    }
  });

  it("logs a small import row by row with its operation id", async () => {
    const { organizationId, projectId } = await seedProject(3);
    const start = await lastSeq();
    await new ProjectTranslationService(db).importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries: { key_1: "Un", key_2: "Deux", key_3: "Trois" },
    });
    const changes = await changesAfter(projectId, start);
    expect(changes.map((change) => change.entityKind)).toEqual([
      "translation",
      "translation",
      "translation",
    ]);
    expect(new Set(changes.map((change) => change.operationId)).size).toBe(1);
  });
});

describe("sync_changes actor tags", () => {
  it("records the user behind a translation save, a comment and a segment lock", async () => {
    const { organizationId, projectId, userId, keyIds } = await seedProject(1);
    const keyId = keyIds[0]!;
    const start = await lastSeq();

    await writeProjectTranslations(
      db,
      {
        organizationId,
        translationKeyIds: [keyId],
        targetLocales: ["fr"],
        actor: { actorKind: "user", actorUserId: userId },
      },
      async (tx, before) => {
        const saved = await tx
          .insert(schema.projectTranslations)
          .values({
            organizationId,
            projectId,
            translationKeyId: keyId,
            targetLocale: "fr",
            text: "Bonjour",
            status: "draft",
            provenance: "manual",
            origin: "human",
          })
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(tx, { before, saved });
      },
    );
    const comments = new NativeContentEditorCommentService(db, new ProjectTranslationService(db));
    const comment = await comments.save({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      translationKeyId: keyId,
      text: "Check the tone",
      actorUserId: userId,
    });
    expect(comment).not.toBeNull();
    await setCatSegmentLocks({
      organizationId,
      projectId,
      targetLocale: "fr",
      externalStringIds: [keyId],
      isLocked: true,
      actorUserId: userId,
    });

    const changes = await changesAfter(projectId, start);
    expect(changes.map((change) => change.entityKind)).toEqual([
      "translation",
      "translation_comment",
      "segment_lock",
    ]);
    for (const change of changes) {
      expect(change.actorKind).toBe("user");
      expect(change.actorUserId).toBe(userId);
    }
  });

  it("records an agent write with its operation id and no person", async () => {
    const { organizationId, projectId, keyIds } = await seedProject(1);
    const start = await lastSeq();
    await writeProjectTranslations(
      db,
      {
        organizationId,
        translationKeyIds: keyIds,
        targetLocales: ["fr"],
        actor: { actorKind: "agent" },
        operationId: "job:sync-actor-test",
      },
      async (tx, before) => {
        const saved = await tx
          .insert(schema.projectTranslations)
          .values({
            organizationId,
            projectId,
            translationKeyId: keyIds[0]!,
            targetLocale: "fr",
            text: "Salut",
            status: "needs_review",
            provenance: "agent",
            origin: "machine",
          })
          .returning(projectTranslationRevisionColumns);
        await recordProjectTranslationRevisions(tx, { before, saved });
      },
    );

    const [change] = await changesAfter(projectId, start);
    expect(change).toMatchObject({
      actorKind: "agent",
      actorUserId: null,
      operationId: "job:sync-actor-test",
    });
  });

  it("rejects a user actor without a user id", async () => {
    await expect(
      db.transaction((tx) => tagSyncChanges(tx, { actor: { actorKind: "user", actorUserId: "" } })),
    ).rejects.toThrow("a user actor needs actorUserId");
  });
});
