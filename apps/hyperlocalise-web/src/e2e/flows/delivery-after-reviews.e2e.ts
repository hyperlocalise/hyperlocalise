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
 * A project that delivers only after two reviews: an approved translation stays out of downloads
 * until two different people have finished a review task on it.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { downloadTranslationsDialogMessages as dialogMessages } from "@/packages/files/downloading-files/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { projectContentEditorBehaviorMessages as settingsMessages } from "@/packages/projects/setting-editor-behavior/editor-behavior-settings.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { openJobPage, readStatuses, seedJobChain } from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { markDone } from "../helpers/person-task-fixture";
import { chooseFileAction, openFilesPage, readPlaywrightDownload } from "../helpers/project-files";
import { createApiKey, uploadSourceFile, waitForStrings } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const SAVED = { timeout: 30_000, interval: 250 };
const UI_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
/** Three people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;
const TARGET_LOCALE = "fr-FR";

/** Chooses, on the project's settings page, to deliver after two reviews. */
async function deliverAfterTwoReviews(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
  const setting = page.getByRole("combobox", {
    name: uiText(settingsMessages.deliveryLabel),
    exact: true,
  });
  await setting.click();
  // Not exact: the option also names what a translation needs.
  await page.getByRole("option", { name: uiText(settingsMessages.deliveryTwoReviews) }).click();
  await waitForDone(page, doneMarkMessages.saved);
}

/** Downloads the file in French from the Files page, whose dialog says what the project delivers. */
async function downloadFrench(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await openFilesPage(page, project, sourcePath);
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.download);
  const dialog = page.getByRole("dialog", { name: uiText(dialogMessages.title) });
  await dialog
    .getByText(uiText(dialogMessages.deliveryHint))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  // The project decides, so there is nothing to choose.
  expect(
    await dialog.getByRole("combobox", { name: uiText(dialogMessages.stringsLabel) }).count(),
  ).toBe(0);

  const download = page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS });
  await dialog.getByRole("button", { name: uiText(dialogMessages.download), exact: true }).click();
  return JSON.parse((await readPlaywrightDownload(await download)).toString("utf8"));
}

describe("delivering after reviews", () => {
  useE2eBrowser();

  // @journey deliver.file.reviews
  it(
    "keeps an approved translation out of downloads until two people have reviewed it",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Delivery reviews E2E");
      const ana = await addTeammate(identity, project.organizationId, "reviewer", {
        firstName: "Ana",
        lastName: "Review",
      });
      const ben = await addTeammate(identity, project.organizationId, "reviewer", {
        firstName: "Ben",
        lastName: "Review",
      });

      const { secret } = await createApiKey(page, identity);
      const source = { dose: "Take one tablet a day" };
      const translated = { dose: "Prenez un comprimé par jour" };
      const sourcePath = `locales/leaflet-${randomUUID().slice(0, 8)}.json`;
      await uploadSourceFile(secret, project.projectId, sourcePath, JSON.stringify(source));
      const [string] = await waitForStrings(secret, project.projectId, sourcePath, 1);
      await db.insert(schema.projectTranslations).values({
        organizationId: project.organizationId,
        projectId: project.projectId,
        translationKeyId: string!.id,
        targetLocale: TARGET_LOCALE,
        text: translated.dose,
        status: "approved",
        reviewedAt: new Date(),
      });
      await deliverAfterTwoReviews(page, project);
      const backToAdmin = async () => {
        await page.context().clearCookies();
        await loginAsIdentity(page, identity);
      };

      // The post-edit comes first in the chain, and is no review.
      const [edit, first, second] = (await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: [string!.id],
        steps: [
          {
            kind: "task",
            status: "waiting_for_review",
            ownerUserId: project.userId,
            title: "Post-edit",
          },
          { kind: "task", status: "queued", ownerUserId: ana.userId, title: "First review" },
          { kind: "task", status: "queued", ownerUserId: ben.userId, title: "Second review" },
        ],
      })) as [string, string, string];
      const finish = async (jobId: string, next?: string) => {
        await openJobPage(page, project, jobId);
        await markDone(page);
        await expect.poll(() => readStatuses([jobId]), SAVED).toEqual(["succeeded"]);
        if (!next) return;
        // The next step opens with the job changes, which run every minute.
        await runCron("job-change-events");
        await expect.poll(() => readStatuses([next]), SAVED).toEqual(["waiting_for_review"]);
      };

      await finish(edit, first);
      expect(await downloadFrench(page, project, sourcePath)).toEqual(source);

      await switchTo(page, ana);
      await finish(first, second);
      await backToAdmin();
      expect(await downloadFrench(page, project, sourcePath)).toEqual(source);

      await switchTo(page, ben);
      await finish(second);
      await backToAdmin();
      expect(await downloadFrench(page, project, sourcePath)).toEqual(translated);
    },
    TEST_TIMEOUT_MS,
  );
});
