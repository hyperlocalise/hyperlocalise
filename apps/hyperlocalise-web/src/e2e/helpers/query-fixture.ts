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
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Locator, Page, Response } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { issueAssigneePickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-assignee-picker.messages";
import { issueRelationshipKindMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-kind.messages";
import { issueRelationshipPickerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-picker.messages";
import { issueRelationshipRowsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-relationship-rows.messages";
import { issueListFiltersBarMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-list-filters-bar.messages";
import { db, schema } from "@/lib/database/client";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, waitForSettledPage } from "../fixtures/browser";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { displayNameOf } from "./job-page-fixture";
import { addTeammate, chooseOption, type Teammate } from "./job-template-fixture";
import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

type CreateQueryBody = Parameters<IssueSheetService["createIssue"]>[0]["body"];

export type Query = { id: string; title: string };

/** A signed-in admin with a project in the default team, which people added later join. */
export async function signInWithProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Queries E2E");
  const admin: Teammate = {
    identity,
    userId: project.userId,
    displayName: await displayNameOf(project.userId),
  };
  const add = (role: Parameters<typeof addTeammate>[2], firstName: string) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Queried" });
  return { page, admin, project, add };
}

/** Adds a query, reported by the person who owns the project fixture. */
export async function addQuery(
  { organizationId, projectId, userId }: NativeProjectFixture,
  body: CreateQueryBody,
): Promise<Query> {
  const issue = await new IssueSheetService(db).createIssue({
    organizationId,
    projectId,
    actorUserId: userId,
    body,
  });
  return { id: issue.id, title: issue.title };
}

export function queryPath(
  { organizationSlug, projectId }: Pick<NativeProjectFixture, "organizationSlug" | "projectId">,
  query: Query,
) {
  return organizationPath(organizationSlug, `/projects/${projectId}/issue-sheet/${query.id}`);
}

/** Opens a query's page in its project and waits for it to hydrate. */
export async function openQuery(page: Page, project: NativeProjectFixture, query: Query) {
  await openPage(page, queryPath(project, query), "page-issue-detail");
  await waitForSettledPage(page);
}

/** Opens a project's own list of queries. */
export async function openProjectQueries(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/issue-sheet`),
    "page-project-queries",
  );
  await waitForSettledPage(page);
  return page.getByTestId("page-project-queries");
}

/** Opens the workspace's Queries page, or a link to it with filters. */
export async function openQueriesPage(page: Page, path: string) {
  await openPage(page, path, "page-issues");
  await waitForSettledPage(page);
}

/**
 * Does something that changes queries and waits for go-svc's answer. It saves the change and the
 * notifications before it answers, so the database is final afterwards.
 */
export async function saveQuery(page: Page, change: () => Promise<void>): Promise<Response> {
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() !== "GET" &&
      response.request().method() !== "OPTIONS" &&
      /\/(issue-sheet|issues)\//.test(new URL(response.url()).pathname),
    { timeout: UI_TIMEOUT_MS },
  );
  await Promise.all([answered, change()]);
  return answered;
}

/** Picks a status, type or priority on the open query's page. */
export async function setQueryField(page: Page, field: MessageDescriptor, option: string) {
  const response = await saveQuery(page, () => chooseOption(page, queryField(page, field), option));
  expect(response.status()).toBe(200);
}

export function queryField(page: Page, field: MessageDescriptor) {
  return page
    .getByTestId("page-issue-detail")
    .getByRole("button", { name: new RegExp(`^${uiText(field)}: `) });
}

/** The assignee button of the open query's page. */
export function assigneeButton(page: Page) {
  return page
    .getByTestId("page-issue-detail")
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) });
}

/** A person in an open assignee picker. */
export function assigneeOption(page: Page, person: Teammate) {
  return page.getByRole("option").filter({ hasText: person.displayName });
}

/** Gives the open query to a person. */
export async function assignQuery(page: Page, person: Teammate) {
  const response = await saveQuery(page, async () => {
    await assigneeButton(page).click();
    await assigneeOption(page, person).click();
  });
  expect(response.status()).toBe(200);
}

/** Opens "Add relationship" on the open query's page and returns the popover. */
export async function openLinkPicker(page: Page) {
  await page
    .getByRole("button", { name: uiText(issueRelationshipPickerMessages.addButton), exact: true })
    .click();
  const searchBox = page.getByPlaceholder(
    uiText(issueRelationshipPickerMessages.searchPlaceholder),
  );
  await searchBox.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return page.getByRole("dialog").filter({ has: searchBox });
}

/** Searches the open link picker and waits for go-svc's answer. */
export async function searchLinks(page: Page, picker: Locator, text: string) {
  const answered = page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/issue-sheet/search") && url.searchParams.get("q") === text;
    },
    { timeout: UI_TIMEOUT_MS },
  );
  await picker
    .getByPlaceholder(uiText(issueRelationshipPickerMessages.searchPlaceholder))
    .fill(text);
  await answered;
}

/** Links the open query to another one. Returns go-svc's answer, which may be a refusal. */
export async function linkQuery(page: Page, kind: MessageDescriptor, other: Query) {
  const picker = await openLinkPicker(page);
  // The kind select has no name of its own, so it is found by the kind it starts with.
  const kindSelect = picker
    .getByRole("combobox")
    .filter({ hasText: uiText(issueRelationshipKindMessages.related) });
  await chooseOption(page, kindSelect, uiText(kind));
  await searchLinks(page, picker, other.title);
  return saveQuery(page, () => picker.getByRole("option").filter({ hasText: other.title }).click());
}

/** The open query's links of one kind, which show only when there are some. */
export function linkGroup(page: Page, kind: MessageDescriptor) {
  return page
    .locator("[data-slot=status-panel-row]")
    .filter({ has: page.getByText(uiText(kind), { exact: true }) });
}

/** Waits until the open query shows this link, and no other of its kind. */
export async function expectLink(page: Page, kind: MessageDescriptor, other: Query) {
  const links = linkGroup(page, kind).getByRole("link");
  await links
    .filter({ hasText: other.title })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await links.count()).toBe(1);
}

/** Removes the open query's only link of a kind. */
export async function unlinkQuery(page: Page, kind: MessageDescriptor) {
  const group = linkGroup(page, kind);
  const response = await saveQuery(page, () =>
    group
      .getByRole("button", { name: uiText(issueRelationshipRowsMessages.remove), exact: true })
      .click(),
  );
  expect(response.ok()).toBe(true);
  await group.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Waits until the open query offers to add a link and shows none. */
export async function expectNoLinks(page: Page) {
  await page
    .getByRole("button", { name: uiText(issueRelationshipPickerMessages.addButton), exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(
    await page
      .getByRole("button", { name: uiText(issueRelationshipRowsMessages.remove), exact: true })
      .count(),
  ).toBe(0);
}

/** Waits until the activity under the open query says this. */
export async function expectActivity(page: Page, message: MessageDescriptor, values: Values) {
  await page
    .getByTestId("page-issue-detail")
    .getByText(uiText(message, values))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

type Values = NonNullable<Parameters<typeof uiText>[1]>;

/** Types in the search box of the Queries page, which starts as an icon. */
export async function searchQueries(page: Page, text: string) {
  const name = uiText(issueListFiltersBarMessages.searchLabel);
  const list = page.getByTestId("page-issues");
  await list.getByRole("button", { name, exact: true }).click();
  await list.getByRole("searchbox", { name, exact: true }).fill(text);
}

/** Picks one filter of the Queries page, such as Status, then a value. */
export async function filterQueries(page: Page, category: MessageDescriptor, value: string) {
  // With filters on, the button's name ends with their number.
  const button = new RegExp(`^${uiText(issueListFiltersBarMessages.filterButton)}( \\d+)?$`);
  await page.getByTestId("page-issues").getByRole("button", { name: button }).click();
  await page.getByRole("menuitem", { name: uiText(category) }).click();
  await page.getByRole("menuitemcheckbox", { name: value }).click();
  // The first Escape goes back from the values to the fields, and the second closes the menu.
  const field = page.getByRole("menuitem", { name: uiText(category) });
  await page.keyboard.press("Escape");
  await field.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("Escape");
  await field.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Waits until the Queries page lists these and none of the others. */
export async function expectListed(page: Page, all: readonly Query[], listed: readonly Query[]) {
  await vi.waitFor(
    async () => {
      const shown = await Promise.all(
        all.map(async ({ title }) =>
          (await page
            .getByTestId("page-issues")
            .getByRole("link")
            .filter({ hasText: title })
            .count()) > 0
            ? [title]
            : [],
        ),
      );
      expect(shown.flat()).toEqual(
        all.filter((query) => listed.includes(query)).map(({ title }) => title),
      );
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** What is saved for a query. */
export async function readQuery(issueId: string) {
  const [issue] = await db
    .select({
      status: schema.issueSheetIssues.status,
      issueType: schema.issueSheetIssues.issueType,
      assigneeUserId: schema.issueSheetIssues.assigneeUserId,
      resolvedAt: schema.issueSheetIssues.resolvedAt,
    })
    .from(schema.issueSheetIssues)
    .where(eq(schema.issueSheetIssues.id, issueId));
  const [priority] = await db
    .select({ value: schema.issueSheetRowValues.value })
    .from(schema.issueSheetRowValues)
    .innerJoin(
      schema.issueSheetColumns,
      eq(schema.issueSheetColumns.id, schema.issueSheetRowValues.columnId),
    )
    .where(
      and(
        eq(schema.issueSheetRowValues.issueId, issueId),
        eq(schema.issueSheetColumns.key, "priority"),
      ),
    );
  if (!issue) {
    throw new Error(`Query ${issueId} is not in the database`);
  }
  const { resolvedAt, ...fields } = issue;
  return { ...fields, resolved: resolvedAt !== null, priority: priority?.value ?? null };
}

/** Who was told what about a query, as sorted `type recipient` pairs. */
export async function readQueryNotices(issueId: string) {
  const rows = await db
    .select({
      type: schema.issueNotifications.type,
      recipientUserId: schema.issueNotifications.recipientUserId,
    })
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.issueId, issueId));
  return rows.map(({ type, recipientUserId }) => `${type} ${recipientUserId}`).toSorted();
}

/** Checks who was told what about a query, and that nobody was told anything else. */
export async function expectQueryNotices(
  query: Query,
  notices: readonly (readonly [type: string, person: Pick<Teammate, "userId">])[],
) {
  expect(await readQueryNotices(query.id)).toEqual(
    notices.map(([type, { userId }]) => `${type} ${userId}`).toSorted(),
  );
}

/** Who watches a query. */
export async function readWatchers(issueId: string) {
  const rows = await db
    .select({ userId: schema.issueSheetSubscriptions.userId })
    .from(schema.issueSheetSubscriptions)
    .where(eq(schema.issueSheetSubscriptions.issueId, issueId));
  return rows.map(({ userId }) => userId).toSorted();
}

/** The kinds of activity logged for a query, oldest first. */
export async function readActivityTypes(issueId: string) {
  const rows = await db
    .select({ type: schema.issueSheetActivities.type })
    .from(schema.issueSheetActivities)
    .where(eq(schema.issueSheetActivities.issueId, issueId))
    .orderBy(asc(schema.issueSheetActivities.createdAt));
  return rows.map(({ type }) => type);
}

/** The links that start from these queries, as `title kind title`. Both sides share one row. */
export async function readLinks(queries: readonly Query[]) {
  const titles = new Map(queries.map(({ id, title }) => [id, title]));
  const rows = await db
    .select({
      from: schema.issueSheetRelationships.issueId,
      kind: schema.issueSheetRelationships.kind,
      to: schema.issueSheetRelationships.relatedIssueId,
    })
    .from(schema.issueSheetRelationships)
    .where(inArray(schema.issueSheetRelationships.issueId, [...titles.keys()]));
  return rows
    .map(({ from, kind, to }) => `${titles.get(from)} ${kind} ${titles.get(to) ?? to}`)
    .toSorted();
}

/** The comments of a query, oldest first, each with the text of the comment it answers. */
export async function readComments(issueId: string) {
  const comments = schema.issueSheetComments;
  const rows = await db
    .select({
      id: comments.id,
      parentId: comments.parentId,
      authorUserId: comments.authorUserId,
      body: comments.body,
    })
    .from(comments)
    .where(eq(comments.issueId, issueId))
    .orderBy(asc(comments.createdAt));
  const bodies = new Map(rows.map(({ id, body }) => [id, body]));
  return rows.map(({ parentId, ...comment }) => ({
    ...comment,
    answers: parentId ? (bodies.get(parentId) ?? parentId) : null,
  }));
}

/** The query columns of a project, in the order the app shows them. */
export async function readColumns(projectId: string) {
  const columns = schema.issueSheetColumns;
  return db
    .select({
      id: columns.id,
      key: columns.key,
      label: columns.label,
      type: columns.type,
      options: columns.config,
    })
    .from(columns)
    .where(eq(columns.projectId, projectId))
    .orderBy(asc(columns.sortOrder), asc(columns.createdAt), asc(columns.id))
    .then((rows) =>
      rows.map(({ options, ...column }) => ({
        ...column,
        options: (options.options ?? []).map(({ id, label }) => ({ id, label })),
      })),
    );
}

/** The queries of a project in the order of their numbers, with their custom values by key. */
export async function readProjectQueries(projectId: string) {
  const queries = schema.issueSheetIssues;
  const rows = await db
    .select({
      id: queries.id,
      title: queries.title,
      description: queries.description,
      status: queries.status,
      issueType: queries.issueType,
      externalRef: queries.externalRef,
      assigneeUserId: queries.assigneeUserId,
      templateKey: queries.templateKey,
    })
    .from(queries)
    .where(eq(queries.projectId, projectId))
    .orderBy(asc(queries.number));
  const cells = await db
    .select({
      issueId: schema.issueSheetRowValues.issueId,
      key: schema.issueSheetColumns.key,
      value: schema.issueSheetRowValues.value,
    })
    .from(schema.issueSheetRowValues)
    .innerJoin(
      schema.issueSheetColumns,
      eq(schema.issueSheetColumns.id, schema.issueSheetRowValues.columnId),
    )
    .where(eq(schema.issueSheetColumns.projectId, projectId));
  return rows.map((query) => ({
    ...query,
    values: Object.fromEntries(
      cells.filter(({ issueId }) => issueId === query.id).map(({ key, value }) => [key, value]),
    ),
  }));
}
