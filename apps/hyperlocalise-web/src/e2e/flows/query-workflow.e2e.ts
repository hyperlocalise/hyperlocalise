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
 * A query from open to done: who gets it, what it is linked to, who hears about it, how it is found
 * in the workspace, and who cannot see or change it. Comments are in
 * issue-comment-mentions.e2e.ts.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueBulkActionBarMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-bulk-action-bar.messages";
import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { issueCommentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-comment.messages";
import { issueDetailPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-panel.messages";
import { issueDuplicateBannerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-duplicate-banner.messages";
import { issueRelationshipKindMessages as kinds } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-kind.messages";
import { issueRelationshipPickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-picker.messages";
import { issueRelationshipRowsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-rows.messages";
import { issueWatchControlMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-watch-control.messages";
import { issueGroupedListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-grouped-list.messages";
import { issueListFiltersBarMessages as filters } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-list-filters-bar.messages";
import { issuesActionsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/issues/_components/issues-actions.messages";
import { issueDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/[issueId]/_components/issue-detail-page-content.messages";
import { issueSheetImportMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-import-menu.messages";
import { issueSheetSharedMessages as shared } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-shared.messages";

import { savedViewsMessages } from "@/components/saved-views/saved-views.messages";
import { viewToolbarMessages as viewMessages } from "@/components/ui/view-toolbar.messages";

import { e2eUrl, organizationPath } from "../constants";
import { loginAsIdentity, openPage, useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { openSecondBrowser, shareProjectWithPerson } from "../helpers/access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam, moveToTeam, setProjectTeam } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  assignQuery,
  assigneeButton,
  assigneeOption,
  expectActivity,
  expectLink,
  expectListed,
  expectNoLinks,
  expectQueryNotices,
  filterQueries,
  linkGroup,
  linkQuery,
  openLinkPicker,
  openProjectQueries,
  openQueriesPage,
  openQuery,
  queryField,
  queryPath,
  readActivityTypes,
  readLinks,
  readQuery,
  readWatchers,
  saveQuery,
  searchLinks,
  searchQueries,
  setQueryField,
  signInWithProject,
  unlinkQuery,
  type Query,
} from "../helpers/query-fixture";
import {
  chooseViewOption,
  pickViewIcon,
  savedView,
  saveViewButton,
  viewForm,
} from "../helpers/saved-views";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { selectionBar } from "../helpers/selection-bar";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const UI_TIMEOUT_MS = 30_000;
const VISIBLE = { state: "visible", timeout: UI_TIMEOUT_MS } as const;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;

/** Opens someone's session next to the admin's. */
async function signInBeside(page: Page, person: Teammate) {
  const second = await openSecondBrowser(page);
  await loginAsIdentity(second.page, person.identity);
  return second;
}

function issueSheetPath(project: NativeProjectFixture, suffix = "") {
  return `/projects/${project.projectId}/issue-sheet${suffix}`;
}

/** Selects queries on the Queries page and returns the bar that changes them together. */
async function selectQueries(page: Page, queries: readonly Query[]) {
  for (const { title } of queries) {
    await page
      .getByRole("checkbox", {
        name: uiText(issueGroupedListMessages.rowSelectAria, { title }),
        exact: true,
      })
      .check();
  }
  const bar = selectionBar(page, queries.length);
  await bar.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return bar;
}

async function expectNoAccess(page: Page, path: string) {
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page
    .getByText(uiText(issueDetailPageContentMessages.notFound), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Checks that the open query shows its content and nothing that changes it. */
async function expectReadOnlyQuery(page: Page, query: Query) {
  const content = page.getByTestId("page-issue-detail");
  // The page also has the title as an h1 that only screen readers get.
  await content
    .getByRole("heading", { name: query.title, exact: true, level: 2 })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await content.getByRole("combobox").count()).toBe(0);
  for (const field of [
    issueDetailPanelMessages.fieldStatus,
    issueDetailPanelMessages.fieldPriority,
    issueDetailPanelMessages.fieldType,
  ]) {
    expect(await queryField(page, field).count(), uiText(field)).toBe(0);
  }
  expect(await assigneeButton(page).count()).toBe(0);
  for (const message of [
    issueDetailPanelMessages.queryActions,
    issueRelationshipPickerMessages.addButton,
    issueRelationshipRowsMessages.remove,
  ]) {
    const button = content.getByRole("button", { name: uiText(message), exact: true });
    expect(await button.count(), uiText(message)).toBe(0);
  }
}

describe("query workflow", () => {
  useE2eBrowser();

  // @journey query.work
  it(
    "is edited, given to someone and resolved, and tells the right person each time",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Tessa");
      const query = await addQuery(project, { title: "Checkout total is cut off" });

      await openQuery(page, project, query);
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(shared.statusInProgress),
      );
      await assignQuery(page, translator);
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldType,
        uiText(shared.issueTypeSourceMistake),
      );
      // Priorities have no message: the app shows P0, P1 and P2 as they are stored.
      await setQueryField(page, issueDetailPanelMessages.fieldPriority, "P1");

      expect(await readQuery(query.id)).toEqual({
        status: "in_progress",
        issueType: "source_mistake",
        assigneeUserId: translator.userId,
        priority: "P1",
        resolved: false,
      });
      // The new assignee is told, and the admin who did all this is not.
      await expectQueryNotices(query, [["assigned", translator]]);

      await openQuery(page, project, query);
      for (const [field, value] of [
        [issueDetailPanelMessages.fieldStatus, uiText(shared.statusInProgress)],
        [issueDetailPanelMessages.fieldType, uiText(shared.issueTypeSourceMistake)],
        [issueDetailPanelMessages.fieldPriority, "P1"],
      ] as const) {
        await queryField(page, field)
          .filter({ hasText: value })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      await assigneeButton(page)
        .filter({ hasText: translator.displayName })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectActivity(page, issueCommentMessages.statusChanged, {
        actor: admin.displayName,
        previousStatus: uiText(shared.statusOpen),
        nextStatus: uiText(shared.statusInProgress),
      });
      await expectActivity(page, issueCommentMessages.assignedTo, {
        actor: admin.displayName,
        assignee: translator.displayName,
      });
      await expectActivity(page, issueCommentMessages.issueTypeChanged, {
        actor: admin.displayName,
        previousIssueType: uiText(shared.issueTypeGeneralQuestion),
        nextIssueType: uiText(shared.issueTypeSourceMistake),
      });
      await expectActivity(page, issueCommentMessages.prioritySet, {
        actor: admin.displayName,
        nextPriority: "P1",
      });
      expect(await readActivityTypes(query.id)).toEqual(
        expect.arrayContaining([
          "issue_created",
          "status_changed",
          "assignee_changed",
          "issue_type_changed",
          "priority_changed",
        ]),
      );

      // The assignee finishes it, and the person who reported it hears so.
      await switchTo(page, translator);
      await openQuery(page, project, query);
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(shared.statusResolved),
      );
      await expectActivity(page, issueCommentMessages.statusChanged, {
        actor: translator.displayName,
        previousStatus: uiText(shared.statusInProgress),
        nextStatus: uiText(shared.statusResolved),
      });
      expect(await readQuery(query.id)).toMatchObject({ status: "resolved", resolved: true });
      await expectQueryNotices(query, [
        ["assigned", translator],
        ["status_changed", admin],
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work
  it(
    "tells the old and the new assignee when it moves, and nobody who takes it themselves",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const first = await add("translator", "Farid");
      const second = await add("reviewer", "Sonja");
      const query = await addQuery(project, { title: "Menu label is ambiguous" });

      await openQuery(page, project, query);
      await assignQuery(page, first);
      await assignQuery(page, second);
      expect((await readQuery(query.id)).assigneeUserId).toBe(second.userId);
      await expectQueryNotices(query, [
        ["assigned", first],
        ["assignee_changed", first],
        ["assigned", second],
      ]);

      const own = await addQuery(project, { title: "Button label is too long" });
      await openQuery(page, project, own);
      const response = await saveQuery(page, async () => {
        await assigneeButton(page).click();
        await assigneeOption(page, admin).click();
      });
      expect(response.status()).toBe(200);
      expect((await readQuery(own.id)).assigneeUserId).toBe(admin.userId);
      await expectQueryNotices(own, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.link
  it(
    "shows a blocking and a duplicate link from both queries, until either side removes it",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const cause = await addQuery(project, { title: "Source text is missing" });
      const effect = await addQuery(project, { title: "Translation is empty" });
      const copy = await addQuery(project, { title: "No source text here" });
      const queries = [cause, effect, copy];

      await openQuery(page, project, cause);
      expect((await linkQuery(page, kinds.blocks, effect)).ok()).toBe(true);
      await expectLink(page, kinds.blocks, effect);
      await expectActivity(page, issueCommentMessages.relationshipAddedBlocks, {
        actor: admin.displayName,
        relatedIssue: effect.title,
      });

      await openQuery(page, project, copy);
      expect((await linkQuery(page, kinds.duplicateOf, cause)).ok()).toBe(true);
      await expectLink(page, kinds.duplicateOf, cause);
      await page
        .getByText(uiText(issueDuplicateBannerMessages.description, { title: cause.title }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readLinks(queries)).toEqual(
        [
          `${cause.title} blocks ${effect.title}`,
          `${copy.title} duplicate_of ${cause.title}`,
        ].toSorted(),
      );

      // The other side of each link.
      await openQuery(page, project, cause);
      await expectLink(page, kinds.blocks, effect);
      await expectLink(page, kinds.duplicates, copy);
      await openQuery(page, project, effect);
      await expectLink(page, kinds.blockedBy, cause);

      // Removed from the blocked query, and from the duplicate. Each one's activity names the other.
      await unlinkQuery(page, kinds.blockedBy);
      await expectActivity(page, issueCommentMessages.relationshipRemovedBlockedBy, {
        actor: admin.displayName,
        relatedIssue: cause.title,
      });
      expect(await readLinks(queries)).toEqual([`${copy.title} duplicate_of ${cause.title}`]);
      await openQuery(page, project, copy);
      await unlinkQuery(page, kinds.duplicateOf);
      await expectActivity(page, issueCommentMessages.relationshipRemovedDuplicateOf, {
        actor: admin.displayName,
        relatedIssue: cause.title,
      });
      expect(await readLinks(queries)).toEqual([]);

      for (const query of queries) {
        await openQuery(page, project, query);
        await expectNoLinks(page);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.link
  it(
    "refuses a link that would make a circle",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const first = await addQuery(project, { title: "Glossary term is undecided" });
      const second = await addQuery(project, { title: "Headline needs the term" });
      const third = await addQuery(project, { title: "Banner needs the headline" });
      const original = await addQuery(project, { title: "Date format is wrong" });
      const copy = await addQuery(project, { title: "Wrong dates in emails" });
      const queries = [first, second, third, original, copy];
      const link = async (from: Query, kind: string, to: Query) => {
        const { status } = await requestAs(
          admin,
          "POST",
          issueSheetPath(project, `/${from.id}/relationships`),
          { relatedIssueId: to.id, kind },
        );
        expect(status).toBeLessThan(300);
      };
      await link(first, "blocks", second);
      await link(second, "blocks", third);
      await link(copy, "duplicate_of", original);
      const before = await readLinks(queries);
      expect(before).toHaveLength(3);

      // Straight back, and round through a query in between. go-svc writes both refusals, so the
      // app has no message for them.
      const blockingCircle = "This would create a circular blocking relationship";
      await openQuery(page, project, second);
      expect((await linkQuery(page, kinds.blocks, first)).status()).toBe(400);
      await expectFailure(page, blockingCircle);
      await openQuery(page, project, third);
      expect((await linkQuery(page, kinds.blocks, first)).status()).toBe(400);
      await expectFailure(page, blockingCircle);
      expect(await linkGroup(page, kinds.blocks).count()).toBe(0);

      await openQuery(page, project, original);
      expect((await linkQuery(page, kinds.duplicateOf, copy)).status()).toBe(400);
      await expectFailure(page, "This would create a circular duplicate chain");
      expect(await linkGroup(page, kinds.duplicateOf).count()).toBe(0);

      expect(await readLinks(queries)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.watch
  it(
    "tells the people who watch it about the next change, and stops when they unwatch",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const watcher = await add("reviewer", "Wanda");
      const bystander = await add("reviewer", "Boris");
      const query = await addQuery(project, { title: "Tone is too formal" });
      // The person who reports a query watches it from the start.
      expect(await readWatchers(query.id)).toEqual([admin.userId]);

      const subscribe = page.getByRole("button", {
        name: uiText(issueWatchControlMessages.subscribe),
        exact: true,
      });
      const unsubscribe = page.getByRole("button", {
        name: uiText(issueWatchControlMessages.unsubscribe),
        exact: true,
      });
      // The admin changes the status while the watcher stays on the page.
      const setStatus = async (status: string) => {
        const answer = await requestAs(admin, "PATCH", issueSheetPath(project, `/${query.id}`), {
          status,
        });
        expect(answer.status).toBe(200);
      };

      // Someone who only looked at the query is not a watcher.
      await switchTo(page, bystander);
      await openQuery(page, project, query);
      await subscribe.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await switchTo(page, watcher);
      await openQuery(page, project, query);
      expect((await saveQuery(page, () => subscribe.click())).ok()).toBe(true);
      await unsubscribe.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readWatchers(query.id)).toEqual([admin.userId, watcher.userId].toSorted());

      await setStatus("in_progress");
      await expectQueryNotices(query, [["status_changed", watcher]]);

      expect((await saveQuery(page, () => unsubscribe.click())).ok()).toBe(true);
      await subscribe.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readWatchers(query.id)).toEqual([admin.userId]);

      // Another status: the same one within five minutes is not announced again anyway.
      await setStatus("resolved");
      await expectQueryNotices(query, [["status_changed", watcher]]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.find
  it(
    "is found in the workspace by search and filters, also from a copied link",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const reader = await add("translator", "Lena");
      const otherProject = await provisionNativeProjectFixture(
        admin.identity,
        "Second queries E2E",
      );
      const wanted = {
        status: "in_progress",
        issueType: "source_mistake",
        priority: "P1",
      } as const;
      // Each one misses the wanted query in one way.
      const match = await addQuery(project, { ...wanted, title: "Checkout total is cut off" });
      const otherText = await addQuery(project, { ...wanted, title: "Welcome line is too long" });
      const otherStatus = await addQuery(project, {
        ...wanted,
        title: "Checkout button is unclear",
        status: "open",
      });
      const otherType = await addQuery(project, {
        ...wanted,
        title: "Checkout heading has a typo",
        issueType: "general_question",
      });
      const otherPriority = await addQuery(project, {
        ...wanted,
        title: "Checkout footer looks odd",
        priority: "P2",
      });
      const elsewhere = await addQuery(otherProject, {
        ...wanted,
        title: "Checkout address is wrong",
      });
      const done = await addQuery(project, {
        ...wanted,
        title: "Checkout link is broken",
        status: "resolved",
      });
      const all = [match, otherText, otherStatus, otherType, otherPriority, elsewhere, done];

      // The link has caught up before the next filter is picked.
      const expectParam = (name: string, value: string) =>
        vi.waitFor(() => expect(new URL(page.url()).searchParams.get(name)).toBe(value), {
          timeout: UI_TIMEOUT_MS,
        });

      await openQueriesPage(page, organizationPath(project.organizationSlug, "/issues"));
      await expectListed(
        page,
        all,
        all.filter((query) => query !== done),
      );

      await searchQueries(page, "Checkout");
      await expectParam("search", "Checkout");
      await expectListed(page, all, [match, otherStatus, otherType, otherPriority, elsewhere]);
      await filterQueries(page, filters.statusLabel, uiText(filters.statusInProgress));
      await expectParam("status", "in_progress");
      await expectListed(page, all, [match, otherType, otherPriority, elsewhere]);
      await filterQueries(page, filters.typeLabel, uiText(filters.typeSourceMistake));
      await expectParam("issueType", "source_mistake");
      await expectListed(page, all, [match, otherPriority, elsewhere]);
      await filterQueries(page, filters.priorityLabel, "P1");
      await expectParam("priority", "P1");
      await expectListed(page, all, [match, elsewhere]);
      await filterQueries(page, filters.projectLabel, project.projectName);
      await expectParam("projectId", project.projectId);
      await expectListed(page, all, [match]);

      // Someone else opens the copied link and sees the same list, with the search filled in.
      const second = await signInBeside(page, reader);
      try {
        await openQueriesPage(second.page, page.url());
        await expectListed(second.page, all, [match]);
        const searchBox = second.page
          .getByTestId("page-issues")
          .getByRole("searchbox", { name: uiText(filters.searchLabel), exact: true });
        expect(await searchBox.inputValue()).toBe("Checkout");
      } finally {
        await second.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.find > query.work.find.save > query.work.find.save.change > query.work.find.save.own > query.work.find.save.project
  it(
    "is found again with a saved view, which only its owner sees",
    async () => {
      const { page, project, add } = await signInWithProject();
      const teammate = await add("translator", "Noor");
      const urgent = await addQuery(project, { title: "Cart total is wrong", priority: "P0" });
      const typo = await addQuery(project, {
        title: "Menu has a typo",
        priority: "P0",
        issueType: "source_mistake",
      });
      const later = await addQuery(project, { title: "Footer looks odd", priority: "P2" });
      const all = [urgent, typo, later];
      const workspaceQueries = organizationPath(project.organizationSlug, "/issues");

      await openQueriesPage(page, workspaceQueries);
      await expectListed(page, all, all);
      expect(await saveViewButton(page).count()).toBe(0);

      // The form comes first, and the filters are chosen while it is open.
      await page.getByRole("button", { name: uiText(viewMessages.newView), exact: true }).click();
      const newView = viewForm(page);
      await newView.name.fill("Urgent");
      await newView.description.fill("What must ship today");
      await pickViewIcon(page, { icon: "fire", color: "Rose" });
      expect(await newView.create.isDisabled()).toBe(true);
      await filterQueries(page, filters.priorityLabel, "P0");
      await expectListed(page, all, [urgent, typo]);
      await newView.create.click();
      await newView.form.waitFor({ ...VISIBLE, state: "hidden" });
      await savedView(page, "Urgent", { open: true }).waitFor(VISIBLE);

      // A built-in view takes its filters off, and a reload still has it.
      await page.getByRole("button", { name: uiText(filters.viewAllOpen), exact: true }).click();
      await expectListed(page, all, all);
      await openQueriesPage(page, workspaceQueries);
      await savedView(page, "Urgent").click();
      await expectListed(page, all, [urgent, typo]);

      // Changed filters can go back into the view.
      await filterQueries(page, filters.typeLabel, uiText(filters.typeSourceMistake));
      await expectListed(page, all, [typo]);
      await page
        .getByRole("button", { name: uiText(viewMessages.updateNamedView, { name: "Urgent" }) })
        .click();
      await waitForDone(page, doneMarkMessages.updated);

      // The icon and the description come back from the server with the view.
      await openQueriesPage(page, workspaceQueries);
      await chooseViewOption(page, "Urgent", viewMessages.editView);
      const edit = viewForm(page, "Urgent");
      await expectListed(page, all, [typo]);
      expect(await edit.description.inputValue()).toBe("What must ship today");
      await edit.form.locator('[data-color="rose"]').waitFor(VISIBLE);
      await edit.name.fill("Urgent typos");
      await edit.save.click();
      await edit.form.waitFor({ ...VISIBLE, state: "hidden" });
      await openQueriesPage(page, workspaceQueries);
      await savedView(page, "Urgent typos").click();
      await expectListed(page, all, [typo]);

      const second = await signInBeside(page, teammate);
      try {
        await openQueriesPage(second.page, workspaceQueries);
        await expectListed(second.page, all, all);
        expect(await savedView(second.page, "Urgent typos").count()).toBe(0);
      } finally {
        await second.close();
      }

      const inProject = await openProjectQueries(page, project);
      await savedView(page, "Urgent typos").click();
      await inProject.getByText(typo.title).first().waitFor(VISIBLE);
      await inProject
        .getByText(later.title)
        .first()
        .waitFor({ ...VISIBLE, state: "hidden" });

      await chooseViewOption(page, "Urgent typos", viewMessages.deleteView);
      await savedView(page, "Urgent typos").waitFor({ ...VISIBLE, state: "hidden" });
      await page
        .getByRole("button", { name: uiText(savedViewsMessages.undo), exact: true })
        .click();
      await savedView(page, "Urgent typos").waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.many
  it(
    "is given away and resolved together with others",
    async () => {
      const { page, project, add } = await signInWithProject();
      const translator = await add("translator", "Mira");
      const chosen = [
        await addQuery(project, { title: "Invoice title is unclear" }),
        await addQuery(project, { title: "Refund text is outdated", status: "in_progress" }),
        await addQuery(project, { title: "Receipt date is wrong" }),
      ];
      const untouched = await addQuery(project, { title: "Shipping note is too long" });
      const all = [...chosen, untouched];
      const before = await readQuery(untouched.id);

      await openQueriesPage(page, organizationPath(project.organizationSlug, "/issues"));
      await expectListed(page, all, all);

      const assignBar = await selectQueries(page, chosen);
      const assigned = await saveQuery(page, async () => {
        // The button also names who has them now, which is nobody.
        await assignBar
          .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
          .click();
        await assigneeOption(page, translator).click();
      });
      expect(assigned.status()).toBe(200);
      for (const query of chosen) {
        expect((await readQuery(query.id)).assigneeUserId).toBe(translator.userId);
        await expectQueryNotices(query, [["assigned", translator]]);
      }

      await assignBar.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const statusBar = await selectQueries(page, chosen);
      const resolved = await saveQuery(page, async () => {
        await statusBar
          .getByRole("button", { name: uiText(issueBulkActionBarMessages.setStatus), exact: true })
          .click();
        await page
          .getByRole("menuitem", { name: uiText(shared.statusResolved), exact: true })
          .click();
      });
      expect(resolved.status()).toBe(200);
      for (const query of chosen) {
        expect(await readQuery(query.id)).toMatchObject({
          status: "resolved",
          resolved: true,
          assigneeUserId: translator.userId,
        });
        await expectQueryNotices(query, [
          ["assigned", translator],
          ["status_changed", translator],
        ]);
      }

      // Resolved queries leave the open list, and the one that was not selected stays as it was.
      await expectListed(page, all, [untouched]);
      expect(await readQuery(untouched.id)).toEqual(before);
      await expectQueryNotices(untouched, []);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.roles
  it(
    "stays hidden from someone outside the project, who cannot be given it",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const insider = await add("translator", "Ines");
      const outsider = await add("translator", "Otto");
      const hiddenProject = await provisionNativeProjectFixture(
        admin.identity,
        "Hidden queries E2E",
      );
      const privateTeam = await createTeam(project.organizationId, "Private queries team");
      await setProjectTeam(hiddenProject.projectId, privateTeam);
      await moveToTeam(insider.userId, privateTeam);
      const hidden = await addQuery(hiddenProject, { title: "Launch name is secret" });
      const open = await addQuery(project, { title: "Launch date is missing" });
      const otherOpen = await addQuery(project, { title: "Launch page has a typo" });

      await openQuery(page, hiddenProject, hidden);
      await assigneeButton(page).click();
      await assigneeOption(page, insider).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await assigneeOption(page, outsider).count()).toBe(0);

      const alone = await requestAs(
        admin,
        "PATCH",
        issueSheetPath(hiddenProject, `/${hidden.id}`),
        { assigneeUserId: outsider.userId },
      );
      expect(alone).toMatchObject({ status: 400, body: { error: "assignee_not_assignable" } });
      const together = await requestAs(admin, "POST", "/issues/bulk-actions", {
        action: "assign",
        assigneeUserId: outsider.userId,
        issues: [{ issueId: hidden.id, projectId: hiddenProject.projectId }],
      });
      expect(together).toMatchObject({
        status: 200,
        body: {
          bulkAction: {
            succeeded: 0,
            failed: 1,
            results: [{ error: { code: "assignee_not_assignable" } }],
          },
        },
      });
      expect((await readQuery(hidden.id)).assigneeUserId).toBeNull();
      await expectQueryNotices(hidden, []);

      await switchTo(page, outsider);
      const { organizationSlug } = project;
      const all = [hidden, open, otherOpen];
      await openQueriesPage(page, organizationPath(organizationSlug, "/issues"));
      await expectListed(page, all, [open, otherOpen]);

      await openQuery(page, project, open);
      const picker = await openLinkPicker(page);
      await searchLinks(page, picker, "Launch");
      await picker
        .getByRole("option")
        .filter({ hasText: otherOpen.title })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await picker.getByRole("option").filter({ hasText: hidden.title }).count()).toBe(0);
      // Nor can they link to it when they know its ID.
      const linked = await requestAs(
        outsider,
        "POST",
        issueSheetPath(project, `/${open.id}/relationships`),
        { relatedIssueId: hidden.id, kind: "blocks" },
      );
      expect(linked.status).toBe(404);
      expect(await readLinks(all)).toEqual([]);

      await expectNoAccess(page, queryPath(hiddenProject, hidden));
      await expectNoAccess(page, organizationPath(organizationSlug, `/issues/${hidden.id}`));
      for (const path of [
        issueSheetPath(hiddenProject),
        issueSheetPath(hiddenProject, `/${hidden.id}`),
        `/issue-sheet/${hidden.id}`,
      ]) {
        expect((await requestAs(outsider, "GET", path)).status, path).toBe(404);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.roles
  it(
    "opens for someone the project is shared with, who changes only what the share allows",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Gita");
      const viewer = await add("translator", "Vera");
      const sharedProject = await provisionNativeProjectFixture(
        admin.identity,
        "Shared queries E2E",
      );
      const { organizationSlug } = project;
      await setProjectTeam(
        sharedProject.projectId,
        await createTeam(project.organizationId, "Shared queries team"),
      );
      const authorization = `Bearer ${await emulatorAccessToken(admin.identity)}`;
      for (const [person, role] of [
        [translator, "translator"],
        [viewer, "viewer"],
      ] as const) {
        await shareProjectWithPerson(authorization, organizationSlug, {
          projectId: sharedProject.projectId,
          workosUserId: person.identity.workosUserId,
          locales: [],
          role,
        });
      }
      const query = await addQuery(sharedProject, { title: "Pricing term is unclear" });
      const other = await addQuery(sharedProject, { title: "Pricing table is cut off" });
      const all = [query, other];

      await openQuery(page, sharedProject, query);
      await assignQuery(page, translator);
      await expectQueryNotices(query, [["assigned", translator]]);

      // The notice, the list, the search for links and both of the query's pages show it to them.
      await switchTo(page, translator);
      const unread = await requestAs(translator, "GET", "/notifications/unread-count");
      expect(unread).toMatchObject({ status: 200, body: { unreadCount: 1 } });
      await openQueriesPage(page, organizationPath(organizationSlug, "/issues"));
      await expectListed(page, all, all);
      await openPage(
        page,
        organizationPath(organizationSlug, `/issues/${query.id}`),
        "page-issue-detail",
      );
      await openQuery(page, sharedProject, query);
      expect((await linkQuery(page, kinds.blocks, other)).ok()).toBe(true);
      await expectLink(page, kinds.blocks, other);
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(shared.statusResolved),
      );
      const after = await readQuery(query.id);
      expect(after).toMatchObject({ status: "resolved", resolved: true });

      // Shared for reading only, their workspace role does not let them change it.
      await switchTo(page, viewer);
      await openQuery(page, sharedProject, query);
      await expectLink(page, kinds.blocks, other);
      await expectReadOnlyQuery(page, query);
      const refused = await requestAs(
        viewer,
        "PATCH",
        issueSheetPath(sharedProject, `/${query.id}`),
        { status: "open" },
      );
      expect(refused).toMatchObject({ status: 403, body: { error: "forbidden" } });
      expect(await readQuery(query.id)).toEqual(after);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.roles
  it(
    "cannot be changed by a member, who can only read it",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const member = await add("member", "Milo");
      const query = await addQuery(project, { title: "Error text is misleading" });
      const other = await addQuery(project, { title: "Help link is outdated" });
      const path = issueSheetPath(project, `/${query.id}`);
      const linked = await requestAs(admin, "POST", `${path}/relationships`, {
        relatedIssueId: other.id,
        kind: "blocks",
      });
      expect(linked.status).toBeLessThan(300);
      const relationships = (await requestAs(admin, "GET", `${path}/relationships`)).body
        .relationships as { id: string }[];
      const before = await readQuery(query.id);

      await switchTo(page, member);
      await openQueriesPage(page, organizationPath(project.organizationSlug, "/issues"));
      await expectListed(page, [query, other], [query, other]);
      const list = page.getByTestId("page-issues");
      expect(await list.getByRole("checkbox").count()).toBe(0);
      for (const message of [issuesActionsMessages.issue, issueSheetImportMenuMessages.import]) {
        expect(await list.getByRole("button", { name: uiText(message), exact: true }).count()).toBe(
          0,
        );
      }
      // A row is a button too, and its name ends with the assignee's.
      const listAssignees = list.getByRole("button", {
        name: new RegExp(`^${uiText(issueAssigneePickerMessages.triggerAria)}`),
      });
      expect(await listAssignees.count()).toBe(2);
      for (const assignee of await listAssignees.all()) {
        expect(await assignee.isDisabled()).toBe(true);
      }
      await openQuery(page, project, query);
      await expectLink(page, kinds.blocks, other);
      await expectReadOnlyQuery(page, query);

      const target = { issueId: query.id, projectId: project.projectId };
      const attempts: [Parameters<typeof requestAs>[1], string, unknown?][] = [
        ["PATCH", path, { status: "resolved" }],
        ["PATCH", path, { issueType: "qa_failure" }],
        ["PATCH", path, { assigneeUserId: member.userId }],
        ["PATCH", `${path}/values`, { columnKey: "priority", value: "P0" }],
        ["POST", `${path}/relationships`, { relatedIssueId: other.id, kind: "related" }],
        ["DELETE", `${path}/relationships/${relationships[0]!.id}`],
        [
          "POST",
          "/issues/bulk-actions",
          { action: "set_status", status: "resolved", issues: [target] },
        ],
        ["POST", issueSheetPath(project), { title: "Added by a member" }],
        ["DELETE", path],
      ];
      for (const [method, url, body] of attempts) {
        const answer = await requestAs(member, method, url, body);
        expect(answer, `${method} ${url}`).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
      }

      expect(await readQuery(query.id)).toEqual(before);
      expect(await readLinks([query, other])).toEqual([`${query.title} blocks ${other.title}`]);
      const { body } = await requestAs(admin, "GET", issueSheetPath(project));
      expect(body.issues).toHaveLength(2);
      await expectQueryNotices(query, []);
    },
    TEST_TIMEOUT_MS,
  );
});
