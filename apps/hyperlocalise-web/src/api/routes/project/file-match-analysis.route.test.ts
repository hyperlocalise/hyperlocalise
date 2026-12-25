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
import { and, eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { analyseTaskStrings } from "@/lib/reporting/task-analysis";
import type { FileMatchAnalysis } from "@/packages/memories/analysing-matches/match-analysis";
import { MemoryMatchUnavailableError } from "@/lib/reporting/memory-matches";
import * as memoryMatches from "@/lib/reporting/memory-matches";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import { createProjectTestFixture } from "./project.fixture";

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));
vi.mock("@/lib/reporting/memory-matches", { spy: true });

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

afterEach(async () => {
  vi.restoreAllMocks();
  await fixture.cleanup();
});

const STRINGS = [
  { key: "save", sourceText: "Save your changes" },
  { key: "save_again", sourceText: "Save your changes" },
  { key: "close", sourceText: "Close" },
  { key: "delete", sourceText: "Delete this files" },
  { key: "new", sourceText: "Nothing in memory looks like this" },
  { key: "hidden", sourceText: "Hidden words are not counted", isHidden: true },
];

/** A file and a memory with an exact, an in-context and a fuzzy match for its strings. */
async function projectWithFile(entries = true) {
  const { identity, organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  await db
    .update(schema.projects)
    .set({ sourceLocale: "en-US", targetLocales: ["fr-FR", "de-DE"] })
    .where(eq(schema.projects.id, project.id));
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: "en.json" })
    .returning({ id: schema.repositorySourceFiles.id });
  await db.insert(schema.projectTranslationKeys).values(
    STRINGS.map((string, position) => ({
      ...scope,
      ...string,
      position,
      repositorySourceFileId: file!.id,
      normalizedSourceText: string.sourceText.toLowerCase(),
    })),
  );
  const [memory] = await db
    .insert(schema.memories)
    .values({ organizationId: organization.id, name: "Product TM" })
    .returning();
  await db
    .insert(schema.projectMemories)
    .values({ ...scope, memoryId: memory!.id, matchPenalty: 0 });
  if (entries) {
    await db.insert(schema.memoryEntries).values(
      [
        { sourceText: "Save your changes", targetText: "Enregistrer", metadata: {} },
        { sourceText: "Close", targetText: "Fermer", metadata: { segmentKey: "close" } },
        { sourceText: "Delete this file", targetText: "Supprimer", metadata: {} },
      ].map((entry) => ({
        ...entry,
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
        reviewStatus: "approved" as const,
      })),
    );
  }
  const headers = await fixture.authHeadersFor(identity);
  const analyse = (query: Record<string, string> = {}, asHeaders = headers) =>
    client.api.orgs[":organizationSlug"].projects[":projectId"]["match-analysis"].$get(
      {
        param: { organizationSlug: identity.organization.slug ?? "", projectId: project.id },
        query: { sourcePath: "en.json", targetLocale: "fr-FR", ...query },
      },
      { headers: asHeaders },
    );
  return { scope, file: file!, memory: memory!, analyse };
}

async function analysisOf(response: Response) {
  expect(response.status).toBe(200);
  return ((await response.json()) as { analysis: FileMatchAnalysis }).analysis;
}

const filled = (analysis: FileMatchAnalysis) =>
  Object.fromEntries(
    analysis.bands
      .filter((band) => band.segments > 0)
      .map((band) => [band.bucket, [band.segments, band.words]]),
  );

describe("file match analysis", () => {
  it("bands every visible string, and the bands add up to the file", async () => {
    const { memory, analyse } = await projectWithFile();
    const analysis = await analysisOf(await analyse());
    expect(filled(analysis)).toEqual({
      "100": [1, 3],
      repetition: [1, 3],
      "101": [1, 1],
      "85-94": [1, 3],
      new: [1, 6],
    });
    expect([analysis.segments, analysis.words]).toEqual([5, 16]);
    expect(analysis.bands.reduce((sum, band) => sum + band.segments, 0)).toBe(5);
    expect(analysis.bands.reduce((sum, band) => sum + band.words, 0)).toBe(16);
    expect(analysis.memories).toEqual([{ id: memory.id, name: "Product TM", matchPenalty: 0 }]);
  });

  it("puts everything under new when no memory matches", async () => {
    const { analyse } = await projectWithFile(false);
    const analysis = await analysisOf(await analyse({ targetLocale: "de-DE" }));
    expect(filled(analysis)).toEqual({ new: [4, 13], repetition: [1, 3] });
  });

  it("counts the same words and bands as Reports, which has no contexts for a task", async () => {
    const { scope, file, analyse } = await projectWithFile();
    const jobId = `job_${scope.projectId}`;
    await db.insert(schema.jobs).values({
      ...scope,
      id: jobId,
      kind: "proofread",
      status: "queued",
      inputPayload: {},
    });
    await analyseTaskStrings({
      ...scope,
      jobId,
      step: "review",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      repositorySourceFileId: file.id,
    });
    const reported = await db
      .select({
        bucket: schema.reportingAnalyses.bucket,
        words: schema.reportingAnalyses.words,
      })
      .from(schema.reportingAnalyses)
      .where(
        and(
          eq(schema.reportingAnalyses.organizationId, scope.organizationId),
          eq(schema.reportingAnalyses.jobId, jobId),
        ),
      );
    const wordsBy = (rows: { bucket: string; words: number | null }[]) => {
      const totals: Record<string, number> = {};
      for (const { bucket, words } of rows) {
        const key = bucket === "101" ? "100" : bucket;
        if (words) totals[key] = (totals[key] ?? 0) + words;
      }
      return totals;
    };
    const analysis = await analysisOf(await analyse());
    expect(wordsBy(analysis.bands)).toEqual(wordsBy(reported));
  });

  it("refuses another language, another file and people without the project", async () => {
    const { analyse } = await projectWithFile();
    expect((await analyse({ targetLocale: "ja-JP" })).status).toBe(400);
    expect((await analyse({ sourcePath: "other.json" })).status).toBe(404);
    const other = await fixture.createStoredProjectFixture();
    const response = await analyse({}, await fixture.authHeadersFor(other.identity));
    expect([403, 404]).toContain(response.status);
  });

  it("does not analyse a project synced from a provider", async () => {
    const { scope, analyse } = await projectWithFile();
    await db
      .update(schema.projects)
      .set({ source: "external_tms" })
      .where(eq(schema.projects.id, scope.projectId));
    const response = await analyse();
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "analysis_not_supported" });
  });

  it("says when the memory cannot be compared, instead of reporting no match", async () => {
    const { analyse } = await projectWithFile();
    vi.mocked(memoryMatches.findBestMemoryMatches).mockRejectedValue(
      new MemoryMatchUnavailableError("lambda_timed_out"),
    );
    expect((await analyse()).status).toBe(503);
  });
});
