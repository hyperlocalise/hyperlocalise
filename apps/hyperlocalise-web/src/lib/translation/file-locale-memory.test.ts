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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import * as memoryMatches from "@/lib/reporting/memory-matches";
import { prepareFileLocaleMemory } from "@/lib/translation/file-locale-memory";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await projectFixture.cleanup();
});

async function setUp() {
  const fixture = await projectFixture.createStoredProjectFixture();
  const [memory] = await db
    .insert(schema.memories)
    .values({
      organizationId: fixture.organization.id,
      createdByUserId: fixture.user.id,
      name: "TM",
    })
    .returning();
  await db.insert(schema.projectMemories).values({
    organizationId: fixture.organization.id,
    projectId: fixture.project.id,
    memoryId: memory!.id,
    priority: 0,
  });
  const entries = [
    { sourceText: "Save your changes", targetText: "Enregistrez vos modifications" },
    {
      sourceText: "Download the translated files once every language is approved",
      targetText: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
    },
  ];
  await db.insert(schema.memoryEntries).values(
    entries.map((entry) => ({
      memoryId: memory!.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: entry.sourceText,
      normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
      targetText: entry.targetText,
      reviewStatus: "approved" as const,
    })),
  );
  const [job] = await db
    .insert(schema.jobs)
    .values({
      id: `job_${randomUUID()}`,
      organizationId: fixture.organization.id,
      projectId: fixture.project.id,
      createdByUserId: fixture.user.id,
      kind: "translation",
      status: "running",
      workflowRunId: `run_${randomUUID()}`,
      inputPayload: {},
    })
    .returning();
  return { ...fixture, job: job! };
}

describe("prepareFileLocaleMemory", () => {
  it("records the analysis and reuses fuzzy matches from one matching pass", async () => {
    const { organization, project, job } = await setUp();
    const matching = vi.spyOn(memoryMatches, "findBestMemoryMatches");

    const result = await prepareFileLocaleMemory({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: {
        exact: "Save your changes",
        close: "Download the translated files once every language is approved!",
        far: "Something completely different here",
      },
      reuseMemory: true,
      memoryThreshold: 90,
    });

    expect(matching).toHaveBeenCalledTimes(1);
    expect(result.prefilled).toEqual({
      exact: "Enregistrez vos modifications",
      close: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
    });
    expect(result.scoresByKey.exact).toBe(100);
    const rows = await db
      .select({
        segmentId: schema.reportingAnalyses.segmentId,
        matchScore: schema.reportingAnalyses.matchScore,
      })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.jobId, job.id));
    const scores = Object.fromEntries(rows.map((row) => [row.segmentId, row.matchScore]));
    expect(scores.exact).toBe(100);
    expect(scores.close).toBe(result.scoresByKey.close);
    expect(scores.far).toBeLessThan(50);
  });

  it("records the analysis without reusing when memory reuse is off", async () => {
    const { organization, project, job } = await setUp();

    const result = await prepareFileLocaleMemory({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { exact: "Save your changes" },
      reuseMemory: false,
    });

    expect(result).toEqual({ prefilled: {}, scoresByKey: {} });
    const rows = await db
      .select({ matchScore: schema.reportingAnalyses.matchScore })
      .from(schema.reportingAnalyses)
      .where(eq(schema.reportingAnalyses.jobId, job.id));
    expect(rows).toEqual([{ matchScore: 100 }]);
  });
});
