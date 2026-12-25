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
 * HL-2023: files from Google Drive. A person connects their drive, an automation brings the files of
 * a folder into a project and has them translated, and the approved translations go back to Drive.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { workspaceAutomationTriggerMessages as triggerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-trigger-settings.messages";
import { googleDriveConnectionPanelMessages as connectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive-connection-panel.messages";
import { googleDriveFolderManagementMessages as folderMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/google-drive-folder-management.messages";
import { contentEditorGoogleDrivePushButtonMessages as pushMessages } from "@/components/content-editor/page/content-editor-google-drive-push-button.messages";
import { db, schema } from "@/lib/database/client";
import { GOOGLE_EXPORT_MIME } from "@/lib/google-drive/constants";
import { runHistoryMessages } from "@/packages/automations/following-runs/run-history.messages";
import { runStatusBadgeMessages } from "@/packages/automations/following-runs/run-status-badge.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseFormMenuItem,
  formButton,
  openAutomation,
  openRunHistoryRow,
  readAutomation,
  readAutomationRuns,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  changeDriveFile,
  checkDriveForChanges,
  connectGoogleDrive,
  deleteDriveFile,
  driveFile,
  driveFolder,
  driveJson,
  driveRow,
  GOOGLE_MIME,
  openDriveSettings,
  readDrive,
  readDriveContent,
  readDriveSync,
  readDriveToken,
  renewDriveToken,
  seedDriveAutomation,
  seedDriveConnection,
  setDriveMode,
  type DriveAccount,
} from "../helpers/google-drive-fixture";
import {
  approveButton,
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readSavedTranslations, readTranslationJobs } from "../helpers/job-page-fixture";
import { allowInSignInWindow, openIntegrations } from "../helpers/pipes-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { wordFile } from "../helpers/word-file";

const TEST_TIMEOUT_MS = 300_000;
const UI_WAIT = { timeout: 30_000 };

async function readFolders(organizationId: string) {
  return db
    .select({
      folderId: schema.googleDriveFolders.folderId,
      pathLabel: schema.googleDriveFolders.pathLabel,
    })
    .from(schema.googleDriveFolders)
    .where(eq(schema.googleDriveFolders.organizationId, organizationId));
}

describe("Google Drive files", () => {
  useE2eBrowser();

  // @journey files.drive.connect
  it(
    "connects a drive, adds a folder and a single file, and disconnects",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Drive E2E");
      const campaigns = driveFolder("Campaigns");
      const spring = driveFolder("Spring", campaigns);
      const letter = driveJson("letter.json", { title: "Dear reader" }, spring);
      const archive = driveFile("photos.zip", "application/zip", "zip", spring);
      const account: DriveAccount = {
        id: randomUUID(),
        files: [campaigns, spring, letter, archive],
      };

      await openIntegrations(page, identity);
      await connectGoogleDrive(page, identity, account);
      const row = await openDriveSettings(page, identity);
      const expand = (name: string) =>
        row
          .getByRole("button", { name: uiText(folderMessages.expandFolder, { name }), exact: true })
          .click(UI_WAIT);
      const item = (name: string) => row.getByRole("checkbox", { name, exact: true });
      await expand("My Drive");
      await expand("Campaigns");
      await expand("Spring");

      // A file that can't be translated is listed, but can't be chosen.
      await item("photos.zip").waitFor({ state: "visible", ...UI_WAIT });
      expect(await item("photos.zip").isDisabled()).toBe(true);
      const add = row.getByRole("button", { name: uiText(folderMessages.addFolders), exact: true });
      await item("letter.json").click();
      await add.click();
      await page.getByText(uiText(folderMessages.addDone, { count: 1 })).waitFor(UI_WAIT);
      expect(await readFolders(project.organizationId)).toEqual([
        { folderId: letter.id, pathLabel: "My Drive/Campaigns/Spring/letter.json" },
      ]);

      await row
        .getByRole("button", { name: uiText(connectionMessages.disconnect), exact: true })
        .click();
      await driveRow(page).connect.waitFor({ state: "visible", ...UI_WAIT });
      expect(await readDriveToken(identity)).toMatchObject({
        active: false,
        error: "not_installed",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.drive.automation > files.drive.import
  it(
    "imports a watched folder from the template, translates it, and says what it left out",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Drive E2E", {
        targetLocales: ["fr-FR", "de-DE"],
      });
      const campaigns = driveFolder("Campaigns");
      const spring = driveFolder("Spring", campaigns);
      const greeting = `Welcome to the harbour ${randomUUID().slice(0, 8)}`;
      const account: DriveAccount = {
        id: randomUUID(),
        files: [
          campaigns,
          spring,
          driveJson("web.json", { greeting }, campaigns),
          driveFile(
            "Brochure",
            GOOGLE_MIME.document,
            await wordFile([{ text: "Sail with us this spring" }]),
            spring,
          ),
          driveFile(
            "Prices.docx",
            GOOGLE_EXPORT_MIME.docx,
            await wordFile([{ text: "Children travel free" }]),
            spring,
          ),
          driveFile("photos.zip", "application/zip", "zip", campaigns),
          {
            ...driveFile("huge.json", "application/json", "{}", campaigns),
            size: 101 * 1024 * 1024,
          },
        ],
      };
      await openIntegrations(page, identity);
      await connectGoogleDrive(page, identity, account);
      const row = await openDriveSettings(page, identity);
      await row
        .getByRole("button", {
          name: uiText(folderMessages.expandFolder, { name: "My Drive" }),
          exact: true,
        })
        .click(UI_WAIT);
      await row.getByRole("checkbox", { name: "Campaigns", exact: true }).click(UI_WAIT);
      await row
        .getByRole("button", { name: uiText(folderMessages.addFolders), exact: true })
        .click();
      await page.getByText(uiText(folderMessages.addDone, { count: 1 })).waitFor(UI_WAIT);

      const automationId = await createFromTemplate(page, project, "Campaigns");
      expect(await readAutomation(automationId)).toMatchObject({
        status: "active",
        triggerConfig: { mode: "google_drive" },
        toolConfig: { googleDrive: { enabled: true, workosUserId: identity.workosUserId } },
      });

      await checkDriveForChanges();
      const run = await waitForAutomationRuns(automationId, 1);
      expect(run).toMatchObject({
        status: "succeeded",
        triggerSource: "google_drive",
        output: {
          importGoogleDriveFiles: { imported: 3, skipped: 2, failed: 0, jobsCreated: 3 },
        },
      });
      await waitForTranslationJobs(project.projectId, 3);
      const expected = ["Children travel free", "Sail with us this spring", greeting];
      for (const locale of ["fr-FR", "de-DE"]) {
        const saved = await readSavedTranslations(project.projectId, locale);
        expect(saved.map(({ text }) => text).toSorted((a, b) => a.localeCompare(b))).toEqual(
          expected.map((text) => `[${locale}] ${text}`),
        );
      }
      const sync = await readDriveSync(automationId);
      expect(Object.values(sync).map(({ sourcePath }) => sourcePath)).toEqual([
        `google-drive/${campaigns.id}/Spring/Brochure.docx`,
        `google-drive/${campaigns.id}/Spring/Prices.docx`,
        `google-drive/${campaigns.id}/web.json`,
      ]);

      // The run says which files it left out, so nobody waits for them.
      const details = await openRunDetails(
        page,
        project,
        automationId,
        uiText(runStatusBadgeMessages.runStatusSucceeded),
      );
      await details.getByText("photos.zip", { exact: true }).first().waitFor(UI_WAIT);
      await details.getByText("huge.json", { exact: true }).first().waitFor(UI_WAIT);

      // Nothing changed in the drive, so the next check does nothing.
      await checkDriveForChanges();
      expect(await readAutomationRuns(automationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.drive.push > files.drive.changes
  it(
    "pushes approved translations from the editor, and translates only what changed afterwards",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Drive E2E");
      const campaigns = driveFolder("Campaigns");
      const web = driveJson("web.json", { title: "Set sail", closing: "See you" }, campaigns);
      const other = driveJson("other.json", { note: "Bring a coat" }, campaigns);
      const account: DriveAccount = { id: randomUUID(), files: [campaigns, web, other] };
      const folderId = await seedDriveConnection(project, identity, account, campaigns);
      const automation = await seedDriveAutomation(project, identity, folderId);
      const sourcePath = `google-drive/${campaigns.id}/web.json`;

      await checkDriveForChanges();
      await waitForAutomationRuns(automation.id, 1);
      await waitForTranslationJobs(project.projectId, 2);

      await openContentEditor(page, project, sourcePath);
      const push = page.getByRole("button", {
        name: uiText(pushMessages.pushButton),
        exact: true,
      });
      await approveTranslation(editorRow(page, "Set sail"));
      await approveTranslation(editorRow(page, "See you"));
      await vi.waitFor(async () => {
        const saved = await readTranslations(project.projectId);
        expect([saved.title?.status, saved.closing?.status]).toEqual(["approved", "approved"]);
      }, UI_WAIT);
      await push.click({ timeout: 60_000 });
      // Only the open file is ticked.
      await page
        .getByRole("dialog")
        .getByRole("button", { name: uiText(pushMessages.pushSelectedFiles, { count: 1 }) })
        .click(UI_WAIT);
      await page.waitForURL(new RegExp(`/automations/${automation.id}`), { timeout: 60_000 });
      const pushRun = await waitForAutomationRuns(automation.id, 2);
      expect(pushRun).toMatchObject({
        status: "succeeded",
        output: { pushGoogleDriveTranslations: { pushed: 1, failed: 0 } },
      });
      const translatedPath = "My Drive/Campaigns/fr-FR/web.json";
      const afterPush = await readDrive(account);
      expect(Object.keys(afterPush).filter((path) => path.includes("fr-FR"))).toEqual([
        "My Drive/Campaigns/fr-FR",
        translatedPath,
      ]);
      const translated = afterPush[translatedPath]!;
      const readTranslated = async () =>
        JSON.parse((await readDriveContent(account, translated.id)).toString("utf8"));
      expect(await readTranslated()).toEqual({
        title: "[fr-FR] Set sail",
        closing: "[fr-FR] See you",
      });

      // The pushed file is not a new source file.
      await checkDriveForChanges();
      expect(await readAutomationRuns(automation.id)).toHaveLength(2);

      await changeDriveFile(account, {
        id: web.id,
        content: JSON.stringify({
          title: "Set sail today",
          closing: "See you",
          extra: "Bring a friend",
        }),
      });
      await checkDriveForChanges();
      expect(await waitForAutomationRuns(automation.id, 3)).toMatchObject({
        status: "succeeded",
        output: { importGoogleDriveFiles: { imported: 1, skipped: 1, jobsCreated: 1 } },
      });
      await waitForTranslationJobs(project.projectId, 3);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          // The AI leaves a translation that exists. A person decides if it still fits.
          title: { text: "[fr-FR] Set sail", status: "needs_review" },
          extra: { text: "[fr-FR] Bring a friend", status: "needs_review" },
          closing: { text: "[fr-FR] See you", status: "approved" },
        });
      }, UI_WAIT);

      // The next push updates the file it made before.
      await openContentEditor(page, project, sourcePath);
      const reworded = editorRow(page, "Set sail today");
      await typeTranslation(page, reworded, "Prenez la mer aujourd'hui");
      await approveButton(reworded).click(UI_WAIT);
      await approveTranslation(editorRow(page, "Bring a friend"));
      await vi.waitFor(async () => {
        const saved = await readTranslations(project.projectId);
        expect([saved.title?.status, saved.extra?.status]).toEqual(["approved", "approved"]);
      }, UI_WAIT);
      await pushFile(page, project, automation.id, sourcePath);
      await waitForAutomationRuns(automation.id, 4);
      expect((await readDrive(account))[translatedPath]?.id).toBe(translated.id);
      expect(await readTranslated()).toEqual({
        title: "Prenez la mer aujourd'hui",
        closing: "[fr-FR] See you",
        extra: "[fr-FR] Bring a friend",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.drive.access
  it(
    "says when access to the drive is gone, once a day, and carries on after a new connection",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Drive E2E");
      const campaigns = driveFolder("Campaigns");
      const web = driveJson("web.json", { title: "Set sail" }, campaigns);
      const account: DriveAccount = { id: randomUUID(), files: [campaigns, web] };
      const folderId = await seedDriveConnection(project, identity, account, campaigns);
      const automation = await seedDriveAutomation(project, identity, folderId);

      // During an outage at Google nothing starts: the next check finds the file.
      await setDriveMode(account, "fail");
      await checkDriveForChanges();
      expect(await readAutomationRuns(automation.id)).toEqual([]);

      await setDriveMode(account, "revoked");
      await checkDriveForChanges();
      expect(await waitForAutomationRuns(automation.id, 1)).toMatchObject({ status: "failed" });
      await checkDriveForChanges();
      expect(await readAutomationRuns(automation.id)).toHaveLength(1);
      const details = await openRunDetails(
        page,
        project,
        automation.id,
        uiText(runStatusBadgeMessages.runStatusFailed),
      );
      await details
        .getByText("Reconnect Google Drive in Integrations, then try again.")
        .first()
        .waitFor(UI_WAIT);

      const row = await openDriveSettings(page, identity);
      await row
        .getByRole("button", { name: uiText(connectionMessages.disconnect), exact: true })
        .click();
      const { connect, manage } = driveRow(page);
      await allowInSignInWindow(page, connect);
      await manage.waitFor({ state: "visible", ...UI_WAIT });
      await setDriveMode(account, "normal");
      await renewDriveToken(identity, account);

      await checkDriveForChanges();
      expect(await waitForAutomationRuns(automation.id, 2)).toMatchObject({
        status: "succeeded",
        output: { importGoogleDriveFiles: { imported: 1 } },
      });
      await waitForTranslationJobs(project.projectId, 1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.drive.moves
  it(
    "keeps translations with a file that is renamed, and copes with files in the trash",
    async () => {
      const page = getE2ePage();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Drive E2E");
      const campaigns = driveFolder("Campaigns");
      const web = driveJson("web.json", { title: "Set sail" }, campaigns);
      const twin = driveJson("web.json", { offer: "Half price" }, campaigns);
      const account: DriveAccount = { id: randomUUID(), files: [campaigns, web, twin] };
      const folderId = await seedDriveConnection(project, identity, account, campaigns);
      const automation = await seedDriveAutomation(project, identity, folderId);

      // Drive allows two files with one name in a folder. Both arrive.
      await checkDriveForChanges();
      await waitForAutomationRuns(automation.id, 1);
      await waitForTranslationJobs(project.projectId, 2);
      expect(await readTranslations(project.projectId)).toMatchObject({
        title: { text: "[fr-FR] Set sail" },
        offer: { text: "[fr-FR] Half price" },
      });
      const before = await readDriveSync(automation.id);
      expect(before[web.id]!.sourcePath).not.toBe(before[twin.id]!.sourcePath);

      const translations = schema.projectTranslations;
      await db
        .update(translations)
        .set({ status: "approved" })
        .where(eq(translations.projectId, project.projectId));
      const sourcePath = before[web.id]!.sourcePath;
      await pushFile(page, project, automation.id, sourcePath);
      expect(await waitForAutomationRuns(automation.id, 2)).toMatchObject({
        output: { pushGoogleDriveTranslations: { pushed: 1 } },
      });

      // Someone puts the translated file in the trash: the next push writes it again.
      const translatedId = (await readDriveSync(automation.id))[web.id]!.translatedFileIds[
        "fr-FR"
      ]!;
      await changeDriveFile(account, { id: translatedId, trashed: true });
      await pushFile(page, project, automation.id, sourcePath);
      expect(await waitForAutomationRuns(automation.id, 3)).toMatchObject({
        output: { pushGoogleDriveTranslations: { pushed: 1 } },
      });
      const drive = Object.values(await readDrive(account));
      const again = (await readDriveSync(automation.id))[web.id]!.translatedFileIds["fr-FR"]!;
      expect(again).not.toBe(translatedId);
      expect(drive.find(({ id }) => id === again)).toMatchObject({ trashed: false });

      // Renamed and changed: the same project file, and its approved string stays.
      await changeDriveFile(account, {
        id: web.id,
        name: "homepage.json",
        content: JSON.stringify({ title: "Set sail", closing: "See you" }),
      });
      await checkDriveForChanges();
      expect(await waitForAutomationRuns(automation.id, 4)).toMatchObject({
        output: { importGoogleDriveFiles: { imported: 1, skipped: 1 } },
      });
      await waitForTranslationJobs(project.projectId, 3);
      expect((await readDriveSync(automation.id))[web.id]!.sourcePath).toBe(sourcePath);
      expect(await readTranslations(project.projectId)).toMatchObject({
        title: { text: "[fr-FR] Set sail", status: "approved" },
        closing: { text: "[fr-FR] See you", status: "needs_review" },
      });

      // The source file goes: its strings stay, and a push says why it can't go back.
      await deleteDriveFile(account, web.id);
      await checkDriveForChanges();
      await waitForAutomationRuns(automation.id, 5);
      expect((await readTranslations(project.projectId)).title?.status).toBe("approved");
      await pushFile(page, project, automation.id, sourcePath);
      expect(await waitForAutomationRuns(automation.id, 6)).toMatchObject({
        status: "failed",
        output: {
          pushGoogleDriveTranslations: {
            failedFiles: [{ locales: [{ code: "source_file_missing_in_google_drive" }] }],
          },
        },
      });

      // The watched folder itself goes: one run fails and names it.
      await changeDriveFile(account, { id: campaigns.id, trashed: true });
      await checkDriveForChanges();
      expect(await waitForAutomationRuns(automation.id, 7)).toMatchObject({
        status: "failed",
        output: {
          importGoogleDriveFiles: {
            failedFiles: [{ name: "Campaigns", reason: "missing_in_google_drive" }],
          },
        },
      });
      await checkDriveForChanges();
      expect(await readAutomationRuns(automation.id)).toHaveLength(7);
    },
    TEST_TIMEOUT_MS,
  );
});

/** Waits until the project has exactly this many AI translation jobs and each of them succeeded. */
async function waitForTranslationJobs(projectId: string, count: number) {
  await vi.waitFor(async () => {
    const jobs = await readTranslationJobs(projectId);
    expect(jobs.map(({ status }) => status)).toEqual(
      Array.from({ length: count }, () => "succeeded"),
    );
  }, BACKGROUND_WORK);
}

/** Starts the run that the editor's Push to Google Drive button starts, for one file. */
async function pushFile(
  page: Page,
  project: { organizationSlug: string },
  automationId: string,
  sourcePath: string,
) {
  const response = await page.request.post(
    e2eUrl(`/api/orgs/${project.organizationSlug}/automations/${automationId}/runs`),
    {
      data: {
        idempotencyKey: `push_approved:${automationId}:${randomUUID()}`,
        inputSnapshot: { operation: "push_approved", sourcePaths: [sourcePath] },
      },
    },
  );
  expect(response.ok(), await response.text()).toBe(true);
}

/** Opens the automation's page and the details of its newest failed or finished run. */
async function openRunDetails(
  page: Page,
  project: { organizationSlug: string },
  automationId: string,
  status: string,
) {
  await openAutomation(page, project.organizationSlug, automationId);
  const row = await openRunHistoryRow(page, {
    status,
    trigger: uiText(runHistoryMessages.triggerSourceGoogleDrive),
  });
  await row.click();
  return page.locator("dd");
}

/** Makes an automation from the Google Drive template that watches one connected folder. */
async function createFromTemplate(
  page: Page,
  project: { organizationSlug: string; projectName: string },
  folder: string,
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      "/automations/new?template=translate-google-drive-files",
    ),
    "page-automation-new",
  );
  await waitForSettledPage(page);
  await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
  await chooseFormMenuItem(
    page,
    uiText(triggerMessages.scheduled),
    uiText(triggerMessages.googleDrive),
  );
  await page.getByRole("checkbox", { name: folder, exact: true }).click(UI_WAIT);
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}
