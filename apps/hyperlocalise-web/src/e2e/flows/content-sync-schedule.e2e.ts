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
 * A project's sync that runs by itself every hour, what its history shows, and removing it. The
 * hour passes by moving the saved next time into the past. gitlab-sync.e2e.ts tests what a sync
 * brings in and sends back.
 */

import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { connectionStateMessages } from "@/packages/integrations/browsing-integrations/connection-state.messages";
import { connectionDisconnectDialogMessages as disconnectMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import { gitlabServerConnectionPanelMessages as connectionMessages } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel.messages";
import { saveFormMessages } from "@/components/ui/save-form.messages";
import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import { sourceStateMessages } from "@/packages/projects/tracking-syncs/source-state.messages";
import { db, schema } from "@/lib/database/client";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";

import { waitForDone } from "../helpers/done-mark";
import { getE2ePage, useE2eBrowser } from "../fixtures/browser";
import {
  readTranslations,
  SAVED,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  chooseOption,
  chooseRepository,
  contentSyncUrl,
  newestSyncRun,
  openSyncSettings,
  readContentSync,
  readStrings,
  readSyncRuns,
  runSync,
  saveSyncSettings,
  syncNowButton,
  type SyncSchedule,
  waitForSync,
} from "../helpers/content-sync-fixture";
import { runCron } from "../helpers/cron";
import {
  commitToGitLab,
  connectGitLab,
  type GitLabSyncWorld,
  gitlabWrites,
  provisionGitLabSync,
  readGitLabFiles,
  readGitLabProject,
  setGitLabMode,
  syncedPath,
} from "../helpers/gitlab-fixture";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { connectWithToken } from "../helpers/marketing-email-fixture";
import { hubspotRow, openIntegrations, serviceRow } from "../helpers/pipes-fixture";
import { openFilesPage, readSourceFiles } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

/** Each run waits for background work, and most tests have several. */
const FLOW_TIMEOUT_MS = 600_000;
const UI_TIMEOUT = 30_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const FILES = { "locales/en.json": '{\n  "signOut": "Sign out"\n}\n' };
const FRENCH_FILE = "locales/fr.json";
const SCHEDULE_LABELS = {
  manual: syncMessages.scheduleManual,
  hourly: syncMessages.scheduleHourly,
  daily: syncMessages.scheduleDaily,
} as const satisfies Record<SyncSchedule, unknown>;

/** Lets the sync's next time have passed this many minutes ago. */
async function makeSyncDue(project: NativeProjectFixture, minutesAgo = 1) {
  const nextRunAt = new Date(Date.now() - minutesAgo * MINUTE_MS);
  await db
    .update(schema.projectContentSyncs)
    .set({ nextRunAt })
    .where(eq(schema.projectContentSyncs.projectId, project.projectId));
  return nextRunAt;
}

function runScheduledSyncs() {
  return runCron("project-content-sync");
}

/** Lets the sync's next time come, and waits until the run it starts has ended. */
async function runDueSync({ page, project }: GitLabSyncWorld) {
  const earlier = await readSyncRuns(page, project);
  await makeSyncDue(project);
  await runScheduledSyncs();
  return waitForSync(page, project, earlier);
}

async function readKeys(projectId: string) {
  return Object.keys(await readStrings(projectId)).sort();
}

function scheduleField(page: Page) {
  return page.getByRole("combobox", { name: uiText(syncMessages.scheduleLabel), exact: true });
}

async function chooseSchedule(page: Page, schedule: SyncSchedule) {
  await chooseOption(scheduleField(page), uiText(SCHEDULE_LABELS[schedule]));
}

/** The line that says when the sync runs next, as the browser writes this time. */
async function nextRunLine(page: Page, nextRunAt: string) {
  const time = await page.evaluate(
    (at) =>
      new Intl.DateTimeFormat(document.documentElement.lang, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(at)),
    nextRunAt,
  );
  return page.getByText(uiText(syncMessages.nextRun, { time }), { exact: true });
}

function approved(text: string) {
  return { text, status: "approved" as const };
}

describe("content sync on a schedule", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.schedule
  it("brings in new text and sends approved text every hour, until it is set back to manual", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES);
    const { page, gitlab, project } = world;
    await runSync(world);

    await openSyncSettings(page, project);
    await chooseSchedule(page, "hourly");
    const before = Date.now();
    await saveSyncSettings(page);
    const hourly = (await readContentSync(page, project)).sync!;
    expect(hourly.schedule).toBe("hourly");
    const first = Date.parse(hourly.nextRunAt!);
    expect(first).toBeGreaterThanOrEqual(before + HOUR_MS - MINUTE_MS);
    expect(first).toBeLessThanOrEqual(Date.now() + HOUR_MS + MINUTE_MS);
    await (
      await nextRunLine(page, hourly.nextRunAt!)
    ).waitFor({ state: "visible", timeout: UI_TIMEOUT });

    // The hour has not passed, so the job leaves this sync alone.
    await commitToGitLab(gitlab, {
      "locales/en.json": '{\n  "signOut": "Sign out",\n  "help": "Get help"\n}\n',
    });
    await runScheduledSyncs();
    expect(await readSyncRuns(page, project)).toHaveLength(1);
    expect(await readKeys(project.projectId)).toEqual(["signOut"]);

    expect(await runDueSync(world)).toMatchObject({
      trigger: "scheduled",
      status: "succeeded",
      pulled: { uploaded: 1 },
      written: 0,
      pullRequestUrl: null,
    });
    expect(await readKeys(project.projectId)).toEqual(["help", "signOut"]);

    await seedTranslations(project, "fr-FR", {
      signOut: approved("Se déconnecter"),
      help: { text: "Aide", status: "needs_review" },
    });
    expect(await runDueSync(world)).toMatchObject({
      trigger: "scheduled",
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    const [mergeRequest] = (await readGitLabProject(gitlab)).mergeRequests;
    expect(mergeRequest).toMatchObject({ state: "opened", target_branch: "main" });
    expect((await readGitLabFiles(gitlab, mergeRequest!.sha))[FRENCH_FILE]).toBe(
      '{\n  "signOut": "Se déconnecter"\n}\n',
    );

    await openSyncSettings(page, project);
    const newest = newestSyncRun(page, syncMessages.runScheduled);
    await newest
      .getByText(uiText(syncMessages.runWritten, { written: 1 }))
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    expect(
      await newest
        .getByRole("link", { name: uiText(syncMessages.openMergeRequest) })
        .getAttribute("href"),
    ).toBe(mergeRequest!.web_url);
    expect(await page.getByText(uiText(syncMessages.runScheduled), { exact: true }).count()).toBe(
      2,
    );

    // The job was three hours late. One run catches up, and the times stay on the same minute.
    const missed = await makeSyncDue(project, 190);
    const earlier = await readSyncRuns(page, project);
    await runScheduledSyncs();
    await waitForSync(page, project, earlier);
    expect(await readSyncRuns(page, project)).toHaveLength(earlier.length + 1);
    expect((await readContentSync(page, project)).sync!.nextRunAt).toBe(
      new Date(missed.getTime() + 4 * HOUR_MS).toISOString(),
    );

    await openSyncSettings(page, project);
    await chooseSchedule(page, "manual");
    await saveSyncSettings(page);
    expect((await readContentSync(page, project)).sync).toMatchObject({
      schedule: "manual",
      nextRunAt: null,
    });
    const nextRun = uiText(syncMessages.nextRun, { time: "" }).trim();
    expect(await page.getByText(nextRun).count()).toBe(0);
    await makeSyncDue(project);
    const runs = await readSyncRuns(page, project);
    await runScheduledSyncs();
    expect(await readSyncRuns(page, project)).toEqual(runs);
  });

  // @journey connect.schedule > connect.schedule.trouble
  it("runs one sync at a time, and goes on after a run that failed", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { schedule: "hourly" });
    const { page, gitlab, project } = world;
    await openSyncSettings(page, project);
    await syncNowButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT });
    const removeButton = page.getByRole("button", {
      name: uiText(syncMessages.remove),
      exact: true,
    });

    // GitLab answers nothing until the end of this part, well before the app gives up on it.
    await setGitLabMode(gitlab, "held");
    await syncNowButton(page).click();
    await page
      .getByText(uiText(syncMessages.syncRunning), { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    expect(await removeButton.isDisabled()).toBe(true);
    await makeSyncDue(project);
    await Promise.all([runScheduledSyncs(), runScheduledSyncs()]);
    const [again, removal] = await Promise.all([
      page.request.post(contentSyncUrl(project, "/runs")),
      page.request.delete(contentSyncUrl(project)),
    ]);
    expect([again.status(), removal.status()]).toEqual([409, 409]);
    expect(await readSyncRuns(page, project)).toMatchObject([
      { trigger: "manual", status: "running" },
    ]);
    await setGitLabMode(gitlab, "normal");
    expect(await waitForSync(page, project, [])).toMatchObject({ status: "succeeded" });

    // Two jobs at once start one run.
    const earlier = await readSyncRuns(page, project);
    expect(earlier).toHaveLength(1);
    await makeSyncDue(project);
    await Promise.all([runScheduledSyncs(), runScheduledSyncs()]);
    expect(await waitForSync(page, project, earlier)).toMatchObject({
      trigger: "scheduled",
      status: "succeeded",
    });
    expect(await readSyncRuns(page, project)).toHaveLength(2);

    await commitToGitLab(gitlab, { "locales/en.json": '{\n  "signOut": "Sign out"\n}\n' });
    await setGitLabMode(gitlab, "down");
    // The server writes this reason, so there is no app message to import.
    const reason = "GitLab couldn't be reached. Check the connection in Integrations.";
    expect(await runDueSync(world)).toMatchObject({
      trigger: "scheduled",
      status: "failed",
      errorMessage: reason,
    });
    const next = Date.parse((await readContentSync(page, project)).sync!.nextRunAt!);
    expect(next).toBeGreaterThan(Date.now());
    await setGitLabMode(gitlab, "normal");
    await openSyncSettings(page, project);
    const newest = newestSyncRun(page, syncMessages.runScheduled);
    await newest
      .getByText(reason, { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    await newest.getByText(uiText(sourceStateMessages.couldNotSync), { exact: true }).waitFor();

    expect(await runDueSync(world)).toMatchObject({
      trigger: "scheduled",
      status: "succeeded",
      pulled: { uploaded: 1 },
    });
  });

  // @journey connect.schedule > connect.schedule.health
  it("shows on one page how each connection is doing, and when a sync last worked with it", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES);
    const { page, identity, gitlab } = world;
    await connectWithToken(identity, HUBSPOT_PIPES_SLUG);
    const gitlabRow = serviceRow(page, uiText(connectionMessages.name)).row;
    const { row: hubspot, manage, reconnect } = hubspotRow(page);
    const state = (row: Locator, message: MessageDescriptor, count = 1) =>
      row
        .getByText(uiText(message, { count }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    const lastWorked = () =>
      gitlabRow.locator('time[data-slot="relative-time"]').getAttribute("datetime");

    const first = await runSync(world);
    expect(first).toMatchObject({ status: "succeeded" });
    await openIntegrations(page, identity);
    await state(gitlabRow, connectionStateMessages.connected);
    expect(await lastWorked()).toBe(first.completedAt);
    // No sync uses HubSpot, so its row has no time.
    await state(hubspot, connectionStateMessages.connected);
    await manage.waitFor({ state: "visible" });
    expect(await hubspot.locator("time").count()).toBe(0);

    // The connection itself is fine. The page says that a sync is not, and when one last worked.
    await setGitLabMode(gitlab, "down");
    expect(await runSync(world)).toMatchObject({ status: "failed" });
    await openIntegrations(page, identity);
    await state(gitlabRow, connectionStateMessages.syncsNeedALook);
    expect(await lastWorked()).toBe(first.completedAt);

    await setGitLabMode(gitlab, "normal");
    const last = await runSync(world);
    expect(last).toMatchObject({ status: "succeeded" });
    // HubSpot stops taking the sign-in. Its own row says so, and offers the way out.
    await createEmulatorWorkosClient().pipes.updateUserConnectedAccount({
      userId: identity.workosUserId,
      slug: HUBSPOT_PIPES_SLUG,
      organizationId: identity.workosOrganizationId,
      state: "needs_reauthorization",
    });
    await openIntegrations(page, identity);
    await state(gitlabRow, connectionStateMessages.connected);
    expect(await lastWorked()).toBe(last.completedAt);
    await state(hubspot, connectionStateMessages.signInExpired);
    await reconnect.waitFor({ state: "visible" });
  });

  // @journey connect.schedule > connect.schedule.trouble
  it("stops with a reason when its connection is removed, and goes on with another one", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { schedule: "hourly" });
    const { page, identity, gitlab, project } = world;
    await runDueSync(world);
    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });

    await openIntegrations(page, identity);
    const { manage, settings } = serviceRow(page, uiText(connectionMessages.name));
    await manage.click({ timeout: UI_TIMEOUT });
    await settings
      .getByRole("button", { name: uiText(connectionMessages.disconnect) })
      .click({ timeout: UI_TIMEOUT });
    const question = page.getByRole("alertdialog");
    await question.getByText(uiText(connectionMessages.disconnectBody, { count: 1 })).waitFor();
    await question
      .getByRole("button", { name: uiText(disconnectMessages.confirm, { service: "GitLab" }) })
      .click();
    await waitForDone(page, doneMarkMessages.disconnected);

    const writes = await gitlabWrites(gitlab);
    const reason =
      "The GitLab connection this sync uses was removed in Integrations. Choose another connection in the project's Sync settings.";
    expect(await runDueSync(world)).toMatchObject({ status: "failed", errorMessage: reason });
    expect(await gitlabWrites(gitlab)).toEqual(writes);
    await openSyncSettings(page, project);
    await newestSyncRun(page, syncMessages.runScheduled)
      .getByText(reason, { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    await page
      .getByText(uiText(syncMessages.errorGitLabConnectionRemovedNone), { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    expect(await syncNowButton(page).isDisabled()).toBe(true);

    await connectGitLab(page, identity, gitlab);
    await openSyncSettings(page, project);
    await chooseOption(
      page.getByRole("combobox", { name: uiText(syncMessages.gitlabConnectionLabel), exact: true }),
      uiText(syncMessages.gitlabConnectionDefault, { name: "Storefront repositories" }),
    );
    await chooseRepository(page, gitlab.projectPath);
    await saveSyncSettings(page);
    expect(await runDueSync(world)).toMatchObject({
      trigger: "scheduled",
      status: "succeeded",
      pulled: { uploaded: 0, skipped: 1 },
      written: 1,
    });
    // The same file and the same strings, so the approved text went out.
    expect(await readKeys(project.projectId)).toEqual(["signOut"]);
  });

  // @journey connect.schedule
  it("asks to save before a sync, and lets a translator look but not change", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { schedule: "hourly" });
    const { page, identity, project } = world;
    await runDueSync(world);
    await openSyncSettings(page, project);
    const hint = page.getByText(uiText(syncMessages.saveBeforeSync), { exact: true });
    await vi.waitFor(async () => expect(await syncNowButton(page).isEnabled()).toBe(true), SAVED);
    expect(await hint.count()).toBe(0);
    await chooseSchedule(page, "daily");
    await hint.waitFor({ state: "visible" });
    expect(await syncNowButton(page).isDisabled()).toBe(true);
    expect((await readContentSync(page, project)).sync!.schedule).toBe("hourly");
    await saveSyncSettings(page);
    await hint.waitFor({ state: "hidden" });
    expect(await syncNowButton(page).isEnabled()).toBe(true);
    const daily = await readContentSync(page, project);
    expect(daily.sync!.schedule).toBe("daily");
    expect(Date.parse(daily.sync!.nextRunAt!)).toBeGreaterThan(Date.now() + 23 * HOUR_MS);

    await signInMember(page, identity, "translator");
    await openSyncSettings(page, project);
    await page
      .locator('[data-slot="locked-note"]')
      .getByText(uiText(syncMessages.viewOnly))
      .waitFor({ state: "visible", timeout: UI_TIMEOUT });
    await newestSyncRun(page, syncMessages.runScheduled).waitFor({ state: "visible" });
    await (await nextRunLine(page, daily.sync!.nextRunAt!)).waitFor({ state: "visible" });
    // The settings show as plain text, with nothing to change them with.
    await page.getByText(uiText(syncMessages.scheduleDaily), { exact: true }).waitFor();
    expect(await scheduleField(page).count()).toBe(0);
    for (const label of [syncMessages.syncNow, saveFormMessages.saveChanges, syncMessages.remove]) {
      expect(await page.getByRole("button", { name: uiText(label), exact: true }).count()).toBe(0);
    }
    const refused = await Promise.all([
      page.request.post(contentSyncUrl(project, "/runs")),
      page.request.put(contentSyncUrl(project), {
        data: { ...daily.sync, schedule: "manual" },
      }),
      page.request.delete(contentSyncUrl(project)),
    ]);
    expect(refused.map((response) => response.status())).toEqual([403, 403, 403]);
    expect(await readContentSync(page, project)).toEqual(daily);
  });

  // @journey connect.schedule.remove
  it("keeps the files and translations of a sync that is removed, and never runs it again", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { schedule: "hourly" });
    const { page, gitlab, project } = world;
    await runDueSync(world);
    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    await runDueSync(world);
    const files = await readSourceFiles(project.projectId);
    const translations = await readTranslations(project.projectId);
    const repository = await readGitLabProject(gitlab);
    expect(repository.mergeRequests).toMatchObject([{ state: "opened" }]);

    await openSyncSettings(page, project);
    const removeButton = page.getByRole("button", {
      name: uiText(syncMessages.remove),
      exact: true,
    });
    const dialog = page.getByRole("alertdialog", { name: uiText(syncMessages.removeTitle) });
    await removeButton.click({ timeout: UI_TIMEOUT });
    await dialog
      .getByRole("button", { name: uiText(deleteDialogMessages.cancel), exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    expect((await readContentSync(page, project)).sync).not.toBeNull();

    await makeSyncDue(project);
    await removeButton.click();
    await dialog.getByText(uiText(syncMessages.removeDescription)).waitFor();
    await dialog
      .getByRole("button", { name: uiText(syncMessages.removeConfirm), exact: true })
      .click();
    await page.waitForURL((url) => url.pathname.endsWith(`/projects/${project.projectId}/sync`), {
      timeout: UI_TIMEOUT,
    });

    await commitToGitLab(gitlab, { "locales/en.json": '{\n  "signOut": "Sign out"\n}\n' });
    await runScheduledSyncs();
    expect(await readContentSync(page, project)).toMatchObject({ sync: null, runs: [] });
    expect(await readSourceFiles(project.projectId)).toEqual(files);
    expect(await readTranslations(project.projectId)).toEqual(translations);
    expect(translations.signOut).toMatchObject(approved("Se déconnecter"));
    expect((await readGitLabProject(gitlab)).mergeRequests).toEqual(repository.mergeRequests);
    await openFilesPage(page, project, syncedPath(gitlab, "en.json"));
  });
});
