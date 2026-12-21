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
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";

type CreatedJob = { id: string; type: string; status: string };
type ApiJob = CreatedJob & {
  kind: string;
  projectId: string;
  completedAt: string | null;
  lastError: string | null;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

/** POSTs a job and returns the status and JSON body, whatever the answer. */
async function postJob(secret: string, body: unknown) {
  const response = await publicApiRequest(secret, "/v1/jobs", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function createJob(secret: string, body: unknown) {
  const { job } = await publicApiJson<{ job: CreatedJob }>(secret, "/v1/jobs", 201, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return job;
}

async function readJob(secret: string, jobId: string) {
  const { job } = await publicApiJson<{ job: ApiJob }>(secret, `/v1/jobs/${jobId}`);
  return job;
}

async function projectJobCount(projectId: string) {
  const [row] = await db
    .select({ total: count() })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
  return row!.total;
}

/** Signs in as a new admin with a native project whose one file holds these strings. */
async function provisionProjectWithStrings(source: Record<string, string>) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Public jobs E2E");
  // Every scope: uploading and reading back the file needs more than the jobs scopes.
  const writer = await createApiKey(page, identity);
  // Reads only. A job's strings need strings:read, which files:read grants.
  const reader = await createApiKey(page, identity, ["jobs:read", "files:read"]);
  const sourcePath = `locales/jobs-${randomUUID().slice(0, 8)}.json`;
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

function keyJob(projectId: string, keys: string[], targetLocales = ["fr-FR"]) {
  return {
    type: "keys",
    projectId,
    title: `Review ${randomUUID().slice(0, 8)}`,
    keysInput: { sourceLocale: "en-US", targetLocales, keys },
  };
}

describe("public jobs API", () => {
  useE2eBrowser();

  it("creates a key job and an AI job, and follows each to the end", async () => {
    const { project, strings, writer, reader } = await provisionProjectWithStrings({
      "checkout.title": "Checkout",
      "checkout.cta": "Pay now",
      "home.title": "Home",
    });
    const picked = strings.filter((item) => item.key.startsWith("checkout."));

    // A key job is a task for people: it does not run on the model, and waits for a reviewer.
    const keys = await createJob(
      writer,
      keyJob(project.projectId, ["checkout.title", "checkout.cta"]),
    );
    expect(keys).toMatchObject({ type: "keys", status: "waiting_for_review" });
    const [row] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, keys.id));
    expect(row).toMatchObject({
      projectId: project.projectId,
      kind: "proofread",
      status: "waiting_for_review",
    });
    expect(row!.apiKeyId).toBeTruthy();
    const linked = await db
      .select({ id: schema.translationJobKeys.translationKeyId })
      .from(schema.translationJobKeys)
      .where(eq(schema.translationJobKeys.jobId, keys.id));
    expect(linked.map((item) => item.id).sort()).toEqual(picked.map((item) => item.id).sort());

    // A key that only reads reads it, its strings, and finds it in the project's list.
    expect(await readJob(reader, keys.id)).toMatchObject({
      id: keys.id,
      projectId: project.projectId,
      type: "keys",
      kind: "proofread",
      status: "waiting_for_review",
      completedAt: null,
    });
    const { strings: jobStrings } = await publicApiJson<{ strings: Array<{ key: string }> }>(
      reader,
      `/v1/jobs/${keys.id}/strings`,
    );
    expect(jobStrings.map((item) => item.key).sort()).toEqual(["checkout.cta", "checkout.title"]);

    // The AI job runs on the model mock: queued, then succeeded, with the translation saved.
    const ai = await createJob(writer, {
      type: "string",
      projectId: project.projectId,
      stringInput: { sourceText: "Save changes", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    });
    expect(ai).toMatchObject({ type: "string", status: "queued" });
    const finished = await vi.waitFor(async () => {
      const job = await readJob(reader, ai.id);
      expect(job.status).toBe("succeeded");
      return job;
    }, BACKGROUND_WORK);
    expect(finished).toMatchObject({ kind: "translation", lastError: null });
    const [saved] = await db
      .select({ result: schema.jobs.outcomePayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, ai.id));
    expect(saved!.result).toMatchObject({
      translations: [{ locale: "fr-FR", text: "[fr-FR] Save changes" }],
    });

    const { jobs } = await publicApiJson<{ jobs: Array<{ id: string; status: string }> }>(
      reader,
      `/v1/jobs?projectId=${encodeURIComponent(project.projectId)}`,
    );
    expect(Object.fromEntries(jobs.map((job) => [job.id, job.status]))).toEqual({
      [keys.id]: "waiting_for_review",
      [ai.id]: "succeeded",
    });

    // The reviewer marks the key job done: it ends as succeeded.
    const { job: completed } = await publicApiJson<{ job: ApiJob }>(
      writer,
      `/v1/jobs/${keys.id}/complete`,
      200,
      { method: "POST" },
    );
    expect(completed.status).toBe("succeeded");
    expect((await readJob(reader, keys.id)).completedAt).toBeTruthy();
    const [done] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, keys.id));
    expect(done).toMatchObject({ status: "succeeded" });
    expect(done!.completedAt).toBeInstanceOf(Date);
  }, 300_000);

  it("gives file tasks to their owner, who sees them in My jobs", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "Public file tasks E2E");
    const { secret } = await createApiKey(page, admin);
    const sourcePath = `locales/tasks-${randomUUID().slice(0, 8)}.json`;
    const file = await uploadSourceFile(
      secret,
      project.projectId,
      sourcePath,
      `${JSON.stringify({ welcome: "Welcome", signOut: "Sign out" })}\n`,
    );
    await waitForStrings(secret, project.projectId, sourcePath, 2);

    const reviewer = await provisionWorkspaceMember(admin, "reviewer", {
      firstName: "Task",
      lastName: "Owner",
    });
    // The first sign-in creates the member's local rows, which `ownerEmail` looks up.
    await page.context().clearCookies();
    await loginAsIdentity(page, reviewer);

    const suffix = randomUUID().slice(0, 8);
    const fileTask = (step: string, title: string, after?: string) => ({
      type: "file",
      projectId: project.projectId,
      title,
      ownerEmail: reviewer.email,
      fileInput: {
        sourceFileId: file.id,
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        step,
        ...(after ? { after } : {}),
      },
    });
    const postEdit = await createJob(secret, fileTask("post_edit", `Post-edit ${suffix}`));
    const proofread = await createJob(
      secret,
      fileTask("proofread", `Proofread ${suffix}`, postEdit.id),
    );
    expect(postEdit).toMatchObject({ type: "file", status: "waiting_for_review" });
    // It comes after an unfinished task, so it waits.
    expect(proofread).toMatchObject({ type: "file", status: "queued" });

    const [reviewerUser] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.workosUserId, reviewer.workosUserId));
    for (const [task, status] of [
      [postEdit, "waiting_for_review"],
      [proofread, "queued"],
    ] as const) {
      const [row] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, task.id));
      expect(row).toMatchObject({ kind: "proofread", status, ownerUserId: reviewerUser!.id });
    }
    const [waiting] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, proofread.id));
    expect(waiting!.afterJobId).toBe(postEdit.id);

    await openPage(page, organizationPath(reviewer.organizationSlug, "/my-jobs"), "page-my-jobs");
    await page
      .getByText(`Post-edit ${suffix}`)
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });

    // Marking the first step done opens the next, once the job change pump runs.
    await publicApiJson(secret, `/v1/jobs/${postEdit.id}/complete`, 200, { method: "POST" });
    await vi.waitFor(async () => {
      await runCron("job-change-events");
      expect((await readJob(secret, proofread.id)).status).toBe("waiting_for_review");
    }, BACKGROUND_WORK);
  }, 300_000);

  it("refuses a key without jobs:write, and hides a job from another workspace", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const other = await provisionWorkspaceIdentity();
    await loginAsIdentity(page, other);
    const otherKey = await createApiKey(page, other, ["jobs:read", "jobs:write", "files:read"]);

    const { project, writer, reader } = await provisionProjectWithStrings({ "home.title": "Home" });
    const body = keyJob(project.projectId, ["home.title"]);

    const refused = await postJob(reader, body);
    expect(refused).toMatchObject({ status: 403, body: { error: "forbidden" } });
    expect(await projectJobCount(project.projectId)).toBe(0);

    const job = await createJob(writer, body);
    for (const [method, path] of [
      ["GET", `/v1/jobs/${job.id}`],
      ["GET", `/v1/jobs/${job.id}/status`],
      ["GET", `/v1/jobs/${job.id}/strings`],
      ["POST", `/v1/jobs/${job.id}/complete`],
    ] as const) {
      const response = await publicApiRequest(otherKey.secret, path, { method });
      expect(response.status, `${method} ${path}`).toBe(404);
    }
    const { jobs } = await publicApiJson<{ jobs: Array<{ id: string }> }>(
      otherKey.secret,
      "/v1/jobs",
    );
    expect(jobs.map((item) => item.id)).not.toContain(job.id);
    expect(await postJob(otherKey.secret, body)).toMatchObject({
      status: 404,
      body: { error: "project_not_found" },
    });

    // The other workspace's attempts left the job as it was, and made no other.
    const [row] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, job.id));
    expect(row).toMatchObject({ status: "waiting_for_review" });
    expect(await projectJobCount(project.projectId)).toBe(1);
  }, 300_000);

  it("refuses unknown keys and languages with a clear error, and creates nothing", async () => {
    const { project, writer } = await provisionProjectWithStrings({
      "checkout.title": "Checkout",
      "checkout.cta": "Pay now",
    });

    expect(
      await postJob(writer, keyJob(project.projectId, ["checkout.title", "checkout.titel"])),
    ).toEqual({
      status: 400,
      body: {
        error: "unknown_keys",
        message: "Some keys are not visible strings in the project's files on this branch",
        details: { keys: ["checkout.titel"] },
      },
    });
    expect(await postJob(writer, keyJob(project.projectId, ["nope"]))).toMatchObject({
      status: 400,
      body: { error: "unknown_keys", details: { keys: ["nope"] } },
    });
    expect(
      await postJob(writer, keyJob(project.projectId, ["checkout.title"], ["de-DE"])),
    ).toMatchObject({ status: 400, body: { error: "job_target_locale_not_in_project" } });
    expect(
      await postJob(writer, keyJob(project.projectId, ["checkout.title"], ["xx-NOT-A-LOCALE"])),
    ).toMatchObject({ status: 400 });

    expect(await projectJobCount(project.projectId)).toBe(0);
  }, 300_000);
});
