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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import {
  persistFileJobTranslations,
  upsertProjectTranslationKeysFromEntries,
} from "@/lib/projects/translations/project-translation-service";
import {
  findFileTranslationMemoryFuzzyMatches,
  persistFileTranslationMemoryEntries,
  reuseFileTranslationMemoryEntries,
} from "@/lib/translation/file-memory";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function attachMemory(
  input: {
    organizationId: string;
    projectId: string;
    userId: string;
    priority: number;
    matchPenalty?: number;
  },
  entries: Array<{ sourceText: string; targetText: string; reviewStatus?: "approved" | "pending" }>,
) {
  const [memory] = await db
    .insert(schema.memories)
    .values({
      organizationId: input.organizationId,
      createdByUserId: input.userId,
      name: `TM ${input.priority}`,
    })
    .returning();
  await db.insert(schema.projectMemories).values({
    organizationId: input.organizationId,
    projectId: input.projectId,
    memoryId: memory!.id,
    priority: input.priority,
    matchPenalty: input.matchPenalty ?? 0,
  });
  if (entries.length > 0) {
    await db.insert(schema.memoryEntries).values(
      entries.map((entry) => ({
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: entry.sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
        targetText: entry.targetText,
        reviewStatus: entry.reviewStatus ?? "approved",
      })),
    );
  }
  return memory!;
}

describe("persistFileTranslationMemoryEntries", () => {
  it("leaves an entry alone when a later job brings the same translation", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const memory = await attachMemory(
      { organizationId: organization.id, projectId: project.id, userId: user.id, priority: 0 },
      [],
    );
    await db
      .update(schema.projectMemories)
      .set({ writable: true })
      .where(eq(schema.projectMemories.memoryId, memory.id));
    const save = async (jobId: string, targetEntries: Record<string, string>) => {
      await persistFileTranslationMemoryEntries({
        projectId: project.id,
        jobId,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourcePath: SOURCE_PATH,
        sourceFileHash: jobId,
        sourceEntries: { same: "Save", changed: "Open" },
        targetEntries,
      });
      const rows = await db
        .select()
        .from(schema.memoryEntries)
        .where(eq(schema.memoryEntries.memoryId, memory.id));
      return new Map(rows.map((row) => [row.sourceText, row]));
    };

    const first = await save("job_1", { same: "Enregistrer", changed: "Ouvrir" });
    const second = await save("job_2", { same: "Enregistrer", changed: "Ouvrez" });

    expect(second.get("Save")).toEqual(first.get("Save"));
    expect(second.get("Open")).toMatchObject({
      targetText: "Ouvrez",
      externalKey: "job_2:fr-FR:changed",
      version: 2,
    });
  });
});

describe("reuseFileTranslationMemoryEntries with a threshold", () => {
  it("reuses only exact matches by default and fuzzy matches above the threshold", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await attachMemory(
      { organizationId: organization.id, projectId: project.id, userId: user.id, priority: 0 },
      [
        { sourceText: "Save your changes", targetText: "Enregistrez vos modifications" },
        {
          sourceText: "Download the translated files once every language is approved",
          targetText: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
        },
        {
          sourceText: "Delete this project",
          targetText: "Supprimer ce projet",
          reviewStatus: "pending",
        },
      ],
    );
    const sourceEntries = {
      exact: "Save your changes",
      close: "Download the translated files once every language is approved!",
      far: "Something completely different here",
      pending: "Delete this project",
    };
    const input = {
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries,
    };

    const exactOnly = await reuseFileTranslationMemoryEntries(input);
    expect(exactOnly.prefilled).toEqual({ exact: "Enregistrez vos modifications" });
    expect(exactOnly.scoresByKey).toEqual({ exact: 100 });

    const fuzzy = await reuseFileTranslationMemoryEntries({ ...input, memoryThreshold: 90 });
    expect(fuzzy.prefilled).toEqual({
      exact: "Enregistrez vos modifications",
      close: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
    });
    expect(fuzzy.scoresByKey.exact).toBe(100);
    expect(fuzzy.scoresByKey.close).toBeGreaterThanOrEqual(90);
    expect(fuzzy.scoresByKey.close).toBeLessThan(100);
    expect(fuzzy.matchesByKey.close?.[0]?.matchScore).toBe(fuzzy.scoresByKey.close);

    // A threshold above the close match's score leaves it to the model.
    const strict = await reuseFileTranslationMemoryEntries({ ...input, memoryThreshold: 99 });
    expect(Object.keys(strict.prefilled)).toEqual(["exact"]);
  });

  it("puts the string's own numbers and tags into a match that differs only in them", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await attachMemory(
      { organizationId: organization.id, projectId: project.id, userId: user.id, priority: 0 },
      [{ sourceText: "Order 1027 has shipped", targetText: "La commande 1027 est partie" }],
    );
    const result = await reuseFileTranslationMemoryEntries({
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: {
        number: "Order 5512 has shipped",
        tag: "<p>Order 1027 has shipped</p>",
        words: "Order 5512 was shipped",
      },
      memoryThreshold: 70,
    });
    expect(result.prefilled).toEqual({
      number: "La commande 5512 est partie",
      tag: "<p>La commande 1027 est partie</p>",
      words: "La commande 1027 est partie",
    });
    // Never confirmed without a person: the score is that of the entry's own text.
    expect(result.scoresByKey.number).toBeLessThan(100);
  });

  it("takes the match from the memory the project searches first", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const ids = { organizationId: organization.id, projectId: project.id, userId: user.id };
    await attachMemory({ ...ids, priority: 1 }, [
      { sourceText: "Save your changes", targetText: "Second" },
    ]);
    await attachMemory({ ...ids, priority: 0 }, [
      { sourceText: "Save your changes", targetText: "First" },
    ]);
    const result = await reuseFileTranslationMemoryEntries({
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { save: "Save your changes" },
    });
    expect(result.prefilled).toEqual({ save: "First" });
  });

  it("takes a memory's match penalty off its scores", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const ids = { organizationId: organization.id, projectId: project.id, userId: user.id };
    await attachMemory({ ...ids, priority: 0, matchPenalty: 10 }, [
      { sourceText: "Save your changes", targetText: "Old save" },
      { sourceText: "Open the settings", targetText: "Old open" },
      { sourceText: "Download the translated files once approved", targetText: "Old download" },
    ]);
    await attachMemory({ ...ids, priority: 1 }, [
      { sourceText: "Save your changes", targetText: "Trusted save" },
      {
        sourceText: "Download the translated files once approved.",
        targetText: "Trusted download",
      },
    ]);
    const input = {
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: {
        save: "Save your changes",
        open: "Open the settings",
        download: "Download the translated files once approved",
      },
    };

    // An exact match of the memory with a penalty is no longer exact.
    const exactOnly = await reuseFileTranslationMemoryEntries(input);
    expect(exactOnly.prefilled).toEqual({ save: "Trusted save" });

    // It scores 90, and a closer fuzzy match of the other memory wins.
    const fuzzy = await reuseFileTranslationMemoryEntries({ ...input, memoryThreshold: 75 });
    expect(fuzzy.prefilled).toEqual({
      save: "Trusted save",
      open: "Old open",
      download: "Trusted download",
    });
    expect(fuzzy.scoresByKey).toMatchObject({ save: 100, open: 90 });
    expect(fuzzy.scoresByKey.download).toBeGreaterThan(90);
    expect(fuzzy.scoresByKey.download).toBeLessThan(100);

    const strict = await reuseFileTranslationMemoryEntries({ ...input, memoryThreshold: 95 });
    expect(Object.keys(strict.prefilled).toSorted()).toEqual(["download", "save"]);
  });
});

describe("findFileTranslationMemoryFuzzyMatches", () => {
  it("finds matches once that later reuse calls take without scanning the memory again", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const memory = await attachMemory(
      { organizationId: organization.id, projectId: project.id, userId: user.id, priority: 0 },
      [
        {
          sourceText: "Download the translated files once every language is approved",
          targetText: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
        },
      ],
    );
    const close = "Download the translated files once every language is approved!";
    const lookup = { projectId: project.id, sourceLocale: "en-US", targetLocale: "fr-FR" };

    const matches = await findFileTranslationMemoryFuzzyMatches({
      ...lookup,
      sourceTexts: [close, "Something completely different here", close],
      memoryThreshold: 90,
    });
    expect([...matches.keys()]).toEqual([close]);
    expect(matches.get(close)?.score).toBeGreaterThanOrEqual(90);

    // An exact threshold finds nothing without reading the memory.
    await expect(
      findFileTranslationMemoryFuzzyMatches({
        ...lookup,
        sourceTexts: [close],
        memoryThreshold: 100,
      }),
    ).resolves.toEqual(new Map());

    // A new entry the scan would now find is not looked for: the matches given are used.
    await db.insert(schema.memoryEntries).values({
      memoryId: memory.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Something completely different here.",
      normalizedSourceText: normalizeTranslationMemorySourceText(
        "Something completely different here.",
      ),
      targetText: "Tout autre chose ici.",
      reviewStatus: "approved",
    });
    const reuse = await reuseFileTranslationMemoryEntries({
      ...lookup,
      sourceEntries: { close, far: "Something completely different here" },
      memoryThreshold: 90,
      fuzzyMatches: matches,
    });
    expect(reuse.prefilled).toEqual({
      close: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
    });
    expect(reuse.scoresByKey.close).toBe(matches.get(close)?.score);
  });
});

describe("persistFileJobTranslations pre-translation", () => {
  async function seedKeys() {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        { key: "exact", text: "Save your changes", context: null },
        { key: "ai", text: "Welcome back", context: null },
        { key: "locked", text: "Sign out", context: null },
      ],
    });
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
    const keyId = Object.fromEntries(keys.map((row) => [row.key, row.id]));
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "running",
        workflowRunId: `run_${randomUUID()}`,
        inputPayload: {},
      })
      .returning();
    return { organization, project, keyId, job: job! };
  }

  it("approves and locks confirmed exact matches, and leaves locked strings alone", async () => {
    const { organization, project, keyId, job } = await seedKeys();
    // Someone locked this string in the content editor.
    await db.insert(schema.projectContentEditorSegmentLocks).values({
      organizationId: organization.id,
      projectId: project.id,
      targetLocale: "fr-FR",
      externalStringId: keyId.locked!,
    });

    await persistFileJobTranslations({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourcePath: SOURCE_PATH,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { exact: "Save your changes", ai: "Welcome back", locked: "Sign out" },
      targetEntries: {
        exact: "Enregistrez vos modifications",
        ai: "Bon retour",
        locked: "Se déconnecter",
      },
      approvedKeys: ["exact"],
      lockKeys: ["exact"],
      memoryKeys: ["exact"],
    });

    const rows = await db
      .select({
        translationKeyId: schema.projectTranslations.translationKeyId,
        status: schema.projectTranslations.status,
        origin: schema.projectTranslations.origin,
        reviewedAt: schema.projectTranslations.reviewedAt,
      })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, project.id));
    const byKey = new Map(rows.map((row) => [row.translationKeyId, row]));
    expect(byKey.get(keyId.exact!)?.status).toBe("approved");
    expect(byKey.get(keyId.exact!)?.reviewedAt).not.toBeNull();
    expect(byKey.get(keyId.ai!)?.status).toBe("needs_review");
    expect(byKey.get(keyId.ai!)?.reviewedAt).toBeNull();
    // The memory's text is labelled memory, the model's machine.
    expect(byKey.get(keyId.exact!)?.origin).toBe("memory");
    expect(byKey.get(keyId.ai!)?.origin).toBe("machine");
    expect(byKey.has(keyId.locked!)).toBe(false);

    const locks = await db
      .select({ externalStringId: schema.projectContentEditorSegmentLocks.externalStringId })
      .from(schema.projectContentEditorSegmentLocks)
      .where(
        and(
          eq(schema.projectContentEditorSegmentLocks.projectId, project.id),
          eq(schema.projectContentEditorSegmentLocks.targetLocale, "fr-FR"),
        ),
      );
    expect(locks.map((lock) => lock.externalStringId).sort()).toEqual(
      [keyId.exact!, keyId.locked!].sort(),
    );
  });
});
