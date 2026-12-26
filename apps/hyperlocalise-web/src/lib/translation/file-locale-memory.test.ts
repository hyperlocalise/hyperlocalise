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
import { RetryableError } from "workflow";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { captureCompletions } from "@/lib/reporting/capture";
import * as memoryMatches from "@/lib/reporting/memory-matches";
import * as fileMemory from "@/lib/translation/file-memory";
import {
  matchFileLocaleMemoryChunk,
  planFileLocaleMemory,
  prepareFileLocaleMemory,
} from "@/lib/translation/file-locale-memory";
import { fileLocaleMemoryChunks } from "@/lib/translation/file-locale-memory-chunks";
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

  it("records only the strings the job has to translate", async () => {
    const { organization, project, job } = await setUp();
    const prepare = (savedKeys: string[]) =>
      prepareFileLocaleMemory({
        organizationId: organization.id,
        projectId: project.id,
        jobId: job.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries: {
          exact: "Save your changes",
          far: "Something completely different here",
          done: "Something the job already did",
          blank: "  ",
        },
        reuseMemory: true,
        memoryThreshold: 90,
        savedKeys,
      });
    const current = async () => {
      const rows = await db
        .select({ segmentId: schema.reportingAnalyses.segmentId })
        .from(schema.reportingAnalyses)
        .where(
          and(
            eq(schema.reportingAnalyses.jobId, job.id),
            eq(schema.reportingAnalyses.isCurrent, true),
          ),
        );
      return rows.map((row) => row.segmentId).sort();
    };

    const first = await prepare([]);
    expect(first.prefilled).toHaveProperty("exact");
    expect(await current()).toEqual(["done", "exact", "far"]);
    await captureCompletions({
      organizationId: organization.id,
      jobId: job.id,
      targetLocale: "fr-FR",
      sourceEntries: { done: "Something the job already did" },
      provenance: "automated",
    });

    // On a retry, someone has saved `far`: it is no longer the job's. `done` stays the job's.
    const second = await prepare(["far", "done"]);
    // The memory's text for a string the project has is still returned.
    expect(second.prefilled).toEqual(first.prefilled);
    expect(await current()).toEqual(["done", "exact"]);
    const marked = await db
      .select({ segmentId: schema.reportingSummaryStrings.segmentId })
      .from(schema.reportingSummaryStrings)
      .where(eq(schema.reportingSummaryStrings.projectId, project.id));
    expect(marked.map((row) => row.segmentId)).toContain("far");
  });

  it("records nothing when the project has every string", async () => {
    const { organization, project, job } = await setUp();
    await prepareFileLocaleMemory({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { exact: "Save your changes" },
      reuseMemory: true,
      savedKeys: ["exact"],
    });
    expect(
      await db
        .select()
        .from(schema.reportingAnalyses)
        .where(eq(schema.reportingAnalyses.jobId, job.id)),
    ).toEqual([]);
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

  async function prepareWhileMatchingFails(
    code: memoryMatches.MemoryMatchUnavailableCode,
    retryMatchFailures: boolean,
  ) {
    const { organization, project, job } = await setUp();
    const matching = vi
      .spyOn(memoryMatches, "findBestMemoryMatches")
      .mockImplementation(async () => {
        throw new memoryMatches.MemoryMatchUnavailableError(code);
      });
    const result = prepareFileLocaleMemory({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: {
        exact: "Save your changes",
        close: "Download the translated files once every language is approved!",
      },
      reuseMemory: true,
      memoryThreshold: 90,
      retryMatchFailures,
    });
    return { result, matching, job };
  }

  it("fails so the step retries when matching may succeed later", async () => {
    const { result } = await prepareWhileMatchingFails("lambda_throttled", true);

    await expect(result).rejects.toBeInstanceOf(RetryableError);
  });

  it.each([
    ["lambda_throttled", false],
    ["lambda_timed_out", true],
    ["lambda_out_of_memory", true],
  ] as const)(
    "goes on with exact matches only when %s cannot be retried (attempts left: %s)",
    async (code, retryMatchFailures) => {
      const { result, matching, job } = await prepareWhileMatchingFails(code, retryMatchFailures);

      expect((await result).prefilled).toEqual({ exact: "Enregistrez vos modifications" });
      // The analysis and reuse do not match again: that would fail the same way.
      expect(matching).toHaveBeenCalledTimes(1);
      const rows = await db
        .select({ matchScore: schema.reportingAnalyses.matchScore })
        .from(schema.reportingAnalyses)
        .where(eq(schema.reportingAnalyses.jobId, job.id));
      expect(rows.map((row) => row.matchScore)).toEqual([null, null]);
    },
  );

  it("fills exact matches only when reuse's own matching fails", async () => {
    const { organization, project, job } = await setUp();
    const original = fileMemory.reuseFileTranslationMemoryEntries;
    const reuse = vi
      .spyOn(fileMemory, "reuseFileTranslationMemoryEntries")
      .mockImplementationOnce(async () => {
        throw new memoryMatches.MemoryMatchUnavailableError("lambda_out_of_memory");
      })
      .mockImplementation(original);

    const result = await prepareFileLocaleMemory({
      organizationId: organization.id,
      projectId: project.id,
      jobId: job.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { exact: "Save your changes" },
      reuseMemory: true,
      memoryThreshold: 90,
      retryMatchFailures: true,
    });

    expect(result.prefilled).toEqual({ exact: "Enregistrez vos modifications" });
    expect(reuse).toHaveBeenCalledTimes(2);
    expect(reuse.mock.calls[1]![0].fuzzyMatches).toEqual(new Map());
  });

  describe("in parts", () => {
    const sourceEntries = {
      exact: "Save your changes",
      close: "Download the translated files once every language is approved!",
      far: "Something completely different here",
    };

    async function matchInParts(context: Awaited<ReturnType<typeof setUp>>, chunkCount = 2) {
      const chunks = fileLocaleMemoryChunks(sourceEntries, chunkCount);
      for (const [chunk, texts] of chunks.entries()) {
        await matchFileLocaleMemoryChunk({
          jobId: context.job.id,
          projectId: context.project.id,
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          chunk,
          chunkCount: chunks.length,
          texts,
          retryMatchFailures: true,
        });
      }
      return chunks.length;
    }

    function prepare(context: Awaited<ReturnType<typeof setUp>>, matchedChunks: number) {
      return prepareFileLocaleMemory({
        organizationId: context.organization.id,
        projectId: context.project.id,
        jobId: context.job.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceEntries,
        reuseMemory: true,
        memoryThreshold: 90,
        matchedChunks,
      });
    }

    async function checkpointRows(jobId: string) {
      return db
        .select()
        .from(schema.memoryMatchCheckpoints)
        .where(eq(schema.memoryMatchCheckpoints.jobId, jobId));
    }

    it("splits texts the same way every time", () => {
      const reordered = {
        again: sourceEntries.exact,
        far: sourceEntries.far,
        close: sourceEntries.close,
        exact: sourceEntries.exact,
      };
      expect(fileLocaleMemoryChunks(reordered, 2)).toEqual(
        fileLocaleMemoryChunks(sourceEntries, 2),
      );
      expect(fileLocaleMemoryChunks(sourceEntries, 2).flat().sort()).toEqual(
        Object.values(sourceEntries).sort(),
      );
      expect(fileLocaleMemoryChunks(sourceEntries, 10)).toHaveLength(3);
    });

    it("plans slices that end at every slice's last entry, in id order", async () => {
      const { project } = await setUp();
      const memoryIds = (
        await db
          .select({ memoryId: schema.projectMemories.memoryId })
          .from(schema.projectMemories)
          .where(eq(schema.projectMemories.projectId, project.id))
      ).map((row) => row.memoryId);
      const ids = (
        await db
          .select({ id: schema.memoryEntries.id })
          .from(schema.memoryEntries)
          .where(eq(schema.memoryEntries.memoryId, memoryIds[0]!))
      )
        .map((row) => row.id)
        .sort();
      const scope = { memoryIds, sourceLocale: "en-US", targetLocale: "fr-FR" };

      await expect(memoryMatches.memorySliceBoundaries(scope, 1)).resolves.toEqual([ids[0]]);
      await expect(memoryMatches.memorySliceBoundaries(scope, 2)).resolves.toEqual([]);
      await expect(
        memoryMatches.memorySliceBoundaries({ ...scope, targetLocale: "de-DE" }, 1),
      ).resolves.toEqual([]);
    });

    it("plans one part when no Lambda matches", async () => {
      const { project } = await setUp();
      await expect(
        planFileLocaleMemory({
          projectId: project.id,
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
          textCount: 1_000_000,
        }),
      ).resolves.toEqual({ chunks: 1 });
    });

    it("matches each part once and prepares from the kept matches", async () => {
      const context = await setUp();
      const matching = vi.spyOn(memoryMatches, "findBestMemoryMatches");
      const chunkCount = await matchInParts(context);
      // A retried step finds its part kept and does not match again.
      await matchInParts(context);
      expect(matching).toHaveBeenCalledTimes(chunkCount);
      expect(await checkpointRows(context.job.id)).toHaveLength(chunkCount);

      const result = await prepare(context, chunkCount);

      expect(matching).toHaveBeenCalledTimes(chunkCount);
      expect(result.prefilled).toEqual({
        exact: "Enregistrez vos modifications",
        close: "Téléchargez les fichiers traduits une fois chaque langue approuvée",
      });
      const rows = await db
        .select({
          segmentId: schema.reportingAnalyses.segmentId,
          matchScore: schema.reportingAnalyses.matchScore,
        })
        .from(schema.reportingAnalyses)
        .where(eq(schema.reportingAnalyses.jobId, context.job.id));
      const scores = Object.fromEntries(rows.map((row) => [row.segmentId, row.matchScore]));
      expect(scores.exact).toBe(100);
      expect(scores.close).toBe(result.scoresByKey.close);
      // Kept below the lowest band too, as one matching pass records it.
      expect(scores.far).toBeGreaterThan(0);
      expect(scores.far).toBeLessThan(50);
      expect(await checkpointRows(context.job.id)).toEqual([]);
      // The same scores one matching pass gives.
      matching.mockRestore();
      const memoryIds = (
        await db
          .select({ memoryId: schema.projectMemories.memoryId })
          .from(schema.projectMemories)
          .where(eq(schema.projectMemories.projectId, context.project.id))
      ).map((row) => row.memoryId);
      const whole = await memoryMatches.findBestMemoryMatches(
        { memoryIds, sourceLocale: "en-US", targetLocale: "fr-FR" },
        Object.values(sourceEntries),
      );
      for (const [key, text] of Object.entries(sourceEntries)) {
        expect(scores[key]).toBe(whole.get(text)!.score);
      }
    });

    it("matches again when a part is missing", async () => {
      const context = await setUp();
      const chunkCount = await matchInParts(context);
      await db
        .delete(schema.memoryMatchCheckpoints)
        .where(eq(schema.memoryMatchCheckpoints.chunk, 0));
      const matching = vi.spyOn(memoryMatches, "findBestMemoryMatches");

      const result = await prepare(context, chunkCount);

      expect(matching).toHaveBeenCalledTimes(1);
      expect(result.prefilled.close).toBeDefined();
    });

    it("retries a part that may match later, then keeps it as unavailable", async () => {
      const context = await setUp();
      vi.spyOn(memoryMatches, "findBestMemoryMatches").mockImplementation(async () => {
        throw new memoryMatches.MemoryMatchUnavailableError("lambda_throttled");
      });
      const part = {
        jobId: context.job.id,
        projectId: context.project.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        chunk: 0,
        chunkCount: 1,
        texts: Object.values(sourceEntries),
      };

      await expect(
        matchFileLocaleMemoryChunk({ ...part, retryMatchFailures: true }),
      ).rejects.toBeInstanceOf(RetryableError);
      expect(await checkpointRows(context.job.id)).toEqual([]);

      await matchFileLocaleMemoryChunk({ ...part, retryMatchFailures: false });
      expect((await checkpointRows(context.job.id)).map((row) => row.status)).toEqual([
        "unavailable",
      ]);

      const result = await prepare(context, 1);
      expect(result.prefilled).toEqual({ exact: "Enregistrez vos modifications" });
      const rows = await db
        .select({ matchScore: schema.reportingAnalyses.matchScore })
        .from(schema.reportingAnalyses)
        .where(eq(schema.reportingAnalyses.jobId, context.job.id));
      expect(rows.map((row) => row.matchScore)).toEqual([null, null, null]);
    });
  });
});
