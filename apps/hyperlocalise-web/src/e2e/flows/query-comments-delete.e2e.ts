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
 * Comments on a query, from the first reply to the last deletion, and what is left when the query
 * itself is deleted. Mentions are in issue-comment-mentions.e2e.ts.
 */
import { deleteDialogMessages } from "@/components/ui/delete-dialog.messages";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueCommentMessages as messages } from "@/packages/queries/answering-queries/issue-comment.messages";
import { issueDetailPanelMessages as panel } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { issueRelationshipKindMessages as kinds } from "@/packages/queries/answering-queries/linking/issue-relationship-kind.messages";
import { issueSheetPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-page-content.messages";
import { issueDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/[issueId]/_components/issue-detail-page-content.messages";
import { activityLogsPageContentMessages } from "@/packages/workspace/following-activity/activity-logs.messages";
import { contentEditorLinkedIssuesDialogMessages as linkedMessages } from "@/packages/content-editor/linking-queries/linked-queries-dialog.messages";
import { stringTextActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import {
  activityEntry,
  entryText,
  openActivityLog,
  waitForActivityEvents,
} from "../helpers/activity-log-fixture";
import {
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { confirmInDialog, expectToast } from "../helpers/job-page-fixture";
import { switchTo } from "../helpers/job-template-fixture";
import { chooseMenuItem } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  expectLink,
  expectListed,
  expectNoLinks,
  expectQueryNotices,
  linkQuery,
  openProjectQueries,
  openQueriesPage,
  openQuery,
  queryPath,
  readComments,
  readLinks,
  readProjectQueries,
  readQueryNotices,
  saveQuery,
  signInWithProject,
  type Query,
} from "../helpers/query-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn. */
const TEST_TIMEOUT_MS = 300_000;

function button(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

function queryApi(project: NativeProjectFixture, query: Query, path = "") {
  return `/projects/${project.projectId}/issue-sheet/${query.id}${path}`;
}

function comment(page: Page, text: string) {
  return page.locator("[data-slot=comment]").filter({ hasText: text });
}

/** The thread that has this comment. */
function thread(page: Page, text: string) {
  return page.locator("[data-slot=comment-thread]").filter({ has: comment(page, text) });
}

/** Writes in the box at the end of the query, and sends it. */
async function send(page: Page, text: string) {
  await page.locator(".ProseMirror").last().click();
  await page.keyboard.type(text);
  await post(page, text, button(page, messages.send).last());
}

/** Opens the reply box of a thread, writes in it, and sends it. */
async function reply(page: Page, to: Locator, text: string) {
  await button(to, messages.reply).click();
  await to.locator(".ProseMirror").last().click();
  await page.keyboard.type(text);
  await post(page, text, button(to, messages.sendReply));
}

async function post(page: Page, text: string, sendButton: Locator) {
  const response = await saveQuery(page, () => sendButton.click());
  expect(response.status()).toBe(201);
  await comment(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function deleteComment(page: Page, text: string) {
  await chooseMenuItem(page, button(comment(page, text), messages.more), uiText(messages.delete));
  const response = await saveQuery(page, () => confirmInDialog(page, messages.deleteConfirmAction));
  expect(response.status()).toBe(204);
  await waitForDone(page, messages.deleted);
  await comment(page, text).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Opens the question that deletes the open query. */
async function askToDelete(page: Page) {
  await chooseMenuItem(page, button(page, panel.queryActions), uiText(panel.deleteQuery));
  const question = page.getByRole("alertdialog", {
    name: uiPattern(panel.deleteConfirmTitle),
  });
  await question.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return question;
}

/** Deletes the open query and waits for the project's list, where the page then goes. */
async function deleteQuery(page: Page) {
  const question = await askToDelete(page);
  const response = await saveQuery(page, () => button(question, panel.deleteConfirmAction).click());
  expect(response.ok()).toBe(true);
  await expectToast(page, uiText(panel.deleted));
  await page
    .getByTestId("page-project-queries")
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens the string's list of linked queries in the editor. */
async function openLinkedQueries(page: Page, text: string) {
  const row = editorRow(page, text);
  await openRow(row);
  await chooseStringAction(page, row, stringTextActionsMessages.addToIssueSheet);
  const dialog = page.getByRole("dialog", { name: uiText(linkedMessages.title), exact: true });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

async function openInbox(page: Page, project: NativeProjectFixture) {
  await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await waitForSettledPage(page);
}

describe("query comments and deletion", () => {
  useE2eBrowser();

  // @journey query.work.reply
  it(
    "keeps a reply under its comment and tells the people who follow the query",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Tessa");
      // In the project, but not part of this query: nobody tells them.
      await add("reviewer", "Rhea");
      const query = await addQuery(project, { title: "Tone of the welcome text" });

      await switchTo(page, translator);
      await openQuery(page, project, query);
      await send(page, "Should this be formal?");
      await expectQueryNotices(query, [["comment", admin]]);

      await switchTo(page, admin);
      await openQuery(page, project, query);
      await send(page, "The deadline is Friday.");
      await reply(page, thread(page, "Should this be formal?"), "Yes, please keep it formal.");
      await expectQueryNotices(query, [
        ["comment", admin],
        ["comment", translator],
        ["comment", translator],
      ]);

      await openQuery(page, project, query);
      const cards = page.locator("[data-slot=comment-thread]");
      await vi.waitFor(async () => expect(await cards.count()).toBe(2), {
        timeout: UI_TIMEOUT_MS,
        interval: 250,
      });
      for (const [card, texts] of [
        ["Should this be formal?", ["Should this be formal?", "Yes, please keep it formal."]],
        ["The deadline is Friday.", ["The deadline is Friday."]],
      ] as const) {
        const shown = thread(page, card).locator("[data-slot=comment]");
        expect(await shown.count(), card).toBe(texts.length);
        for (const [index, text] of texts.entries()) {
          expect(await shown.nth(index).innerText()).toContain(text);
        }
      }
      expect(await readComments(query.id)).toMatchObject([
        { body: "Should this be formal?", authorUserId: translator.userId, answers: null },
        { body: "The deadline is Friday.", authorUserId: admin.userId, answers: null },
        {
          body: "Yes, please keep it formal.",
          authorUserId: admin.userId,
          answers: "Should this be formal?",
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.leave
  it(
    "keeps a comment and a reply that are not sent until the query is opened again",
    async () => {
      const { page, project } = await signInWithProject();
      const query = await addQuery(project, { title: "Which header is this?" });
      await openQuery(page, project, query);
      await send(page, "The one on the first page.");
      const box = () => page.locator(".ProseMirror").last();
      const replyBox = () =>
        thread(page, "The one on the first page.").locator(".ProseMirror").last();
      const expectTexts = (reply: string, text: string) =>
        vi.waitFor(
          async () => {
            expect((await replyBox().innerText()).trim()).toBe(reply);
            expect((await box().innerText()).trim()).toBe(text);
          },
          { timeout: UI_TIMEOUT_MS, interval: 250 },
        );
      await button(thread(page, "The one on the first page."), messages.reply).click();
      await replyBox().click();
      await page.keyboard.type("Half a reply");
      await box().click();
      await page.keyboard.type("Half a comment");

      await page
        .getByRole("link", {
          name: uiText(issueSheetPageContentMessages.sectionTitle),
          exact: true,
        })
        .first()
        .click();
      await page
        .getByTestId("page-project-queries")
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.goBack();
      await expectTexts("Half a reply", "Half a comment");
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectTexts("Half a reply", "Half a comment");
      expect(await readComments(query.id)).toHaveLength(1);

      // What was kept can be sent, and is then gone from its own box only.
      const response = await saveQuery(page, () => button(page, messages.send).last().click());
      expect(response.status()).toBe(201);
      await comment(page, "Half a comment").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openQuery(page, project, query);
      await expectTexts("Half a reply", "");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.reply.change
  it(
    "lets the author and an admin change or delete a comment, and nobody else",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Tilda");
      const reviewer = await add("reviewer", "Rolf");
      const query = await addQuery(project, { title: "Plural of the unit" });

      await switchTo(page, translator);
      await openQuery(page, project, query);
      await send(page, "Is it one item or many?");
      const own = comment(page, "Is it one item or many?");
      await chooseMenuItem(page, button(own, messages.more), uiText(messages.edit));
      await page.locator("[data-slot=comment]").locator(".ProseMirror").click();
      await page.keyboard.press("End");
      await page.keyboard.type(" Both occur.");
      const edited = await saveQuery(page, () =>
        button(page.locator("[data-slot=comment]"), messages.save).click(),
      );
      expect(edited.status()).toBe(200);
      await waitForDone(page, doneMarkMessages.saved);
      await openQuery(page, project, query);
      const body = "Is it one item or many? Both occur.";
      await comment(page, body).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [asked] = await readComments(query.id);
      expect(asked).toMatchObject({ body, authorUserId: translator.userId });

      // A reviewer can answer it, but not change or delete it.
      await switchTo(page, reviewer);
      await openQuery(page, project, query);
      await comment(page, body).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await button(comment(page, body), messages.more).count()).toBe(0);
      const path = queryApi(project, query, `/comments/${asked!.id}`);
      for (const [method, change] of [
        ["PATCH", { body: "Changed", mentionedUserIds: [], mentionedIssueIds: [] }],
        ["DELETE", undefined],
      ] as const) {
        expect((await requestAs(reviewer, method, path, change)).status, method).toBe(403);
      }
      expect(await readComments(query.id)).toEqual([asked]);

      // Cancel keeps it. Then the replies go with it, as the question says.
      await reply(page, thread(page, body), "Only plural here.");
      await switchTo(page, translator);
      await openQuery(page, project, query);
      await send(page, "Unrelated note.");
      await chooseMenuItem(
        page,
        button(comment(page, body), messages.more),
        uiText(messages.delete),
      );
      await page
        .getByRole("alertdialog")
        .getByText(uiText(messages.deleteConfirmDescription, { count: 1 }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await confirmInDialog(page, deleteDialogMessages.cancel);
      await page.getByRole("alertdialog").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readComments(query.id)).toHaveLength(3);
      await deleteComment(page, body);
      await comment(page, "Only plural here.").waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readComments(query.id)).toMatchObject([{ body: "Unrelated note." }]);

      await switchTo(page, admin);
      await openQuery(page, project, query);
      await deleteComment(page, "Unrelated note.");
      expect(await readComments(query.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.delete
  it(
    "takes a deleted query out of the lists, links, inbox and addresses, but not the activity log",
    async () => {
      const { page, admin, project, add } = await signInWithProject();
      const translator = await add("translator", "Tamar");
      const other = await addQuery(project, { title: "Which currency is shown?" });
      const created = await requestAs(admin, "POST", `/projects/${project.projectId}/issue-sheet`, {
        title: "Is the price before tax?",
        assigneeUserId: translator.userId,
      });
      expect(created.status).toBe(201);
      const { id, title, identifier } = (created.body as { issue: Query & { identifier: string } })
        .issue;
      const query = { id, title };
      const all = [other, query];
      await expectQueryNotices(query, [["assigned", translator]]);

      await openQuery(page, project, query);
      await send(page, "Please check the invoice too.");
      expect((await linkQuery(page, kinds.blocks, other)).ok()).toBe(true);
      await expectLink(page, kinds.blocks, other);

      const inboxRow = page.getByRole("link").filter({ hasText: title });
      await switchTo(page, translator);
      await openInbox(page, project);
      await inboxRow.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await switchTo(page, admin);
      await openQueriesPage(page, organizationPath(project.organizationSlug, "/issues"));
      await expectListed(page, all, all);
      await openQuery(page, project, query);
      const before = await readProjectQueries(project.projectId);
      const notices = await readQueryNotices(id);
      const question = await askToDelete(page);
      await button(question, deleteDialogMessages.cancel).click();
      await question.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readProjectQueries(project.projectId)).toEqual(before);
      expect(await readComments(id)).toHaveLength(1);
      expect(await readLinks(all)).toEqual([`${title} blocks ${other.title}`]);
      expect(await readQueryNotices(id)).toEqual(notices);

      await deleteQuery(page);
      expect((await readProjectQueries(project.projectId)).map((row) => row.id)).toEqual([
        other.id,
      ]);
      expect(await readComments(id)).toEqual([]);
      expect(await readLinks(all)).toEqual([]);
      expect(await readQueryNotices(id)).toEqual([]);

      const projectList = await openProjectQueries(page, project);
      await projectList
        .getByRole("link")
        .filter({ hasText: other.title })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await projectList.getByRole("link").filter({ hasText: title }).count()).toBe(0);
      await openQueriesPage(page, organizationPath(project.organizationSlug, "/issues"));
      await expectListed(page, all, [other]);
      await openQuery(page, project, other);
      await expectNoLinks(page);

      await waitForActivityEvents(project.organizationId, "query_deleted", 1);
      await openActivityLog(page, project.organizationSlug);
      await activityEntry(
        page,
        entryText(
          admin.displayName,
          activityLogsPageContentMessages.queryDeletedAction,
          identifier,
        ),
      ).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The number is not used again, so the old address never opens another query.
      const next = await requestAs(admin, "POST", `/projects/${project.projectId}/issue-sheet`, {
        title: "Is the total rounded?",
      });
      expect(next.status).toBe(201);
      expect((next.body as { issue: { identifier: string } }).issue.identifier).not.toBe(
        identifier,
      );
      await switchTo(page, translator);
      for (const address of [query, { id: identifier, title }]) {
        await page.goto(e2eUrl(queryPath(project, address)), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page
          .getByText(uiText(issueDetailPageContentMessages.notFound), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      await openInbox(page, project);
      expect(await inboxRow.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.delete
  it(
    "leaves the string of a deleted query as it was, without a dead link",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const sourceText = "Your cart is empty";
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cart.empty", sourceText, text: "Votre panier est vide", status: "approved" },
      ]);
      const query = await addQuery(project, {
        title: "Who is speaking here?",
        translationKeyId: file.keyIds["cart.empty"]!,
        segmentId: file.keyIds["cart.empty"]!,
        sourcePath: file.sourcePath,
        targetLocale: "fr-FR",
        linkKind: "content_editor_segment",
      });
      const translations = await readTranslations(project.projectId);

      await openContentEditor(page, project, file.sourcePath);
      const linked = await openLinkedQueries(page, sourceText);
      await linked
        .getByText(query.title, { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await openQuery(page, project, query);
      await deleteQuery(page);
      expect(await readProjectQueries(project.projectId)).toEqual([]);

      await openContentEditor(page, project, file.sourcePath);
      const empty = await openLinkedQueries(page, sourceText);
      await empty
        .getByText(uiText(linkedMessages.emptyLinked), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await empty.getByText(query.title).count()).toBe(0);
      expect(await readTranslations(project.projectId)).toEqual(translations);
      expect(translations["cart.empty"]).toEqual({
        text: "Votre panier est vide",
        status: "approved",
      });
    },
    TEST_TIMEOUT_MS,
  );
});
