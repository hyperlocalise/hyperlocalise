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
/** What tests of a project's sync with a code host share, whichever host it is. */
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import { saveFormMessages } from "@/components/ui/save-form.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { chooseProperty } from "./property-menu";
import { uiText } from "./ui-text";

const UI_TIMEOUT = 30_000;
/** Time for a sync to end. It waits up to two minutes for its files to be read. */
const SYNC_WORK = { timeout: 180_000, interval: 1_000 };

/** The folder a sync reads in the repository, and how a language names its file there. */
export const REPOSITORY_FOLDER = "locales";
export const PATH_TEMPLATE = "{{locale}}.json";

/** Files by path. */
export type RepositoryFiles = Record<string, string>;

/** Files to put in a repository, by path. One that is not text goes as base64. */
export type NewRepositoryFiles = Record<string, string | { base64: string }>;

export type SyncSchedule = "manual" | "hourly" | "daily";

/** A sync run, as the app reports it. */
export type SyncRun = {
  id: string;
  status: "running" | "succeeded" | "failed";
  pulled: { uploaded: number; skipped: number; failed: number; unmatched: number } | null;
  hiddenKeys: { path: string; keys: string[] }[];
  written: number | null;
  pushError: { code: string; message: string } | null;
  pullRequestUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  trigger: "manual" | "scheduled" | "push";
  completedAt: string | null;
};

/** A project that syncs with a code host, and the page of someone who may change it. */
export type SyncWorld = { page: Page; project: NativeProjectFixture };

/** Opens the page of a project's first sync, or the Sync page with the dialog for a new one. */
export async function openSyncSettings(page: Page, project: NativeProjectFixture) {
  const { sync } = await readContentSync(page, project);
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/sync/${sync?.id ?? "new"}`,
    ),
    sync ? "page-project-repository-sync" : "page-project-sync",
  );
}

/** Sets up a project's sync with a repository, whose page stays open. */
export async function setUpSync(
  page: Page,
  project: NativeProjectFixture,
  { provider, repository }: { provider: "GitHub" | "GitLab" | "Bitbucket"; repository: string },
) {
  await openSyncSettings(page, project);
  await chooseOption(
    page.getByRole("combobox", { name: uiText(syncMessages.providerLabel), exact: true }),
    provider,
  );
  await chooseRepository(page, repository);
  await page
    .getByRole("textbox", { name: uiText(syncMessages.providerFolderLabel), exact: true })
    .fill(REPOSITORY_FOLDER);
  await page
    .getByRole("textbox", { name: uiText(syncMessages.pathTemplateLabel), exact: true })
    .fill(PATH_TEMPLATE);
  await saveSyncSettings(page, uiText(syncMessages.addSync));
}

/** Picks a repository of the chosen service, in the settings of a sync or of a new one. */
export async function chooseRepository(page: Page, repository: string) {
  await chooseProperty(page.locator("body"), uiText(syncMessages.repositoryLabel), repository);
}

/** Saves the open settings, or adds the new sync. Only a saved sync can be started. */
export async function saveSyncSettings(page: Page, button = uiText(saveFormMessages.saveChanges)) {
  const save = page.getByRole("button", { name: button, exact: true });
  await Promise.all([
    page.waitForResponse(
      (response) =>
        ["POST", "PUT"].includes(response.request().method()) &&
        new URL(response.url()).pathname.endsWith("/content-sync"),
      { timeout: UI_TIMEOUT },
    ),
    save.click(),
  ]);
  await expect.poll(() => syncNowButton(page).isEnabled(), { timeout: UI_TIMEOUT }).toBe(true);
}

export function syncNowButton(page: Page) {
  return page.getByRole("button", { name: uiText(syncMessages.syncNow), exact: true });
}

/** Starts a sync with the button on the open settings page, and waits until it ends. */
export async function syncNowInBrowser(page: Page, project: NativeProjectFixture) {
  const earlier = await readSyncRuns(page, project);
  await syncNowButton(page).click({ timeout: UI_TIMEOUT });
  return waitForSync(page, project, earlier);
}

/** The newest run in the list on the open settings page, of those that started this way. */
export function newestSyncRun(page: Page, startedBy = syncMessages.runManual): Locator {
  return page
    .getByRole("listitem")
    .filter({ hasText: uiText(startedBy) })
    .first();
}

export function contentSyncUrl(project: NativeProjectFixture, path = "") {
  return e2eUrl(
    `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/content-sync${path}`,
  );
}

/** A project's sync settings, or null without a sync, and its runs, newest first. */
export async function readContentSync(page: Page, project: NativeProjectFixture) {
  const response = await page.request.get(contentSyncUrl(project));
  expect(response.status(), await response.text()).toBe(200);
  const { contentSync } = (await response.json()) as {
    contentSync: {
      sync: { id: string; schedule: SyncSchedule; nextRunAt: string | null } | null;
      runs: SyncRun[];
    };
  };
  return contentSync;
}

export async function readSyncRuns(page: Page, project: NativeProjectFixture): Promise<SyncRun[]> {
  return (await readContentSync(page, project)).runs;
}

/** Waits until a run that is not one of the `earlier` ones ends. */
export async function waitForSync(page: Page, project: NativeProjectFixture, earlier: SyncRun[]) {
  const known = new Set(earlier.map(({ id }) => id));
  return vi.waitFor(async () => {
    const run = (await readSyncRuns(page, project)).find(({ id }) => !known.has(id));
    expect(run, "a new sync run").toBeDefined();
    expect(run!.status).not.toBe("running");
    return run!;
  }, SYNC_WORK);
}

/** Starts a sync as the signed-in person, without a page, and waits until it ends. */
export async function runSync({ page, project }: SyncWorld): Promise<SyncRun> {
  const earlier = await readSyncRuns(page, project);
  const response = await page.request.post(contentSyncUrl(project, "/runs"));
  expect(response.status(), await response.text()).toBe(202);
  return waitForSync(page, project, earlier);
}

/** The strings of a project, by key, and whether each is hidden. */
export async function readStrings(projectId: string) {
  const keys = schema.projectTranslationKeys;
  const rows = await db
    .select({ key: keys.key, text: keys.sourceText, hidden: keys.isHidden })
    .from(keys)
    .where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

export async function chooseOption(combobox: Locator, name: string) {
  await combobox.click({ timeout: UI_TIMEOUT });
  await combobox.page().getByRole("option", { name, exact: true }).click({ timeout: UI_TIMEOUT });
}
