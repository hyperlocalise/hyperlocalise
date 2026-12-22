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

import { eq } from "drizzle-orm";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

import { BACKGROUND_WORK, publicApiJson, publicApiRequest } from "./public-api";

/** The run ID of a job on the queued pipeline. A job in the sandbox has another. */
export const PIPELINE_RUN = /^ftp_/;
/** A job that has a failed message waits 30 seconds for it: see docker/floci-e2e/setup-aws.sh. */
export const FILE_JOB_WORK = { ...BACKGROUND_WORK, timeout: 180_000 };

/** A source file that a job can translate, with an API key of its workspace. */
export type JobSourceFile = {
  secret: string;
  organizationId: string;
  projectId: string;
  fileId: string;
  fileFormat: string;
  sourceLocale: string;
  targetLocales: string[];
};

/** What a finished job says about its languages and files. */
export type JobOutcome = {
  code?: string;
  outputFiles?: Array<{ fileId: string; locale: string; filename: string }>;
  failedLocales?: string[];
  followUpJobId?: string;
};

/** Has AI translate a file into its target languages, and returns the job's ID. */
export async function startFileJob(file: JobSourceFile) {
  const { job } = await publicApiJson<{ job: { id: string } }>(file.secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "file",
      projectId: file.projectId,
      fileInput: {
        sourceFileId: file.fileId,
        fileFormat: file.fileFormat,
        sourceLocale: file.sourceLocale,
        targetLocales: file.targetLocales,
      },
    }),
  });
  return job.id;
}

/** A job's status, run ID, last error and outcome. */
export async function readFileJob(jobId: string) {
  const [job] = await db
    .select({
      status: schema.jobs.status,
      runId: schema.jobs.workflowRunId,
      lastError: schema.jobs.lastError,
      outcome: schema.jobs.outcomePayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  return { ...job!, outcome: (job!.outcome ?? {}) as JobOutcome };
}

/** How a job ended. A job with many languages can need more time than `FILE_JOB_WORK`. */
export async function waitForFileJob(jobId: string, work = FILE_JOB_WORK) {
  return vi.waitFor(async () => {
    const job = await readFileJob(jobId);
    expect(["queued", "running"]).not.toContain(job.status);
    return job;
  }, work);
}

/** Downloads the file a job made for one language. */
export async function downloadJobOutput(secret: string, outcome: JobOutcome, locale: string) {
  const output = outcome.outputFiles?.find((file) => file.locale === locale);
  expect(output, `an output file for ${locale}`).toBeDefined();
  const response = await publicApiRequest(secret, `/v1/files/${output!.fileId}/download`);
  expect(response.status).toBe(200);
  const content = Buffer.from(await response.arrayBuffer());
  return { filename: output!.filename, content, text: new TextDecoder().decode(content) };
}

/** Attaches a translation memory with these approved entries, translation by source text. */
export async function addProjectMemory(file: JobSourceFile, entries: Record<string, string>) {
  const [memory] = await db
    .insert(schema.memories)
    .values({
      organizationId: file.organizationId,
      name: `Job memory ${randomUUID().slice(0, 8)}`,
    })
    .returning();
  await db.insert(schema.projectMemories).values({
    organizationId: file.organizationId,
    projectId: file.projectId,
    memoryId: memory!.id,
  });
  await db.insert(schema.memoryEntries).values(
    Object.entries(entries).map(([sourceText, targetText]) => ({
      memoryId: memory!.id,
      sourceLocale: file.sourceLocale,
      targetLocale: file.targetLocales[0]!,
      sourceText,
      normalizedSourceText: normalizeTranslationMemorySourceText(sourceText),
      targetText,
    })),
  );
}
