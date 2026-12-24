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
// HL-1542: Crowdin jobs in the TMS tab, on the job page and in the editor, and what happens when
// Crowdin is down. Crowdin is docker/crowdin-mock-e2e: the app's changes are checked in the requests
// the mock received. Every test has its own workspace and Crowdin account, so an outage or a
// request log is never shared.
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { jobsGroupedListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-grouped-list.messages";
import { jobsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";
import { jobDetailAssigneeFieldMessages as assigneeMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-assignee-field.messages";
import { jobDetailTaskViewMessages as taskViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-task-view.messages";
import { nativeJobDueDateFieldMessages as dueDateMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-due-date-field.messages";
import { providerLiveJobDetailViewMessages as jobMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/provider-live-job-detail-view.messages";
import { projectFileCatMapperMessages } from "@/components/content-editor/project-file/project-file-content-editor-mapper.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  editorRow,
  isSave,
  openRow,
  rowText,
  skipEditorIntroduction,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { setCrowdinMode } from "../helpers/crowdin-glossary-fixture";
import {
  CROWDIN_TARGET_LANGUAGE,
  crowdinJobPath,
  crowdinWrites,
  provisionCrowdinJobsWorkspace,
  type CrowdinJobsWorkspace,
} from "../helpers/crowdin-jobs-fixture";
import { openPanel } from "../helpers/editor-actions";
import { expectToast } from "../helpers/job-page-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
/** A failed Crowdin read shows after the page's own retries, about seven seconds. */
const UI_TIMEOUT_MS = 45_000;
const RECEIVED = { timeout: 15_000, interval: 250 };
const SETTLED = { timeout: UI_TIMEOUT_MS, interval: 250 };
const CROWDIN = getTmsProviderBranding("crowdin").name;

async function openWorkspace() {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  return { page, workspace: await provisionCrowdinJobsWorkspace(admin) };
}

async function openJobsPage(page: Page, workspace: CrowdinJobsWorkspace) {
  await openPage(page, organizationPath(workspace.organizationSlug, "/jobs"), "page-jobs");
  await dismissUpdateAnnouncer(page);
}

async function openTab(page: Page, source: "native" | "tms") {
  const tab = page.getByRole("tab", { name: uiText(jobsGroupedListMessages[source]), exact: true });
  await tab.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  // A click before the page hydrates does nothing, so click until the tab is selected.
  await vi.waitFor(async () => {
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
    expect(await tab.getAttribute("aria-selected")).toBe("true");
  }, SETTLED);
}

async function shows(locator: Locator) {
  await locator.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The list row of a job: the smallest block that holds its title and its status. */
function jobRow(page: Page, title: string, status: string) {
  return page
    .locator("div")
    .filter({ has: page.getByText(title, { exact: true }) })
    .filter({ has: page.getByText(status, { exact: true }) })
    .last();
}

async function openJobPage(
  page: Page,
  workspace: CrowdinJobsWorkspace,
  task: { id: number; title: string },
) {
  await openPage(page, crowdinJobPath(workspace, task), "page-job-detail");
  await dismissUpdateAnnouncer(page);
  await shows(page.getByText(task.title, { exact: true }));
}

function assigneesButton(page: Page, names: readonly string[]) {
  return page.getByRole("button", {
    name: uiText(assigneeMessages.triggerAriaWithNames, { names: names.join(", ") }),
    exact: true,
  });
}

function dueDateButton(page: Page) {
  // The date follows the label in the name.
  return page.getByRole("button", { name: uiText(dueDateMessages.dueDateAriaLabel) });
}

/** Opens a job's editor from its page, and closes the questions of a first visit. */
async function openJobEditor(
  page: Page,
  workspace: CrowdinJobsWorkspace,
  task: { id: number; title: string },
) {
  await openJobPage(page, workspace, task);
  // The browser remembers the questions an earlier test closed.
  await page.evaluate(() => localStorage.clear());
  // A link drawn as a button: its role depends on the button component.
  await page
    .locator("a")
    .filter({ hasText: uiText(jobMessages.openEditor) })
    .click();
  await skipEditorIntroduction(page);
}

function commentBox(page: Page) {
  return page.getByPlaceholder(uiText(contentEditorEditorPanelMessages.commentPlaceholder), {
    exact: true,
  });
}

function addCommentButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(contentEditorEditorPanelMessages.addComment),
    exact: true,
  });
}

/** Saves an open row's text, and returns the server's answer. Only native projects save drafts. */
async function saveToCrowdin(page: Page, row: Locator) {
  const [response] = await Promise.all([
    page.waitForResponse((answer) => isSave(answer.request()), { timeout: UI_TIMEOUT_MS }),
    row
      .getByRole("button", {
        name: uiText(projectFileCatMapperMessages.saveToProvider),
        exact: true,
      })
      .click({ timeout: UI_TIMEOUT_MS }),
  ]);
  return response;
}

/** The day of a date and time, where this test and its browser run. */
function localDay(value: string) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type TaskPatch = { op: string; path: string; value: unknown }[];

describe("TMS jobs", () => {
  useE2eBrowser();

  // @journey connect.crowdin.jobs
  it(
    "lists Crowdin's jobs in the TMS tab only",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { translate, inReview } = workspace.tasks;
      await openJobsPage(page, workspace);

      await openTab(page, "tms");
      const running = jobRow(page, translate.title, uiText(jobsPageViewMessages.statusRunning));
      await shows(running);
      expect(
        await running
          .getByRole("img", { name: workspace.members.ana.username, exact: true })
          .count(),
      ).toBe(1);
      expect(await running.locator('[data-slot="due-chip"]').count(), "due date").toBe(1);

      const reviewing = jobRow(
        page,
        inReview.title,
        uiText(jobsPageViewMessages.statusWaitingForReview),
      );
      await shows(reviewing);
      expect(
        await reviewing
          .getByRole("img", { name: workspace.members.ben.username, exact: true })
          .count(),
      ).toBe(1);
      expect(await reviewing.locator('[data-slot="due-chip"]').count(), "no due date").toBe(0);
      expect(await page.getByText(workspace.nativeJobTitle, { exact: true }).count()).toBe(0);

      await openTab(page, "native");
      await shows(page.getByText(workspace.nativeJobTitle, { exact: true }));
      for (const { title } of Object.values(workspace.tasks)) {
        expect(await page.getByText(title, { exact: true }).count(), title).toBe(0);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.jobs
  it(
    "lists a Crowdin project's jobs on its Overview and its Jobs page",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { tasks } = workspace;
      const projectPath = crowdinJobPath(workspace, tasks.translate).replace(/\/jobs\/.*$/, "");
      for (const [path, testId] of [
        [projectPath, "page-project-overview"],
        [`${projectPath}/jobs`, "page-project-jobs"],
      ] as const) {
        await openPage(page, path, testId);
        for (const { title } of Object.values(tasks)) {
          await shows(page.getByText(title, { exact: true }));
        }
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.jobs
  it(
    "shows a Crowdin job's details and links to it in Crowdin",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { translate } = workspace.tasks;
      await openJobPage(page, workspace, translate);

      const detail = page.getByTestId("page-job-detail");
      await shows(detail.getByText(translate.description!));
      await shows(assigneesButton(page, [workspace.members.ana.fullName]));
      await shows(dueDateButton(page));
      await detail.getByRole("tab", { name: uiText(taskViewMessages.filesTab) }).click();
      await shows(detail.getByText(workspace.file.name));

      const link = page
        .locator("a")
        .filter({ hasText: uiText(jobMessages.openInProvider, { providerKind: CROWDIN }) });
      await shows(link);
      expect(await link.getAttribute("href")).toBe(
        `https://crowdin-mock.test/project/${workspace.project.id}/tasks/${translate.id}`,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.jobs
  it(
    "saves a new due date and assignee in Crowdin",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { translate } = workspace.tasks;
      const { ana, ben } = workspace.members;
      const patches = async () =>
        (await crowdinWrites(workspace, "PATCH", `/tasks/${translate.id}`)) as TaskPatch[];
      await openJobPage(page, workspace, translate);

      const before = await dueDateButton(page).innerText();
      await dueDateButton(page).click();
      const typedDate = page.getByRole("textbox", {
        name: uiText(dueDateMessages.dueDateAriaLabel),
        exact: true,
      });
      await typedDate.fill("2027-03-15");
      await typedDate.press("Enter");
      await waitForDone(page, doneMarkMessages.saved);
      expect(await patches()).toEqual([
        [{ op: "replace", path: "/deadline", value: expect.any(String) }],
      ]);
      expect(localDay((await patches())[0]![0]!.value as string)).toBe("2027-03-15");

      // Not Escape: the date field loses the focus while it saves.
      await openJobPage(page, workspace, translate);
      await assigneesButton(page, [ana.fullName]).click();
      await page.getByRole("option").filter({ hasText: ben.fullName }).click();
      await waitForDone(page, doneMarkMessages.saved);
      expect((await patches()).slice(1)).toEqual([
        [{ op: "replace", path: "/assignees", value: [{ id: ana.id }, { id: ben.id }] }],
      ]);

      await openJobPage(page, workspace, translate);
      await shows(assigneesButton(page, [ana.fullName, ben.fullName]));
      const after = await dueDateButton(page).innerText();
      expect(after).not.toBe(before);
      expect(after).toContain("15");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin
  it(
    "saves a translation and a comment from the editor in Crowdin",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { pay } = workspace.strings;
      const comment = `Is this a button? ${workspace.suffix}`;
      const translation = `Payer ${workspace.suffix}`;
      await openJobEditor(page, workspace, workspace.tasks.translate);
      const row = editorRow(page, pay.text);
      await openRow(row);

      await openPanel(page, "comments");
      await commentBox(page).fill(comment);
      await addCommentButton(page).click();
      await vi.waitFor(async () => {
        expect(await crowdinWrites(workspace, "POST", "/comments")).toEqual([
          expect.objectContaining({
            stringId: pay.id,
            targetLanguageId: CROWDIN_TARGET_LANGUAGE,
            text: comment,
            type: "comment",
          }),
        ]);
      }, RECEIVED);
      await shows(page.getByText(comment, { exact: true }));

      await typeTranslation(page, row, translation);
      expect((await saveToCrowdin(page, row)).status()).toBe(200);
      expect(await crowdinWrites(workspace, "POST", "/translations")).toEqual([
        expect.objectContaining({
          stringId: pay.id,
          languageId: CROWDIN_TARGET_LANGUAGE,
          text: translation,
        }),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.down
  it(
    "says TMS jobs failed to load when Crowdin is down, and still lists native jobs",
    async () => {
      const { page, workspace } = await openWorkspace();
      await setCrowdinMode(workspace.token, "fail");
      await openJobsPage(page, workspace);

      await openTab(page, "tms");
      await shows(page.getByText(uiText(jobsPageViewMessages.loadErrorTitle)));
      // go-svc writes this text, from Crowdin's answer.
      await shows(page.getByText(/^Crowdin: /));

      await openTab(page, "native");
      await shows(page.getByText(workspace.nativeJobTitle, { exact: true }));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.down
  it(
    "keeps unsaved text in the editor when Crowdin goes down, and saves it once it is back",
    async () => {
      const { page, workspace } = await openWorkspace();
      const { pay } = workspace.strings;
      const comment = `Which button? ${workspace.suffix}`;
      const translation = `Régler ${workspace.suffix}`;
      await openJobEditor(page, workspace, workspace.tasks.translate);
      const row = editorRow(page, pay.text);
      await openRow(row);
      await openPanel(page, "comments");
      await shows(commentBox(page));

      await setCrowdinMode(workspace.token, "fail");
      await typeTranslation(page, row, translation);
      const refused = await saveToCrowdin(page, row);
      expect(refused.status()).toBe(503);
      const { error, message } = (await refused.json()) as { error: string; message: string };
      expect(error).toBe("tms_provider_unavailable");
      await expectToast(page, message);
      expect(await rowText(row)).toBe(translation);

      await commentBox(page).fill(comment);
      await addCommentButton(page).click();
      await shows(page.getByRole("paragraph").filter({ hasText: message }));
      expect(await commentBox(page).inputValue()).toBe(comment);
      expect(await rowText(row)).toBe(translation);

      await setCrowdinMode(workspace.token, "normal");
      const refusedComments = (await crowdinWrites(workspace, "POST", "/comments")).length;
      await addCommentButton(page).click();
      await vi.waitFor(async () => {
        const received = await crowdinWrites(workspace, "POST", "/comments");
        expect(received.slice(refusedComments)).toEqual([
          expect.objectContaining({ stringId: pay.id, text: comment }),
        ]);
      }, RECEIVED);
      expect((await saveToCrowdin(page, row)).status()).toBe(200);
      expect((await crowdinWrites(workspace, "POST", "/translations")).at(-1)).toMatchObject({
        stringId: pay.id,
        languageId: CROWDIN_TARGET_LANGUAGE,
        text: translation,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.crowdin.jobs
  it(
    "shows an assignee who is no longer a member as unmatched",
    async () => {
      const { page, workspace } = await openWorkspace();
      await openJobPage(page, workspace, workspace.tasks.withLeaver);
      await shows(
        assigneesButton(page, [
          workspace.members.ana.fullName,
          uiText(assigneeMessages.unmatchedAssignee, { name: workspace.leaver.username }),
        ]),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
