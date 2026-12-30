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

import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
} from "./public-api";

/** The run ID of a job on the queued pipeline. A job in the sandbox has another. */
export const PIPELINE_RUN = /^ftp_/;
/** A job that has a failed message waits 30 seconds for it: see docker/floci-e2e/setup-aws.py. */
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
  /** The files of failed languages in which only a few strings are missing. */
  incompleteFiles?: Array<{
    fileId: string;
    locale: string;
    filename: string;
    failedCount: number;
    totalCount: number;
  }>;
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

/**
 * Attaches a translation memory with these approved entries, translation by source text. They are
 * in the first target language.
 */
export async function addProjectMemory(
  file: Pick<JobSourceFile, "organizationId" | "projectId" | "sourceLocale" | "targetLocales">,
  entries: Record<string, string>,
) {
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

/** A new workspace's admin, signed in to the browser, and an API key with every scope. */
export type JobWorkspace = { identity: EmulatorIdentity; secret: string };
export type ProjectSourceFile = JobWorkspace &
  JobSourceFile & { project: NativeProjectFixture; sourcePath: string };

export async function signInToNewWorkspace(): Promise<JobWorkspace> {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  return { identity, secret };
}

/** Adds a project that holds one source file, once the file's strings are imported. */
export async function addSourceFile(
  workspace: JobWorkspace,
  input: {
    strings: Record<string, string>;
    /** The file as uploaded. The strings as JSON by default. */
    content?: string | Uint8Array<ArrayBuffer>;
    filename?: string;
    fileFormat?: string;
    sourceLocale?: string;
    targetLocales?: string[];
  },
): Promise<ProjectSourceFile> {
  const {
    content = JSON.stringify(input.strings),
    filename = "messages.json",
    fileFormat = "json",
    sourceLocale = "en-US",
    targetLocales = ["fr-FR"],
  } = input;
  const project = await provisionNativeProjectFixture(workspace.identity, "File jobs E2E", {
    sourceLocale,
    targetLocales,
  });
  const { organizationId, projectId } = project;
  const sourcePath = `locales/${randomUUID().slice(0, 8)}/${filename}`;
  const file = await uploadSourceFile(workspace.secret, projectId, sourcePath, content, filename);
  await waitForStrings(projectId, input.strings);
  return {
    ...workspace,
    project,
    organizationId,
    projectId,
    sourcePath,
    fileId: file.id,
    fileFormat,
    sourceLocale,
    targetLocales,
  };
}

/** Uploads a newer version of a JSON source file, and returns the file as the next job needs it. */
export async function updateSourceFile(
  file: ProjectSourceFile,
  strings: Record<string, string>,
): Promise<ProjectSourceFile> {
  const { id } = await uploadSourceFile(
    file.secret,
    file.projectId,
    file.sourcePath,
    JSON.stringify(strings),
  );
  await waitForStrings(file.projectId, strings);
  return { ...file, fileId: id };
}

/** Waits until a project has exactly these strings, source text by key. */
async function waitForStrings(projectId: string, strings: Record<string, string>) {
  // Read from the database, because public-api lists strings a page at a time.
  await vi.waitFor(async () => {
    const keys = await db
      .select({
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, projectId));
    expect(Object.fromEntries(keys.map(({ key, sourceText }) => [key, sourceText]))).toEqual(
      strings,
    );
  }, BACKGROUND_WORK);
}

/** The IDs of a project's strings, by key. */
export async function readKeyIds(projectId: string): Promise<Record<string, string>> {
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(keys.map(({ key, id }) => [key, id]));
}

/** Changes one of the file's strings through public-api. */
export async function changeString(
  file: ProjectSourceFile,
  key: string,
  change: { method: "PUT" | "PATCH" | "DELETE"; path?: string; body?: object },
) {
  const keyId = (await readKeyIds(file.projectId))[key]!;
  const response = await publicApiRequest(
    file.secret,
    `/v1/projects/${file.projectId}/strings/${keyId}${change.path ?? ""}`,
    {
      method: change.method,
      ...(change.body
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change.body),
          }
        : {}),
    },
  );
  expect(response.ok, `${change.method} ${key}: ${await response.text()}`).toBe(true);
}

/** Saves a person's translation of a string, in the first target language by default. */
export async function translateByHand(
  file: ProjectSourceFile,
  key: string,
  text: string,
  {
    locale = file.targetLocales[0]!,
    status = "needs_review",
  }: { locale?: string; status?: string } = {},
) {
  await changeString(file, key, {
    method: "PUT",
    path: `/translations/${locale}`,
    body: { text, status },
  });
}

/** A job's run on the queued pipeline. */
export async function readRun(jobId: string) {
  const [run] = await db
    .select()
    .from(schema.fileTranslationRuns)
    .where(eq(schema.fileTranslationRuns.jobId, jobId));
  return run;
}

export async function waitForRun(
  jobId: string,
  status: (typeof schema.fileTranslationRuns.$inferSelect)["status"],
) {
  return vi.waitFor(async () => {
    const run = await readRun(jobId);
    expect(run?.status).toBe(status);
    return run!;
  }, FILE_JOB_WORK);
}

/** Attaches a glossary with one term, in the file's source and first target language. */
export async function addGlossaryTerm(file: JobSourceFile, source: string, target: string) {
  const [glossary] = await db
    .insert(schema.glossaries)
    .values({
      organizationId: file.organizationId,
      name: `Job glossary ${randomUUID().slice(0, 8)}`,
      sourceLocale: file.sourceLocale,
    })
    .returning();
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({ glossaryId: glossary!.id, primaryTerm: source })
    .returning();
  await db.insert(schema.glossaryTerms).values(
    [
      { locale: file.sourceLocale, term: source },
      { locale: file.targetLocales[0]!, term: target },
    ].map((term) => ({
      ...term,
      glossaryId: glossary!.id,
      conceptId: concept!.id,
      sourceTerm: source,
      targetTerm: target,
    })),
  );
  await db.insert(schema.projectGlossaries).values({
    organizationId: file.organizationId,
    projectId: file.projectId,
    glossaryId: glossary!.id,
  });
}
