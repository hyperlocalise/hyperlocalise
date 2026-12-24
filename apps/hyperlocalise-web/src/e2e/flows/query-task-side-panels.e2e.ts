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
 * HL-2034: queries and tasks are changed in the panel beside them, and the list a person came from
 * follows. Queries and tasks open on their own page, with the panel at its side; the Inbox is the
 * one list that keeps its rows beside the open item. What each field of a query does by itself is
 * in query-workflow.e2e.ts, and of a task in job-page.e2e.ts.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { issueDetailPanelMessages as panel } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-panel.messages";
import { issueExternalLinkRowMessages as linkMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-external-link-row.messages";
import { issueRelationshipKindMessages as kinds } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-kind.messages";
import { jobsGroupedListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-grouped-list.messages";
import { issueDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/[issueId]/_components/issue-detail-page-content.messages";
import { issueSheetSharedMessages as shared } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-shared.messages";
import { jobDetailAssigneeFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-assignee-field.messages";
import { nativeJobDueDateFieldMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/native-job-due-date-field.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { e2eUrl, organizationPath } from "../constants";
import { loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import { openSecondBrowser, REFUSED_STATUSES } from "../helpers/access-fixture";
import { inboxRow, openInbox, readNotice } from "../helpers/inbox-fixture";
import { expectToast, openJobPage, readJob } from "../helpers/job-page-fixture";
import { chooseOption, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { openJobsList } from "../helpers/jobs-bulk-fixture";
import { createTeam, moveToTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  openTaskFromInbox,
  requestAs,
  seedPersonTasks,
} from "../helpers/person-task-fixture";
import {
  addQuery,
  assigneeButton,
  assigneeOption,
  assignQuery,
  expectLink,
  expectListed,
  linkGroup,
  linkQuery,
  openQueriesPage,
  openQuery,
  queryField,
  readLinks,
  readQuery,
  saveQuery,
  setQueryField,
  signInWithProject,
  type Query,
} from "../helpers/query-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const SAVED = { timeout: 15_000, interval: 250 };

/** Opens a query from the open Queries page, as a click on its row does. */
async function openFromList(page: Page, query: Query) {
  await page.getByTestId("page-issues").getByRole("link").filter({ hasText: query.title }).click();
  await page.getByTestId("page-issue-detail").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Waits until this query is the open one, by the title that can be edited there. */
async function expectOpen(page: Page, query: Query) {
  const title = page.getByRole("textbox", { name: uiText(panel.fieldTitle), exact: true });
  await expect.poll(() => title.inputValue(), { timeout: UI_TIMEOUT_MS }).toBe(query.title);
}

/** Waits until a field of the open query shows this value. */
async function expectField(page: Page, field: Parameters<typeof queryField>[1], value: string) {
  await queryField(page, field)
    .filter({ hasText: value })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The assignee control in the only listed row of the Queries page. */
function rowAssignee(page: Page, person: Teammate) {
  return page.getByTestId("page-issues").getByRole("button", {
    name: new RegExp(`${uiText(issueAssigneePickerMessages.triggerAria)}: ${person.displayName}`),
  });
}

/** The page outside the workspace that a query points to, as saved. */
async function readExternalLink(issueId: string) {
  const issues = schema.issueSheetIssues;
  const [row] = await db
    .select({ url: issues.linkUrl, label: issues.linkLabel })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row;
}

/** Fills in the open form of the query's outside link and saves it. */
async function fillLink(page: Page, url: string, name?: string) {
  await page.getByRole("textbox", { name: uiText(linkMessages.url), exact: true }).fill(url);
  if (name !== undefined) {
    await page.getByRole("textbox", { name: uiText(linkMessages.label), exact: true }).fill(name);
  }
  await page
    .getByRole("dialog")
    .getByRole("button", { name: uiText(linkMessages.save), exact: true })
    .click();
}

describe("the side panels of queries and tasks", () => {
  useE2eBrowser();

  // @journey query.work.panel
  it(
    "change a query opened from a filtered list, which then leaves that list and joins another",
    async () => {
      const { page, project, add } = await signInWithProject();
      const translator = await add("translator", "Tessa");
      // Added before the list opens: the app keeps the people it has loaded for 30 seconds.
      const reviewer = await add("reviewer", "Rhea");
      const changed = await addQuery(project, { title: "Checkout total is cut off" });
      const other = await addQuery(project, { title: "Welcome line is too long" });
      const all = [changed, other];
      const list = (filter: string) =>
        organizationPath(project.organizationSlug, `/issues?${filter}`);

      await openQueriesPage(page, list("status=open"));
      await expectListed(page, all, all);
      await openFromList(page, changed);
      await setQueryField(page, panel.fieldPriority, "P0");
      await assignQuery(page, translator);
      await setQueryField(page, panel.fieldStatus, uiText(shared.statusInProgress));
      expect(await readQuery(changed.id)).toMatchObject({
        status: "in_progress",
        priority: "P0",
        assigneeUserId: translator.userId,
      });

      // The same query is open after a reload, with what was saved.
      const address = page.url();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectField(page, panel.fieldStatus, uiText(shared.statusInProgress));
      await expectField(page, panel.fieldPriority, "P0");
      expect(page.url()).toBe(address);

      // Back on the list of open queries it is gone, and it is in the list it now belongs to.
      await page.goBack();
      await expectListed(page, all, [other]);
      expect(new URL(page.url()).searchParams.get("status")).toBe("open");
      await openQueriesPage(page, list("status=in_progress&priority=P0"));
      await expectListed(page, all, [changed]);
      await rowAssignee(page, translator).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Opened from there, a change that leaves the query in the list shows on its row at once.
      await openFromList(page, changed);
      await assignQuery(page, reviewer);
      await page.goBack();
      await rowAssignee(page, reviewer).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await rowAssignee(page, translator).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.link
  it(
    "link a query to a page outside and to another query, which shows the relation too",
    async () => {
      const { page, project } = await signInWithProject();
      const query = await addQuery(project, { title: "Price is unclear" });
      const related = await addQuery(project, { title: "Currency is missing" });
      const outside = (name: string) => page.getByRole("link", { name, exact: true });

      await openQuery(page, project, query);
      await page.getByRole("button", { name: uiText(linkMessages.add), exact: true }).click();
      await fillLink(page, "mailto:pricing@example.com", "Price list");
      await page
        .getByText(uiText(linkMessages.urlInvalid), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readExternalLink(query.id)).toEqual({ url: null, label: null });
      // An address without https:// is completed.
      const added = await saveQuery(page, () => fillLink(page, "example.com/prices"));
      expect(added.status()).toBe(200);
      expect(await readExternalLink(query.id)).toEqual({
        url: "https://example.com/prices",
        label: "Price list",
      });

      expect((await linkQuery(page, kinds.related, related)).ok()).toBe(true);
      await expectLink(page, kinds.related, related);
      expect(await readLinks([query, related])).toHaveLength(1);

      // The other query shows the relation, and its row leads back to the first.
      await linkGroup(page, kinds.related).getByRole("link").click();
      await expectOpen(page, related);
      await expectLink(page, kinds.related, query);
      expect(await outside("Price list").count()).toBe(0);

      await openQuery(page, project, query);
      expect(await outside("Price list").getAttribute("href")).toBe("https://example.com/prices");
      await page.getByRole("button", { name: uiText(linkMessages.edit), exact: true }).click();
      const removed = await saveQuery(page, () =>
        page
          .getByRole("dialog")
          .getByRole("button", { name: uiText(linkMessages.remove), exact: true })
          .click(),
      );
      expect(removed.status()).toBe(200);
      await outside("Price list").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readExternalLink(query.id)).toEqual({ url: null, label: null });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.panel
  it(
    "show two people each other's changes to the same query without a reload",
    async () => {
      const { page, project, add } = await signInWithProject();
      const reviewer = await add("reviewer", "Rhea");
      const query = await addQuery(project, { title: "Tone of the welcome text" });
      const second = await openSecondBrowser(page);
      try {
        await loginAsIdentity(second.page, reviewer.identity);
        await openQuery(page, project, query);
        await openQuery(second.page, project, query);

        await setQueryField(page, panel.fieldPriority, "P1");
        await expectField(second.page, panel.fieldPriority, "P1");
        await setQueryField(second.page, panel.fieldStatus, uiText(shared.statusInProgress));
        await expectField(page, panel.fieldStatus, uiText(shared.statusInProgress));
        // Neither change undid the other.
        expect(await readQuery(query.id)).toMatchObject({ status: "in_progress", priority: "P1" });
        await expectField(page, panel.fieldPriority, "P1");
      } finally {
        await second.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.panel
  it(
    "keep the old value and say so when a change is not saved",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Tessa");
      const leaving = await add("translator", "Lars");
      const query = await addQuery(project, { title: "Button label is too long" });
      await openQuery(page, project, query);
      await assignQuery(page, translator);
      const before = await readQuery(query.id);

      // The connection drops while the change is sent.
      const isQuery = (url: URL) => /\/issue-sheet\/[^/]+$/.test(url.pathname);
      await page.route(isQuery, (route) =>
        route.request().method() === "PATCH" ? route.abort() : route.fallback(),
      );
      await chooseOption(page, queryField(page, panel.fieldStatus), uiText(shared.statusResolved));
      await expectToast(page, uiText(panel.updateFailed));
      await expectField(page, panel.fieldStatus, uiText(shared.statusOpen));
      expect(await readQuery(query.id)).toEqual(before);
      await page.unroute(isQuery);

      // Someone still in the open list of people has just left the project's team.
      await assigneeButton(page).click();
      const option = assigneeOption(page, leaving);
      await option.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await moveToTeam(leaving.userId, await createTeam(project.organizationId, "Another team"));
      const refused = await saveQuery(page, () => option.click());
      expect(refused.status()).toBe(400);
      const refusal = (await refused.json()) as { error: string; message: string };
      expect(refusal.error).toBe("assignee_not_assignable");
      await expectToast(page, refusal.message);
      await assigneeButton(page)
        .filter({ hasText: translator.displayName })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readQuery(query.id)).toEqual(before);

      // The same change works once nothing is in its way.
      await setQueryField(page, panel.fieldStatus, uiText(shared.statusResolved));
      expect(await readQuery(query.id)).toMatchObject({ status: "resolved", resolved: true });

      // Someone deletes the query while it is open: the page says so, without a reload.
      const path = `/projects/${project.projectId}/issue-sheet/${query.id}`;
      expect((await requestAs(admin, "DELETE", path)).status).toBeLessThan(300);
      await page
        .getByText(uiText(issueDetailPageContentMessages.notFound), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await queryField(page, panel.fieldStatus).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.jobs.panel
  it(
    "give a task from the jobs list a new date and person, who finds it in their Inbox",
    async () => {
      const { page, project, add } = await signInWithProject();
      const first = await add("translator", "Farid");
      const second = await add("translator", "Sonja");
      const member = await add("member", "Mona");
      const [task] = await seedPersonTasks(project, project.userId, [
        {
          title: `Post-edit the checkout ${project.projectId.slice(-6)}`,
          ownerUserId: first.userId,
        },
      ]);
      await announceChanges([task!]);

      await openJobsList(page, project.organizationSlug);
      const select = page.getByRole("checkbox", {
        name: uiText(jobsGroupedListMessages.selectJobAria, { name: task!.title }),
        exact: true,
      });
      await select.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The only task of the workspace, so the only due date a row can show.
      const dueChip = page.getByTestId("page-jobs").locator('[data-slot="due-chip"]');
      expect(await dueChip.count()).toBe(0);
      await page
        .getByTestId("page-jobs")
        .getByRole("link")
        .filter({ hasText: task!.title })
        .click();
      await page
        .getByTestId("page-job-detail")
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const label = uiText(nativeJobDueDateFieldMessages.dueDateAriaLabel);
      await page.getByRole("button", { name: label }).click({ timeout: UI_TIMEOUT_MS });
      const day = new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString().slice(0, 10);
      const typed = page.getByRole("textbox", { name: label, exact: true });
      await typed.fill(day);
      await typed.press("Enter");
      await waitForDone(page, doneMarkMessages.saved);
      await page
        .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
        .click({ timeout: UI_TIMEOUT_MS });
      await assigneeOption(page, second).click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        const { dueAt, ownerUserId } = await readJob(task!.id);
        expect(ownerUserId).toBe(second.userId);
        // The end of that day in the browser's time zone.
        expect(Math.abs(dueAt!.getTime() - Date.parse(`${day}T12:00:00Z`))).toBeLessThan(
          36 * 60 * 60_000,
        );
      }, SAVED);

      // The same task after a reload, and its date on the row of the list behind it.
      await page.reload({ waitUntil: "domcontentloaded" });
      await page
        .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
        .filter({ hasText: second.displayName })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.goBack();
      await dueChip.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await announceChanges([task!]);
      await switchTo(page, second);
      await openTaskFromInbox(page, project, task!, {
        typeLabel: "jobAssignedType",
        button: "startTask",
      });

      // Someone who does not work on tasks reads who has it, and has nothing to change it with.
      await switchTo(page, member);
      await openJobPage(page, project, task!.id);
      await page
        .getByTestId("page-job-detail")
        .getByText(second.displayName)
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const saved = await readJob(task!.id);
      for (const name of [label, uiText(issueAssigneePickerMessages.triggerAria)]) {
        expect(await page.getByRole("button", { name }).count(), name).toBe(0);
      }
      const job = e2eUrl(`/api/orgs/${project.organizationSlug}/jobs/${task!.id}`);
      for (const data of [{ dueAt: null }, { ownerWorkosUserId: first.identity.workosUserId }]) {
        const refused = await page.request.patch(job, { data });
        expect(REFUSED_STATUSES).toContain(refused.status());
      }
      expect(await readJob(task!.id)).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.inbox.panel
  it(
    "stay beside the Inbox list, through the next notification and a reload",
    async () => {
      const { page, project, add } = await signInWithProject();
      const reader = await add("translator", "Rita");
      const assigned = { assigneeUserId: reader.userId };
      const older = await addQuery(project, { title: "Plural of the unit", ...assigned });
      const newer = await addQuery(project, { title: "Menu label is ambiguous", ...assigned });
      const status = page.getByRole("button", {
        name: new RegExp(`^${uiText(panel.fieldStatus)}: `),
      });
      const openNotice = async (query: Query) => {
        await inboxRow(page, query.title).click();
        const { id } = await readNotice(reader.userId, query.title);
        await page.waitForURL((url) => url.pathname.endsWith(`/notifications/${id}`), {
          timeout: UI_TIMEOUT_MS,
        });
        await expectOpen(page, query);
      };
      const changeStatus = async (query: Query, value: string) => {
        // The Inbox opens a query with its properties folded away.
        const unfold = page.getByRole("button", { name: uiText(panel.expandSidebar), exact: true });
        if (await unfold.isVisible()) await unfold.click();
        const response = await saveQuery(page, () => chooseOption(page, status, value));
        expect(response.status()).toBe(200);
        await status.filter({ hasText: value }).waitFor({ state: "visible" });
      };

      await switchTo(page, reader);
      await openInbox(page, project.organizationSlug);
      await openNotice(newer);
      await changeStatus(newer, uiText(shared.statusInProgress));
      await openNotice(older);
      await changeStatus(older, uiText(shared.statusResolved));

      // A reload opens the same item, and both rows are still beside it.
      const address = page.url();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectOpen(page, older);
      expect(page.url()).toBe(address);
      for (const query of [older, newer]) {
        await inboxRow(page, query.title).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      await status
        .filter({ hasText: uiText(shared.statusResolved) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readQuery(newer.id)).status).toBe("in_progress");
      expect((await readQuery(older.id)).status).toBe("resolved");
    },
    TEST_TIMEOUT_MS,
  );
});
