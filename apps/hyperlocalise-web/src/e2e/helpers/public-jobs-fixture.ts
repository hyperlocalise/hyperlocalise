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

import { count, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "./issue-sheet-fixture";
import {
  createApiKey,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "./public-api";

type CreatedJob = { id: string; type: string; status: string };
export type ApiJob = CreatedJob & {
  kind: string;
  projectId: string;
  completedAt: string | null;
  lastError: string | null;
  title: string | null;
  description: string | null;
  dueAt: string | null;
  ownerEmail: string | null;
  targetLocales: string[] | null;
  outputFiles: Array<{ fileId: string; locale: string; filename: string }> | null;
  failedLocales: string[];
  followUpJobId: string | null;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

/** POSTs a job and returns the status and JSON body, whatever the answer. */
export async function postJob(secret: string, body: unknown) {
  const response = await publicApiRequest(secret, "/v1/jobs", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

export async function createJob(secret: string, body: unknown) {
  const { job } = await publicApiJson<{ job: CreatedJob }>(secret, "/v1/jobs", 201, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return job;
}

export async function readJob(secret: string, jobId: string) {
  const { job } = await publicApiJson<{ job: ApiJob }>(secret, `/v1/jobs/${jobId}`);
  return job;
}

export async function projectJobCount(projectId: string) {
  const [row] = await db
    .select({ total: count() })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
  return row!.total;
}

/** Signs in as a new admin with a native project whose one file holds these strings. */
export async function provisionProjectWithStrings(
  source: Record<string, string>,
  options: { targetLocales?: string[]; sourcePath?: string } = {},
) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Public jobs E2E", {
    targetLocales: options.targetLocales,
  });
  // Every scope: uploading and reading back the file needs more than the jobs scopes.
  const writer = await createApiKey(page, identity);
  // Reads only. A job's strings need strings:read, which files:read grants.
  const reader = await createApiKey(page, identity, ["jobs:read", "files:read"]);
  const sourcePath = options.sourcePath ?? `locales/jobs-${randomUUID().slice(0, 8)}.json`;
  const file = await uploadSourceFile(
    writer.secret,
    project.projectId,
    sourcePath,
    `${JSON.stringify(source, null, 2)}\n`,
  );
  const strings = await waitForStrings(
    writer.secret,
    project.projectId,
    sourcePath,
    Object.keys(source).length,
  );
  return { page, identity, project, file, strings, writer: writer.secret, reader: reader.secret };
}

export function keyJob(projectId: string, keys: string[], targetLocales = ["fr-FR"]) {
  return {
    type: "keys",
    projectId,
    title: `Review ${randomUUID().slice(0, 8)}`,
    keysInput: { sourceLocale: "en-US", targetLocales, keys },
  };
}
