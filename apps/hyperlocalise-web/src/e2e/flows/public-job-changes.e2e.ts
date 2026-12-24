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
 *
 * Changes jobs after they were made, with an API key: strings and languages come and go as a
 * release grows or shrinks, and one call moves the deadline of several jobs. A job must keep to its
 * own version branch, and must not take strings that another open task of the same step holds.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq, like } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import {
  seedLargeSourceFile,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { createBranch } from "../helpers/project-branches";
import {
  createApiKey,
  createOtherWorkspaceKey,
  expectRefused,
  jsonRequest,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
} from "../helpers/public-api";
import {
  type ApiJob,
  createJob,
  keyJob,
  postJob,
  projectJobCount,
  provisionProjectWithStrings,
  readJob,
} from "../helpers/public-jobs-fixture";

const TEST_TIMEOUT_MS = 300_000;
const JOB_STRING_LIMIT = 5_000;
const SOURCE = { greeting: "Hello", farewell: "Goodbye", thanks: "Thank you", pay: "Pay now" };
const TARGET_LOCALES = ["fr-FR", "de-DE", "it-IT"];

type LocaleProgress = {
  locale: string;
  totalStrings: number;
  translatedStrings: number;
  approvedStrings: number;
};
type Request = [path: string, init?: RequestInit];

const byKeys = (method: "POST" | "DELETE", keys: string[]) => jsonRequest(method, { keys });

/** The strings and languages the database has for a job. */
async function readJobScope(jobId: string) {
  const strings = await db
    .select({
      key: schema.projectTranslationKeys.key,
      branch: schema.projectTranslationKeys.branchName,
    })
    .from(schema.translationJobKeys)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
    )
    .where(eq(schema.translationJobKeys.jobId, jobId))
    .orderBy(asc(schema.projectTranslationKeys.key));
  const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
  return {
    keys: strings.map(({ key }) => key),
    branches: [...new Set(strings.map(({ branch }) => branch))],
    targetLocales: (job!.inputPayload as { targetLocales?: string[] }).targetLocales,
  };
}

async function readJobRows(projectId: string) {
  return db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId))
    .orderBy(asc(schema.jobs.id));
}

/** Tags strings, by key, as the editor and `strings/bulk-update` do. */
async function tagStrings(secret: string, projectId: string, keys: string[], tag: string) {
  await publicApiJson(
    secret,
    `/v1/projects/${projectId}/strings/bulk-update`,
    200,
    jsonRequest("POST", { keys, addTags: [tag] }),
  );
}

/** A key job for some keys of a branch. */
function branchJob(projectId: string, keys: string[], branch: string) {
  const job = keyJob(projectId, keys);
  return { ...job, keysInput: { ...job.keysInput, branch } };
}

describe("changing jobs through the public API", () => {
  useE2eBrowser();

  // @journey dev.job.change
  it(
    "adds and removes a job's strings and languages",
    async () => {
      const { project, strings, writer, reader } = await provisionProjectWithStrings(SOURCE, {
        targetLocales: TARGET_LOCALES,
      });
      await seedTranslations(project, "de-DE", {
        greeting: { text: "Hallo", status: "approved" },
        farewell: { text: "Tschüss", status: "needs_review" },
      });
      await tagStrings(writer, project.projectId, ["pay"], "checkout");
      const job = await createJob(writer, keyJob(project.projectId, ["greeting"]));
      const stringsPath = `/v1/jobs/${job.id}/strings`;
      const localesPath = `/v1/jobs/${job.id}/locales`;
      const farewell = strings.find(({ key }) => key === "farewell")!;

      // By name, by id and by tag. A string the job already has does not count as added.
      for (const [selection, added] of [
        [{ keys: ["greeting", "thanks"] }, 1],
        [{ stringIds: [farewell.id] }, 1],
        [{ tags: ["checkout"] }, 1],
        [{ tags: ["checkout"] }, 0],
      ] as const) {
        expect(
          await publicApiJson(writer, stringsPath, 200, jsonRequest("POST", selection)),
        ).toEqual({ added });
      }
      expect(await readJobScope(job.id)).toEqual({
        keys: ["farewell", "greeting", "pay", "thanks"],
        branches: ["main"],
        targetLocales: ["fr-FR"],
      });

      expect(
        await publicApiJson(writer, stringsPath, 200, byKeys("DELETE", ["thanks", "pay"])),
      ).toEqual({ removed: 2 });
      expect((await readJobScope(job.id)).keys).toEqual(["farewell", "greeting"]);
      const listed = await publicApiJson<{
        strings: Array<{ key: string }>;
        pagination: { total: number };
      }>(reader, stringsPath);
      expect(listed.strings.map(({ key }) => key)).toEqual(["farewell", "greeting"]);
      expect(listed.pagination.total).toBe(2);

      const { locales } = await publicApiJson<{ locales: LocaleProgress[] }>(
        writer,
        localesPath,
        200,
        jsonRequest("POST", { locale: "de-DE" }),
      );
      expect(locales).toMatchObject([
        { locale: "fr-FR", totalStrings: 2, translatedStrings: 0, approvedStrings: 0 },
        { locale: "de-DE", totalStrings: 2, translatedStrings: 2, approvedStrings: 1 },
      ]);
      expect((await readJobScope(job.id)).targetLocales).toEqual(["fr-FR", "de-DE"]);
      expect(await publicApiJson(reader, localesPath)).toEqual({ locales });

      await publicApiJson(writer, `${localesPath}/fr-FR`, 200, { method: "DELETE" });
      expect((await readJobScope(job.id)).targetLocales).toEqual(["de-DE"]);
      expect((await readJob(reader, job.id)).targetLocales).toEqual(["de-DE"]);

      // A job without strings or languages would be no job.
      const before = await readJobScope(job.id);
      const refusals: Array<[...Required<Request>, number, string]> = [
        [stringsPath, byKeys("DELETE", ["greeting", "farewell"]), 409, "job_needs_strings"],
        [stringsPath, byKeys("POST", ["no.such.key"]), 400, "no_strings_matched"],
        [stringsPath, jsonRequest("POST", { keys: ["pay"], tags: ["x"] }), 400, "invalid_body"],
        [`${localesPath}/de-DE`, { method: "DELETE" }, 409, "job_needs_locale"],
        [`${localesPath}/it-IT`, { method: "DELETE" }, 404, "locale_not_in_job"],
      ];
      for (const [path, init, status, error] of refusals) {
        await expectRefused(writer, path, init, status, error);
      }
      const unknown = await publicApiRequest(
        writer,
        localesPath,
        jsonRequest("POST", { locale: "ja-JP" }),
      );
      expect(unknown.status, "a language the project does not have").toBe(400);
      expect(await readJobScope(job.id)).toEqual(before);

      await publicApiJson(writer, `/v1/jobs/${job.id}/complete`, 200, { method: "POST" });
      await expectRefused(writer, stringsPath, byKeys("POST", ["pay"]), 409, "job_not_open");
      await expectRefused(
        writer,
        localesPath,
        jsonRequest("POST", { locale: "it-IT" }),
        409,
        "job_not_open",
      );
      expect(await readJobScope(job.id)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.clash
  it(
    "keeps a job out of the strings another open task holds (HL-2078)",
    async () => {
      const { project, writer } = await provisionProjectWithStrings(SOURCE, {
        targetLocales: TARGET_LOCALES,
      });
      const holder = await createJob(writer, keyJob(project.projectId, ["greeting", "farewell"]));
      const french = await createJob(writer, keyJob(project.projectId, ["thanks"]));
      const german = await createJob(writer, keyJob(project.projectId, ["greeting"], ["de-DE"]));

      const clashes: Array<[jobId: string, ...Required<Request>]> = [
        [french.id, `/v1/jobs/${french.id}/strings`, byKeys("POST", ["farewell", "pay"])],
        // The same strings in another language are fine, until that language is added.
        [german.id, `/v1/jobs/${german.id}/locales`, jsonRequest("POST", { locale: "fr-FR" })],
      ];
      for (const [jobId, path, init] of clashes) {
        const before = await readJobScope(jobId);
        const refused = await publicApiRequest(writer, path, init);
        expect(refused.status, path).toBe(409);
        expect(await refused.json()).toMatchObject({
          error: "strings_in_active_task",
          details: { jobIds: [holder.id] },
        });
        // `pay` was free, but a refused call adds nothing.
        expect(await readJobScope(jobId)).toEqual(before);
      }

      // Once the other task is done, its strings are free.
      await publicApiJson(writer, `/v1/jobs/${holder.id}/complete`, 200, { method: "POST" });
      for (const [, path, init] of clashes) {
        await publicApiJson(writer, path, 200, init);
      }
      expect((await readJobScope(french.id)).keys).toEqual(["farewell", "pay", "thanks"]);
      expect((await readJobScope(german.id)).targetLocales).toEqual(["de-DE", "fr-FR"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.clash
  it(
    "keeps a job on its own version branch (HL-2079)",
    async () => {
      const sourcePath = "locales/app.json";
      const { page, project, writer } = await provisionProjectWithStrings(SOURCE, { sourcePath });
      const branch = `release-${randomUUID().slice(0, 8)}`;
      // The branch starts with the same keys as main, and then gets one of its own.
      await createBranch(page, project, branch);
      await uploadSourceFile(
        writer,
        project.projectId,
        sourcePath,
        JSON.stringify({ ...SOURCE, refund: "Refund" }),
        "messages.json",
        branch,
      );
      await expect
        .poll(
          () =>
            db.$count(
              schema.projectTranslationKeys,
              and(
                eq(schema.projectTranslationKeys.projectId, project.projectId),
                eq(schema.projectTranslationKeys.branchName, branch),
              ),
            ),
          { timeout: 90_000, interval: 1_000 },
        )
        .toBe(5);

      const onMain = await createJob(writer, keyJob(project.projectId, ["greeting"]));
      const onBranch = await createJob(writer, branchJob(project.projectId, ["thanks"], branch));
      for (const [job, branches] of [
        [onMain, ["main"]],
        [onBranch, [branch]],
      ] as const) {
        expect(
          await publicApiJson(
            writer,
            `/v1/jobs/${job.id}/strings`,
            200,
            byKeys("POST", ["farewell"]),
          ),
        ).toEqual({ added: 1 });
        expect(await readJobScope(job.id)).toMatchObject({ branches });
      }
      // Only the branch has this string.
      await expectRefused(
        writer,
        `/v1/jobs/${onMain.id}/strings`,
        byKeys("POST", ["refund"]),
        400,
        "no_strings_matched",
      );
      expect((await readJobScope(onMain.id)).keys).toEqual(["farewell", "greeting"]);
      expect((await readJobScope(onBranch.id)).keys).toEqual(["farewell", "thanks"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.change
  it(
    "changes several jobs with one call, all of them or none",
    async () => {
      const { page, identity, project, writer } = await provisionProjectWithStrings(SOURCE, {
        targetLocales: TARGET_LOCALES,
      });
      const { identity: reviewer, userId: reviewerId } = await signInMember(
        page,
        identity,
        "reviewer",
      );
      const jobs = [
        await createJob(writer, keyJob(project.projectId, ["greeting"])),
        await createJob(writer, keyJob(project.projectId, ["farewell"])),
        await createJob(writer, keyJob(project.projectId, ["thanks"])),
      ];
      const [first, second, untouched] = jobs.map(({ id }) => id) as [string, string, string];
      const dueAt = "2031-03-04T09:30:00.000Z";
      const change = {
        title: "Spring release",
        description: "Ship by Tuesday",
        dueAt,
        ownerEmail: reviewer.email,
      };

      const before = await readJobRows(project.projectId);
      const { jobs: changed } = await publicApiJson<{ jobs: ApiJob[] }>(
        writer,
        "/v1/jobs/bulk-update",
        200,
        // A job named twice changes once.
        jsonRequest("POST", { jobIds: [second, first, second], ...change }),
      );
      expect(changed.map(({ id }) => id)).toEqual([second, first]);
      for (const job of changed) {
        expect(job).toMatchObject({ ...change, dueAt: expect.any(String) });
        expect(new Date(job.dueAt!).toISOString()).toBe(dueAt);
      }
      const after = await readJobRows(project.projectId);
      for (const row of after) {
        const old = before.find(({ id }) => id === row.id);
        if (row.id === untouched) {
          expect(row).toEqual(old);
        } else {
          expect(row).toMatchObject({ ownerUserId: reviewerId, dueAt: new Date(dueAt) });
          expect(row.inputPayload).toMatchObject({
            metadata: { title: change.title, description: change.description },
          });
        }
      }

      // One job that cannot change stops the call, and the answer names it.
      const missing = `job_${randomUUID()}`;
      const stopped = await publicApiRequest(
        writer,
        "/v1/jobs/bulk-update",
        jsonRequest("POST", { jobIds: [first, untouched, missing], title: "Never saved" }),
      );
      expect(stopped.status).toBe(404);
      expect(await stopped.json()).toMatchObject({
        error: "job_not_found",
        details: { jobId: missing },
      });
      for (const body of [
        { jobIds: [], title: "Never saved" },
        { jobIds: [first] },
        { jobIds: Array.from({ length: 101 }, (_, index) => `job_${index}`), title: "Never" },
      ]) {
        await expectRefused(
          writer,
          "/v1/jobs/bulk-update",
          jsonRequest("POST", body),
          400,
          "invalid_body",
        );
      }
      expect(await readJobRows(project.projectId)).toEqual(after);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.change
  it(
    "holds 5,000 strings and no more",
    async () => {
      const { project, writer } = await provisionProjectWithStrings(SOURCE);
      await seedLargeSourceFile(project, JOB_STRING_LIMIT);
      await db
        .update(schema.projectTranslationKeys)
        .set({ tags: ["big"] })
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.projectId),
            like(schema.projectTranslationKeys.key, "large.%"),
          ),
        );
      await tagStrings(writer, project.projectId, ["greeting"], "big");
      const tagJob = () => {
        const { keysInput, ...job } = keyJob(project.projectId, []);
        const { keys: _keys, ...input } = keysInput;
        return { ...job, keysInput: { ...input, tags: ["big"] } };
      };
      expect(await postJob(writer, tagJob())).toMatchObject({ status: 400 });
      expect(await projectJobCount(project.projectId)).toBe(0);

      await publicApiJson(
        writer,
        `/v1/projects/${project.projectId}/strings/bulk-update`,
        200,
        jsonRequest("POST", { keys: ["greeting"], removeTags: ["big"] }),
      );
      const job = await createJob(writer, tagJob());
      const held = () =>
        db.$count(schema.translationJobKeys, eq(schema.translationJobKeys.jobId, job.id));
      expect(await held()).toBe(JOB_STRING_LIMIT);
      await expectRefused(
        writer,
        `/v1/jobs/${job.id}/strings`,
        byKeys("POST", ["greeting"]),
        400,
        "too_many_strings",
      );
      expect(await held()).toBe(JOB_STRING_LIMIT);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.job.refused
  it(
    "refuses keys that may not change a job, and changes nothing",
    async () => {
      const otherKey = await createOtherWorkspaceKey(getE2ePage());
      const { page, identity, project, writer, reader } = await provisionProjectWithStrings(
        SOURCE,
        { targetLocales: TARGET_LOCALES },
      );
      const job = await createJob(writer, keyJob(project.projectId, ["greeting", "farewell"]));
      const { secret: filesOnly } = await createApiKey(page, identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const { identity: developer } = await signInMember(page, identity, "developer");
      const { secret: developerKey } = await createApiKey(page, developer);

      const jobPath = `/v1/jobs/${job.id}`;
      const bulkUpdate: Required<Request> = [
        "/v1/jobs/bulk-update",
        jsonRequest("POST", { jobIds: [job.id], title: "Refused" }),
      ];
      const writes: Array<Required<Request>> = [
        [`${jobPath}/strings`, byKeys("POST", ["pay"])],
        [`${jobPath}/strings`, byKeys("DELETE", ["greeting"])],
        [`${jobPath}/locales`, jsonRequest("POST", { locale: "de-DE" })],
        [`${jobPath}/locales/fr-FR`, { method: "DELETE" }],
        bulkUpdate,
      ];
      const reads = [`${jobPath}/strings`, `${jobPath}/locales`];
      const before = await readJobRows(project.projectId);
      const scope = await readJobScope(job.id);

      for (const [path, init] of writes) {
        await expectRefused(reader, path, init, 403, "forbidden");
        await expectRefused(otherKey, path, init, 404, "job_not_found");
      }
      for (const path of reads) {
        await publicApiJson(reader, path);
        await expectRefused(filesOnly, path, undefined, 403, "forbidden");
        await expectRefused(otherKey, path, undefined, 404, "job_not_found");
      }
      // The strings' text needs more than the jobs scopes. The languages do not.
      await expectRefused(jobsOnly, `${jobPath}/strings`, undefined, 403, "forbidden");
      await publicApiJson(jobsOnly, `${jobPath}/locales`);
      // A developer may make jobs, but not change someone else's.
      await expectRefused(developerKey, ...bulkUpdate, 403, "job_management_forbidden");

      expect(await readJobRows(project.projectId)).toEqual(before);
      expect(await readJobScope(job.id)).toEqual(scope);
    },
    TEST_TIMEOUT_MS,
  );
});
