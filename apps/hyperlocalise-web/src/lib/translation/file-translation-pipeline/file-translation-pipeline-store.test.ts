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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  applyPipelineOutcomes,
  claimPipelineWindow,
  createPipelineRun,
  loadPipelineAnswerBatch,
  loadPipelinePersistBatch,
  loadPipelineRenderEntries,
  pipelineLocaleSummaries,
  pipelineRoundStatus,
  planPipelineRound,
  writePipelineLocaleSegments,
} from "./file-translation-pipeline-store";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

async function seedJob() {
  const [organization] = await db
    .insert(schema.organizations)
    .values({ workosOrganizationId: `wos_${randomUUID()}`, name: "Pipeline store test" })
    .returning({ id: schema.organizations.id });
  const jobId = `job_pipeline_${randomUUID()}`;
  await db.insert(schema.jobs).values({
    id: jobId,
    organizationId: organization!.id,
    kind: "translation",
    inputPayload: {},
    status: "running",
    workflowRunId: "wrun_test",
  });
  cleanups.push(async () => {
    await db.delete(schema.jobs).where(eq(schema.jobs.id, jobId));
    await db.delete(schema.organizations).where(eq(schema.organizations.id, organization!.id));
  });
  return { jobId, organizationId: organization!.id };
}

describe("file translation pipeline store", () => {
  it("runs a job's strings from preparation to the rendered file", async () => {
    const { jobId, organizationId } = await seedJob();
    const entries = Object.fromEntries(
      Array.from({ length: 45 }, (_, index) => [
        `key.${String(index).padStart(2, "0")}`,
        `Text ${index}`,
      ]),
    );
    entries.blank = "  ";
    const started = await createPipelineRun({
      jobId,
      organizationId,
      workflowRunId: "wrun_test",
      model: "openai/test",
      sourceLocale: "en-US",
      sourceExtension: ".json",
      targetLocales: ["fr-FR", "de-DE"],
      entries,
    });
    expect(started.stringCount).toBe(45);

    for (const locale of ["fr-FR", "de-DE"]) {
      await writePipelineLocaleSegments({
        jobId,
        locale,
        reusedCount: 1,
        rows: Object.keys(entries)
          .filter((key) => key !== "blank")
          .map((key, index) =>
            index === 0
              ? {
                  key,
                  status: "prefilled" as const,
                  origin: "memory" as const,
                  text: `${locale} 0`,
                }
              : { key, status: "pending" as const },
          ),
      });
    }

    const planned = await planPipelineRound({
      jobId,
      round: 1,
      window: 3,
      buildPrompt: (locale, texts) => `${locale}:${texts.length}`,
    });
    // 44 pending strings per language: chunks of 40 and 4, for two languages.
    expect(planned).toEqual({ chunkCount: 4, pendingCount: 88 });
    const planChunks = await db
      .select({
        locale: schema.fileTranslationChunks.locale,
        ordinal: schema.fileTranslationChunks.ordinal,
      })
      .from(schema.fileTranslationChunks)
      .where(eq(schema.fileTranslationChunks.jobId, jobId))
      .orderBy(schema.fileTranslationChunks.ordinal);
    // Languages take turns in the queue.
    expect(planChunks.map((chunk) => chunk.locale)).toEqual(["de-DE", "fr-FR", "de-DE", "fr-FR"]);

    const claimed = await claimPipelineWindow({ jobId, resendAfterMs: 60_000 });
    expect(claimed.chunkIds).toHaveLength(3);
    expect((await claimPipelineWindow({ jobId, resendAfterMs: 60_000 })).chunkIds).toHaveLength(0);

    const status = await pipelineRoundStatus(jobId);
    expect(status).toMatchObject({ chunksTotal: 4, chunksSettled: 0, jobStatus: "running" });

    // The Lambda's answers, as it writes them.
    await db
      .update(schema.fileTranslationSegments)
      .set({ status: "translated", origin: "model", text: "Réponse" })
      .where(
        and(
          eq(schema.fileTranslationSegments.jobId, jobId),
          eq(schema.fileTranslationSegments.status, "pending"),
        ),
      );
    const answers = await loadPipelineAnswerBatch({ jobId, after: null });
    expect(answers).toHaveLength(88);
    await applyPipelineOutcomes({
      jobId,
      outcomes: answers.map((answer, index) => ({
        locale: answer.locale,
        key: answer.key,
        status: index === 0 ? "failed" : index === 1 ? "held" : "accepted",
        glossaryRetried: false,
        ...(index === 1 ? { text: answer.sourceText } : {}),
      })),
    });

    const persist = await loadPipelinePersistBatch({ jobId, locale: "fr-FR", afterOrdinal: -1 });
    expect(persist).toHaveLength(45);
    expect(persist[0]).toMatchObject({ status: "prefilled", origin: "memory", text: "fr-FR 0" });

    const rendered = await loadPipelineRenderEntries({ jobId, locale: "de-DE" });
    expect(Object.keys(rendered)).toHaveLength(45);
    // de-DE's first answer failed and its second was held: both keep the source text.
    expect(rendered["key.01"]).toBe("Text 1");
    expect(rendered["key.02"]).toBe("Text 2");
    expect(rendered["key.03"]).toBe("Réponse");

    const summaries = await pipelineLocaleSummaries(jobId);
    expect(summaries.find((summary) => summary.locale === "de-DE")).toMatchObject({
      total: 45,
      failed: 1,
      held: 1,
      reused: 1,
      translated: 42,
    });
    expect(summaries.find((summary) => summary.locale === "fr-FR")?.failed).toBe(0);
  });

  it("starts over when a job's pipeline starts again", async () => {
    const { jobId, organizationId } = await seedJob();
    const start = (entries: Record<string, string>) =>
      createPipelineRun({
        jobId,
        organizationId,
        workflowRunId: "wrun_test",
        model: "openai/test",
        sourceLocale: "en-US",
        sourceExtension: ".json",
        targetLocales: ["fr-FR"],
        entries,
      });
    await start({ a: "A", b: "B" });
    await writePipelineLocaleSegments({
      jobId,
      locale: "fr-FR",
      reusedCount: 0,
      rows: [{ key: "a", status: "pending" }],
    });
    expect((await start({ c: "C" })).stringCount).toBe(1);
    expect(await pipelineLocaleSummaries(jobId)).toEqual([]);
  });
});
