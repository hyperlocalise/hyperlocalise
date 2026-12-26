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
/**
 * Version 0.1.0 of the WordPress plugin must keep working with our API on every site that has it.
 * `helpers/wordpress-plugin.ts` sends what the plugin sends; the plugin's own code is tested in
 * `apps/hyperlocalise-wp/tests`.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { signInMember } from "../helpers/content-editor-fixture";
import { readFileJob, signInToNewWorkspace, waitForFileJob } from "../helpers/file-job-fixture";
import { readFileStrings } from "../helpers/file-settings";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createApiKey, createOtherWorkspaceKey, revokeApiKey } from "../helpers/public-api";
import {
  type PostSegments,
  WordPressPluginError,
  wordPressSite,
} from "../helpers/wordpress-plugin";

const TEST_TIMEOUT_MS = 480_000;
const NEEDED_PERMISSIONS = ["files:read", "files:write", "jobs:read", "jobs:write"];
/** What the AI mock writes for a text. */
const machine = (source: string, locale = "fr-FR") => `[${locale}] ${source}`;
/** The AI mock gives a text with this in it back as it is. */
const KEPT = "MOCK_AI_KEEP Norrvale";

const POST = {
  id: 42,
  segments: {
    title: "Three walks for a rainy day",
    excerpt: "Pack a coat & take the café's back door",
    "content.0.0.0": "Start at the <strong>old harbour</strong>.",
    "content.1.0.0": 'Follow the <a href="https://blog.example.com/map">coast path</a>.',
    "content.2.0.0.0": "Bring tea",
    "meta._yoast_wpseo_title": "Rainy day walks",
  } satisfies PostSegments,
};

const translated = (segments: PostSegments, locale?: string) =>
  Object.fromEntries(
    Object.entries(segments).map(([key, source]) => [key, machine(source, locale)]),
  );

/** The code of the error that the plugin shows for a request that must be refused. */
async function refusal(request: Promise<unknown>) {
  const error = await request.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(WordPressPluginError);
  return (error as WordPressPluginError).code;
}

async function newSite(targetLocales?: string[]) {
  const workspace = await signInToNewWorkspace();
  const project = await provisionNativeProjectFixture(workspace.identity, "WordPress E2E", {
    targetLocales,
  });
  return { ...workspace, project, site: wordPressSite(workspace.secret, project.projectId) };
}

describe("WordPress plugin", () => {
  useE2eBrowser();

  // @journey connect.plugin.wordpress
  it(
    "sends a post, waits for its job and saves a draft in each language",
    async () => {
      const { secret, project } = await newSite(["fr-FR", "de-DE"]);
      const { projectId } = project;

      const { permissions, projects } = await wordPressSite(secret).connect();
      expect(permissions).toEqual(expect.arrayContaining(NEEDED_PERMISSIONS));
      expect(projects).toMatchObject([
        { id: projectId, sourceLocale: "en-US", targetLocales: ["fr-FR", "de-DE"] },
      ]);

      const site = wordPressSite(secret, projectId);
      const sent = await site.send(POST);
      const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, sent.jobId));
      expect(job).toMatchObject({ projectId, kind: "translation" });
      expect(["queued", "running", "succeeded"]).toContain((await site.checkStatus(sent)).status);
      expect((await waitForFileJob(sent.jobId)).status).toBe("succeeded");
      expect(await site.checkStatus(sent)).toEqual({ status: "succeeded", lastError: null });

      expect(await site.save(sent, POST.segments)).toEqual({
        "fr-FR": { translations: translated(POST.segments), untranslated: 0 },
        "de-DE": { translations: translated(POST.segments, "de-DE"), untranslated: 0 },
      });
      const strings = await readFileStrings(projectId, sent.sourcePath);
      expect(
        Object.fromEntries(Object.entries(strings).map(([key, { text }]) => [key, text])),
      ).toEqual(translated(POST.segments));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.wordpress
  it(
    "saves nothing from an old version of a post, and only the translated part of a new one",
    async () => {
      const { project, site } = await newSite();
      const { "content.2.0.0.0": tea, ...others } = POST.segments;
      const first = await site.send(POST);
      expect((await waitForFileJob(first.jobId)).status).toBe("succeeded");

      // A new first paragraph moves the others down, the title and a paragraph are rewritten, and
      // the brand stays as it is in French.
      const edited: PostSegments = {
        ...others,
        title: "Three walks for a windy day",
        "content.0.0.0": "Check the tide first.",
        "content.1.0.0": POST.segments["content.0.0.0"],
        "content.2.0.0": 'Take the <a href="https://blog.example.com/map">cliff path</a>.',
        "content.3.0.0.0": tea,
        "content.4.0.0": KEPT,
      };
      await expect(site.save(first, edited)).rejects.toThrow("source_changed");

      const second = await site.send({ ...POST, segments: edited });
      expect(second.sourcePath).toBe(first.sourcePath);
      expect((await waitForFileJob(second.jobId)).status).toBe("succeeded");
      const { "content.4.0.0": _brand, ...words } = edited;
      expect(await site.save(second, edited)).toEqual({
        "fr-FR": { translations: translated(words), untranslated: 1 },
      });
      // The post is still one file.
      const files = await db
        .select({ path: schema.repositorySourceFiles.sourcePath })
        .from(schema.repositorySourceFiles)
        .where(eq(schema.repositorySourceFiles.projectId, project.projectId));
      expect(files).toEqual([{ path: first.sourcePath }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.wordpress
  it(
    "leaves a job that waits for review to an editor",
    async () => {
      const { site } = await newSite();
      const sent = await site.send(POST);
      await waitForFileJob(sent.jobId);
      await updateJobs(db, {
        set: { status: "waiting_for_review", completedAt: null },
        where: eq(schema.jobs.id, sent.jobId),
      });

      // WP-Cron saves by itself only when it reads "succeeded". An editor may still save.
      expect((await site.checkStatus(sent)).status).toBe("waiting_for_review");
      expect(await site.save(sent, POST.segments)).toEqual({
        "fr-FR": { translations: translated(POST.segments), untranslated: 0 },
      });
      expect((await readFileJob(sent.jobId)).status).toBe("waiting_for_review");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.wordpress
  it(
    "says which languages do not fit the project, and what is not there yet",
    async () => {
      const { project, site } = await newSite();
      expect(await refusal(site.send(POST, ["fr-FR", "ja-JP"]))).toBe(
        "job_target_locale_not_in_project",
      );
      const jobs = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, project.projectId));
      expect(jobs).toEqual([]);

      const unsent = {
        jobId: "job_missing",
        sourcePath: `wordpress/${site.site}/post/7.json`,
        targetLocales: ["fr-FR"],
      };
      expect(
        await refusal(site.save(await site.describe(unsent, POST.segments), POST.segments)),
      ).toBe("source_file_not_found");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.wordpress
  it(
    "refuses a key that is wrong, revoked, of another workspace or of someone without the project",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { projectId, organizationId } = await provisionNativeProjectFixture(
        admin,
        "WordPress keys E2E",
      );
      const { keyName, secret } = await createApiKey(page, admin);
      const site = wordPressSite(secret, projectId);
      const sent = await site.send(POST);
      expect((await waitForFileJob(sent.jobId)).status).toBe("succeeded");

      const everyRequest = (key: string) => {
        const other = wordPressSite(key, projectId);
        return {
          send: () => other.send(POST),
          checkStatus: () => other.checkStatus(sent),
          save: () => other.save(sent, POST.segments),
        };
      };
      const refusals = async (key: string) => {
        const { send, checkStatus, save } = everyRequest(key);
        return [await refusal(send()), await refusal(checkStatus()), await refusal(save())];
      };
      expect(await refusals("hl_wrong")).toEqual(["unauthorized", "unauthorized", "unauthorized"]);
      expect(await refusal(wordPressSite("hl_wrong").connect())).toBe("unauthorized");

      await revokeApiKey(page, keyName);
      // public-api keeps a key it knows for a moment.
      await vi.waitFor(
        async () => {
          expect(await refusals(secret)).toEqual(["unauthorized", "unauthorized", "unauthorized"]);
        },
        { timeout: 90_000, interval: 2_000 },
      );

      // Someone of the workspace who is not in the team that has the project.
      const { identity } = await signInMember(page, admin, "developer");
      const outsider = await createApiKey(page, identity);
      const [hidden] = await db
        .insert(schema.teams)
        .values({ organizationId, name: "Press", slug: "press" })
        .returning();
      await db
        .update(schema.projects)
        .set({ teamId: hidden!.id })
        .where(eq(schema.projects.id, projectId));
      const kept = ["project_not_found", "job_not_found", "project_not_found"];
      expect(await refusals(outsider.secret)).toEqual(kept);
      expect((await wordPressSite(outsider.secret).connect()).projects).toEqual([]);

      const other = await createOtherWorkspaceKey(page);
      expect(await refusals(other)).toEqual(kept);
      expect((await wordPressSite(other).connect()).projects).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
