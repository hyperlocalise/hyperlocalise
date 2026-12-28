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

import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import {
  saveNativeProjectContentEditorTranslation,
  updateNativeProjectTranslationStatus,
} from "@/lib/projects/content-editor/native-content-editor-service";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { memoryEntryContextKey } from "@/lib/translation/memory-entry-context";

import { writeApprovedTranslationsToProjectMemories } from "./write-approved-project-translations";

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

/** A native project with `en.json` holding two keys and memories attached as given. */
async function seedProject(memories: Array<{ writable: boolean; status?: "active" | "archived" }>) {
  const suffix = randomUUID();
  const organizationId = randomUUID();
  const userId = randomUUID();
  const projectId = `project_${suffix.slice(0, 8)}`;
  organizationIds.push(organizationId);
  userIds.push(userId);
  await db.execute(sql`INSERT INTO users (id, workos_user_id, email)
    VALUES (${userId}, ${`user_${suffix}`}, ${`${suffix}@example.com`})`);
  await db.execute(sql`INSERT INTO organizations (id, workos_organization_id, name, slug, lifecycle_status)
    VALUES (${organizationId}, ${`org_${suffix}`}, ${`Memory ${suffix}`}, ${`tm-${suffix.slice(0, 12)}`}, 'active')`);
  await db.execute(sql`INSERT INTO projects (id, organization_id, created_by_user_id, name, identifier, source, source_locale, target_locales)
    VALUES (${projectId}, ${organizationId}, ${userId}, 'Project', ${`M${suffix.replaceAll("-", "").slice(0, 8).toUpperCase()}`},
      'native', 'en_US', '["fr"]'::jsonb)`);
  const file = await db.execute<{ id: string }>(sql`INSERT INTO repository_source_files
      (organization_id, project_id, source_path)
    VALUES (${organizationId}, ${projectId}, 'en.json') RETURNING id`);
  await db.execute(sql`INSERT INTO project_translation_keys
      (organization_id, project_id, repository_source_file_id, key, context, source_text, normalized_source_text)
    VALUES (${organizationId}, ${projectId}, ${file.rows[0]!.id}, 'open', 'button', 'Open', 'open'),
      (${organizationId}, ${projectId}, ${file.rows[0]!.id}, 'title', NULL, 'Home', 'home')`);
  const memoryIds: string[] = [];
  for (const [priority, memory] of memories.entries()) {
    const [row] = await db
      .insert(schema.memories)
      .values({
        organizationId,
        name: `TM ${priority}`,
        description: "",
        source: "native",
        status: memory.status ?? "active",
      })
      .returning({ id: schema.memories.id });
    await db.insert(schema.projectMemories).values({
      organizationId,
      projectId,
      memoryId: row!.id,
      priority,
      writable: memory.writable,
    });
    memoryIds.push(row!.id);
  }
  return { organizationId, projectId, memoryIds };
}

function memoryUnits(memoryId: string) {
  return db
    .select({
      sourceLocale: schema.memoryEntries.sourceLocale,
      sourceText: schema.memoryEntries.sourceText,
      targetText: schema.memoryEntries.targetText,
      reviewStatus: schema.memoryEntries.reviewStatus,
      contextKey: schema.memoryEntries.contextKey,
    })
    .from(schema.memoryEntries)
    .where(eq(schema.memoryEntries.memoryId, memoryId))
    .orderBy(schema.memoryEntries.sourceText);
}

describe("approved translations in project memories", () => {
  it("writes an approved import into writable memories only", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([
      { writable: true },
      { writable: false },
      { writable: true, status: "archived" },
    ]);
    const [own, shared, archived] = memoryIds;

    await new ProjectTranslationService().importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries: { open: "Ouvrir", title: "Accueil" },
    });

    expect(await memoryUnits(own!)).toEqual([
      {
        sourceLocale: "en-US",
        sourceText: "Home",
        targetText: "Accueil",
        reviewStatus: "approved",
        contextKey: memoryEntryContextKey({ segmentKey: "title" }),
      },
      {
        sourceLocale: "en-US",
        sourceText: "Open",
        targetText: "Ouvrir",
        reviewStatus: "approved",
        contextKey: memoryEntryContextKey({ segmentKey: "open", context: "button" }),
      },
    ]);
    expect(await memoryUnits(shared!)).toEqual([]);
    expect(await memoryUnits(archived!)).toEqual([]);
  });

  it("writes nothing into a memory that takes no translations from projects", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([
      { writable: true },
      { writable: true },
    ]);
    const [off, on] = memoryIds;
    await db
      .update(schema.memories)
      .set({ autoAddFromProjects: false })
      .where(eq(schema.memories.id, off!));

    await new ProjectTranslationService().importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries: { open: "Ouvrir" },
    });

    expect(await memoryUnits(off!)).toEqual([]);
    expect(await memoryUnits(on!)).toHaveLength(1);
  });

  it("writes a content editor approval, but not a draft save", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([{ writable: true }]);
    const [key] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, projectId))
      .orderBy(schema.projectTranslationKeys.key);
    const target = { organizationId, projectId, translationKeyId: key!.id, targetLocale: "fr" };

    await saveNativeProjectContentEditorTranslation({
      ...target,
      sourcePath: "en.json",
      text: "Ouvrir",
      provenance: "agent",
    });
    expect(await memoryUnits(memoryIds[0]!)).toEqual([]);

    await updateNativeProjectTranslationStatus({ ...target, status: "approved" });
    expect(await memoryUnits(memoryIds[0]!)).toMatchObject([
      { sourceText: "Open", targetText: "Ouvrir", reviewStatus: "approved" },
    ]);
  });

  it("records who approved the text, and forgets them when the next approver is unknown", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([{ writable: true }]);
    await new ProjectTranslationService().importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries: { open: "Ouvrir" },
    });
    const [translation] = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, projectId));
    const reviewerId = userIds.at(-1)!;
    const writeReviewedBy = async (reviewedByUserId: string | null, reviewedAt: Date | null) => {
      await db
        .update(schema.projectTranslations)
        .set({ reviewedByUserId, reviewedAt })
        .where(eq(schema.projectTranslations.id, translation!.id));
      await writeApprovedTranslationsToProjectMemories(db, {
        organizationId,
        projectId,
        translationIds: [translation!.id],
      });
      return db
        .select({
          reviewedByUserId: schema.memoryEntries.reviewedByUserId,
          reviewedAt: schema.memoryEntries.reviewedAt,
          modifiedByUserId: schema.memoryEntries.modifiedByUserId,
        })
        .from(schema.memoryEntries)
        .where(eq(schema.memoryEntries.memoryId, memoryIds[0]!));
    };

    const reviewedAt = new Date("2026-12-03T09:00:00.000Z");
    expect(await writeReviewedBy(reviewerId, reviewedAt)).toEqual([
      { reviewedByUserId: reviewerId, reviewedAt, modifiedByUserId: reviewerId },
    ]);
    expect(await writeReviewedBy(null, null)).toEqual([
      { reviewedByUserId: null, reviewedAt: null, modifiedByUserId: null },
    ]);
  });

  it("does not write an import sent for review", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([{ writable: true }]);

    await new ProjectTranslationService().importApprovedTranslationsFromEntries({
      organizationId,
      projectId,
      sourcePath: "en.json",
      targetLocale: "fr",
      entries: { title: "Accueil" },
      status: "needs_review",
    });

    expect(await memoryUnits(memoryIds[0]!)).toEqual([]);
  });

  it("updates the unit on re-approval and moves the external key to a changed source", async () => {
    const { organizationId, projectId, memoryIds } = await seedProject([{ writable: true }]);
    const service = new ProjectTranslationService();
    const importTitle = (text: string) =>
      service.importApprovedTranslationsFromEntries({
        organizationId,
        projectId,
        sourcePath: "en.json",
        targetLocale: "fr",
        entries: { title: text },
      });

    await importTitle("Accueil");
    await importTitle("Page d'accueil");
    expect((await memoryUnits(memoryIds[0]!)).map((unit) => unit.targetText)).toEqual([
      "Page d'accueil",
    ]);

    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Home page" })
      .where(eq(schema.projectTranslationKeys.projectId, projectId));
    const translations = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, projectId));
    await writeApprovedTranslationsToProjectMemories(db, {
      organizationId,
      projectId,
      translationIds: translations.map((row) => row.id),
    });

    const entries = await db
      .select({
        sourceText: schema.memoryEntries.sourceText,
        externalKey: schema.memoryEntries.externalKey,
      })
      .from(schema.memoryEntries)
      .where(eq(schema.memoryEntries.memoryId, memoryIds[0]!))
      .orderBy(schema.memoryEntries.sourceText);
    expect(entries.map((entry) => entry.sourceText)).toEqual(["Home", "Home page"]);
    expect(entries[0]!.externalKey).toBeNull();
    expect(entries[1]!.externalKey).toMatch(/:fr$/);
  });
});
