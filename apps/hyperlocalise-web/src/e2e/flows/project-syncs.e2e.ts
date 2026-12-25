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
 * Syncs on a project's Sync page: a GitHub repository as the source, several syncs in one project,
 * and the ones it refuses. docker/github-mock-e2e stands in for GitHub.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import { sourceStateMessages } from "@/packages/projects/tracking-syncs/source-state.messages";
import { sourcesTableMessages } from "@/packages/projects/tracking-syncs/sources-table.messages";
import { syncPageMessages } from "@/packages/projects/tracking-syncs/sync-page.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedTranslations } from "../helpers/content-editor-fixture";
import {
  chooseOption,
  chooseRepository,
  newestSyncRun,
  openSyncSettings,
  PATH_TEMPLATE,
  readStrings,
  readSyncRuns,
  REPOSITORY_FOLDER,
  saveSyncSettings,
  setUpSync,
  syncNowInBrowser,
  waitForSync,
} from "../helpers/content-sync-fixture";
import { expectFailure } from "../helpers/failure-notice";
import {
  connectGithub,
  createGithubRepositories,
  enableGithubRepositories,
  pushToGithub,
  readGithubFiles,
  readGithubPullRequests,
  setUpGithubSync,
  type GithubRepository,
} from "../helpers/github-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

/** Each sync waits for background work. */
const FLOW_TIMEOUT_MS = 600_000;
const UI_TIMEOUT_MS = 30_000;
/** The page looks once a minute for runs that started by themselves. */
const SELF_STARTED_RUN_TIMEOUT_MS = 90_000;
const SYNC_WORK = { timeout: 180_000, interval: 1_000 };

const jsonFile = (strings: Record<string, string>) => `${JSON.stringify(strings, null, 2)}\n`;

/** A project, and a GitHub organization with these repositories, which the workspace may use. */
async function provisionGithubProject<Name extends string>(
  files: Record<Name, Record<string, string>>,
) {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Project syncs");
  const list = await createGithubRepositories(files);
  await connectGithub(page, admin, list[0]!);
  await enableGithubRepositories(page, list);
  const repositories = Object.fromEntries(
    list.map((repository) => [repository.fullName.split("/")[1], repository]),
  ) as Record<Name, GithubRepository>;
  return { page, project, repositories };
}

type NewSync = { repository: GithubRepository; projectFolder: string; folder?: string };

function textBox(page: Page, message: keyof typeof syncMessages) {
  return page
    .getByRole("dialog")
    .getByRole("textbox", { name: uiText(syncMessages[message]), exact: true });
}

/** Opens the dialog of a new sync from the Sync page, as people do, and fills it in. */
async function fillNewSync(page: Page, project: NativeProjectFixture, sync: NewSync) {
  await openSyncPage(page, project);
  // The button moves from the top of the page when a project turns out to have no content yet.
  await page
    .getByText(uiText(syncPageMessages.emptyTitle), { exact: true })
    .or(page.getByRole("rowheader"))
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("button", { name: uiText(syncPageMessages.add), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("menuitem")
    .filter({ hasText: uiText(syncPageMessages.addRepository) })
    .click({ timeout: UI_TIMEOUT_MS });
  await chooseOption(
    page.getByRole("combobox", { name: uiText(syncMessages.providerLabel), exact: true }),
    "GitHub",
  );
  await chooseRepository(page, sync.repository.fullName);
  await textBox(page, "providerFolderLabel").fill(sync.folder ?? REPOSITORY_FOLDER);
  await textBox(page, "pathTemplateLabel").fill(PATH_TEMPLATE);
  await textBox(page, "projectFolderLabel").fill(sync.projectFolder);
}

function openSyncPage(page: Page, project: NativeProjectFixture) {
  const path = `/projects/${project.projectId}/sync`;
  return openPage(page, organizationPath(project.organizationSlug, path), "page-project-sync");
}

async function readSyncs(projectId: string) {
  const { projectContentSyncs: syncs } = schema;
  return db
    .select({ id: syncs.id, config: syncs.syncConfig })
    .from(syncs)
    .where(eq(syncs.projectId, projectId))
    .orderBy(asc(syncs.createdAt));
}

/** The source files of a project that are not hidden, by path. */
async function readFilePaths(projectId: string) {
  const { repositorySourceFiles: files } = schema;
  const rows = await db
    .select({ path: files.sourcePath })
    .from(files)
    .where(and(eq(files.projectId, projectId), eq(files.isHidden, false)));
  return rows.map(({ path }) => path).sort();
}

describe("syncs of a project", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.github.project
  it("syncs a GitHub repository by hand and on a push, and sends approved text back", async () => {
    const { page, project, repositories } = await provisionGithubProject({
      shop: { "locales/en.json": jsonFile({ help: "Help", signOut: "Sign out" }) },
    });
    const { shop } = repositories;
    await setUpSync(page, project, { provider: "GitHub", repository: shop.fullName });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      trigger: "manual",
      pulled: { uploaded: 1, skipped: 0, failed: 0 },
      written: 0,
      pullRequestUrl: null,
    });
    expect(await readStrings(project.projectId)).toEqual({
      help: { text: "Help", hidden: false },
      signOut: { text: "Sign out", hidden: false },
    });

    // The approved translation goes back, and the draft stays here.
    await seedTranslations(project, "fr-FR", {
      signOut: { text: "Se déconnecter", status: "approved" },
      help: { text: "Aide", status: "draft" },
    });
    const sent = await syncNowInBrowser(page, project);
    expect(sent).toMatchObject({ status: "succeeded", written: 1, pushError: null });
    const [pullRequest, ...others] = await readGithubPullRequests(shop);
    expect(others).toEqual([]);
    expect(pullRequest).toMatchObject({ state: "open", base: "main" });
    expect(sent.pullRequestUrl).toContain(`/pull/${pullRequest!.number}`);
    const { "locales/en.json": source, ...translated } = await readGithubFiles(
      shop,
      pullRequest!.head,
    );
    expect(JSON.parse(source!)).toEqual({ help: "Help", signOut: "Sign out" });
    expect(Object.values(translated).map((text) => JSON.parse(text))).toEqual([
      expect.objectContaining({ signOut: "Se déconnecter" }),
    ]);
    expect(Object.values(translated).join()).not.toContain("Aide");

    // Sync on push follows the branch that the sync reads, and no other.
    await openSyncSettings(page, project);
    await page
      .getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp), exact: true })
      .check();
    await saveSyncSettings(page);
    const update = {
      "locales/en.json": jsonFile({ help: "Get help", signOut: "Sign out" }),
    };
    const earlier = await readSyncRuns(page, project);
    await pushToGithub(shop, update, "work-in-progress");
    await pushToGithub(shop, update);
    expect(await waitForSync(page, project, earlier)).toMatchObject({
      status: "succeeded",
      trigger: "push",
      pulled: { uploaded: 1, skipped: 0 },
    });
    expect(await readSyncRuns(page, project)).toHaveLength(earlier.length + 1);
    expect((await readStrings(project.projectId)).help?.text).toBe("Get help");
    await newestSyncRun(page, syncMessages.runOnPush).waitFor({
      state: "visible",
      timeout: SELF_STARTED_RUN_TIMEOUT_MS,
    });
  });

  // @journey connect.several
  it("runs several syncs in one project, each in a folder of its own", async () => {
    const { page, project, repositories } = await provisionGithubProject({
      shop: { "locales/en.json": jsonFile({ "shop.pay": "Pay now" }) },
      mobile: { "locales/en.json": jsonFile({ "mobile.open": "Open the app" }) },
    });
    const { projectId } = project;
    await fillNewSync(page, project, { repository: repositories.shop, projectFolder: "website" });
    await saveSyncSettings(page, uiText(syncMessages.addSync));
    await fillNewSync(page, project, { repository: repositories.mobile, projectFolder: "app" });
    await saveSyncSettings(page, uiText(syncMessages.addSync));

    // Both are on the Sync page, and each starts from its own row.
    await openSyncPage(page, project);
    const table = page.getByRole("table", { name: uiText(sourcesTableMessages.tableLabel) });
    for (const { fullName } of Object.values(repositories)) {
      const row = table.getByRole("row").filter({
        has: page.getByRole("rowheader").filter({ hasText: fullName }),
      });
      await row
        .getByRole("button", {
          name: uiText(sourcesTableMessages.syncNowLabel, { name: fullName }),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
    }
    await vi.waitFor(async () => {
      expect(await readFilePaths(projectId)).toEqual(["app/en.json", "website/en.json"]);
      expect(await readStrings(projectId)).toEqual({
        "mobile.open": { text: "Open the app", hidden: false },
        "shop.pay": { text: "Pay now", hidden: false },
      });
    }, SYNC_WORK);
    await vi.waitFor(async () => {
      expect(
        await table.getByText(uiText(sourceStateMessages.synced), { exact: true }).count(),
      ).toBe(2);
    }, SYNC_WORK);

    // One repository drops its string. The other sync's strings are not touched.
    await pushToGithub(repositories.mobile, {
      "locales/en.json": jsonFile({ "mobile.close": "Close" }),
    });
    await table
      .getByRole("button", {
        name: uiText(sourcesTableMessages.syncNowLabel, { name: repositories.mobile.fullName }),
        exact: true,
      })
      .click({ timeout: UI_TIMEOUT_MS });
    await vi.waitFor(async () => {
      expect(await readStrings(projectId)).toEqual({
        "mobile.close": { text: "Close", hidden: false },
        "mobile.open": { text: "Open the app", hidden: true },
        "shop.pay": { text: "Pay now", hidden: false },
      });
    }, SYNC_WORK);
  });

  // @journey connect.several.clash
  it("refuses a sync that would clash with another one, and says how to change it", async () => {
    const files = { "locales/en.json": jsonFile({ hello: "Hello" }) };
    const { page, project, repositories } = await provisionGithubProject({
      shop: files,
      mobile: files,
    });
    const { shop, mobile } = repositories;
    await fillNewSync(page, project, { repository: shop, projectFolder: "website" });
    await saveSyncSettings(page, uiText(syncMessages.addSync));
    const saved = await readSyncs(project.projectId);
    expect(saved).toHaveLength(1);

    const add = page
      .getByRole("dialog")
      .getByRole("button", { name: uiText(syncMessages.addSync), exact: true });
    // A folder inside the other sync's folder.
    await fillNewSync(page, project, { repository: mobile, projectFolder: "website/app" });
    await add.click();
    await expectFailure(page, uiText(syncMessages.errorFolderTaken));
    // The same files of the same repository.
    await fillNewSync(page, project, { repository: shop, projectFolder: "app" });
    await add.click();
    await expectFailure(page, uiText(syncMessages.errorRepositoryTaken));
    expect(await readSyncs(project.projectId)).toEqual(saved);

    // Another folder of that repository is fine, and what was typed is still there.
    await textBox(page, "providerFolderLabel").fill("mobile/locales");
    await saveSyncSettings(page, uiText(syncMessages.addSync));
    expect(await readSyncs(project.projectId)).toHaveLength(2);
  });

  // @journey connect.several.clash
  it("refuses a repository that already syncs from its settings in Integrations", async () => {
    const { page, project, repositories } = await provisionGithubProject({
      shop: { "locales/en.json": jsonFile({ hello: "Hello" }) },
    });
    // The Integrations page is still open.
    await setUpGithubSync(page, project.projectName);
    await fillNewSync(page, project, { repository: repositories.shop, projectFolder: "website" });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: uiText(syncMessages.addSync), exact: true })
      .click();
    await expectFailure(page, uiText(syncMessages.errorGitHubAutomationOverlap));
    expect(await readSyncs(project.projectId)).toEqual([]);
  });
});
