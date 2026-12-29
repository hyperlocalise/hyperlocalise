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
import { and, asc, eq } from "drizzle-orm";
import type { Dialog, Locator, Page, Route } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueDetailPanelMessages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { issueStatusPanelMessages } from "@/packages/queries/answering-queries/issue-status-panel.messages";
import { inboxNotificationsMessages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { issueSheetCreateIssueDialogMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import { issueLabelMessages } from "@/packages/queries/tracking-queries/issue-labels.messages";
import { commentMessages } from "@/components/ui/comment.messages";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/packages/content-editor/commenting-on-strings/comment-threads.messages";
import { contentEditorLinkedIssuesDialogMessages as linkedMessages } from "@/packages/content-editor/linking-queries/linked-queries-dialog.messages";
import { contentEditorAdvancedFilterMessages as filterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorQueueFilterCategoryMessages as fieldMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { contentEditorQueueEmptyStateMessages as emptyListMessages } from "@/packages/content-editor/filtering-strings/no-strings.messages";
import { contentEditorDeleteCommentsDialogMessages as deleteCommentsMessages } from "@/components/content-editor/project-file/content-editor-delete-comments-dialog.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { bulkActionMessages } from "@/packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { contentEditorRowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import { stringsToolbarMessages } from "@/packages/content-editor/using-toolbar/strings-toolbar.messages";
import { contentEditorViewMenuMessages as viewMenuMessages } from "@/packages/content-editor/using-toolbar/view-menu.messages";
import { commentsMessages } from "../../packages/content-editor/commenting-on-strings/comments.messages";
import { stringTextActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { commentingMessages } from "@/packages/documents/commenting/commenting.messages";
import { addingImagesMessages } from "@/packages/documents/editing-markdown/adding-images/adding-images.messages";
import { mentioningMessages } from "@/packages/documents/editing-markdown/mentioning/mentioning.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  chooseStringAction,
  contentEditorUrl,
  editorRow,
  forgetEditorTips,
  openContentEditor,
  openContentEditorWithAuth,
  openRow,
  provisionEditorFixture,
  queueFilterField,
  SAVED,
  seedTaskForFile,
  signInMember,
  tickRows,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { chooseBulkAction } from "../helpers/editor-actions";
import { activeFilters, clearFilters } from "../helpers/editor-filters";
import { deleteDialog } from "../helpers/delete-dialog";
import type { EmulatorIdentity, PersonName } from "../helpers/emulator-identity";
import { addTeamMembers } from "../helpers/editor-glossary-tm-fixture";
import { showInboxView } from "../helpers/inbox-fixture";
import { resolveIdentityOrganizationAndUser } from "../helpers/issue-sheet-fixture";
import { createTeam } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TIMEOUT = 240_000;
const UI_TIMEOUT = 30_000;
const FRENCH = "fr-FR";
const MANAGER: PersonName = { firstName: "Mana", lastName: "Manager" };
const TRANSLATOR: PersonName = { firstName: "Tess", lastName: "Translator" };
const REVIEWER: PersonName = { firstName: "Rita", lastName: "Reviewer" };
const OUTSIDER: PersonName = { firstName: "Otto", lastName: "Outsider" };
const fullName = (name: PersonName) => `${name.firstName} ${name.lastName}`;

const CART = "Your cart";
const PAY = "Pay now";
const CANCEL = "Cancel order";
const STRINGS: SeededString[] = [
  { key: "cart", sourceText: CART, text: "Panier", status: "draft" },
  { key: "pay", sourceText: PAY, text: "Payer", status: "draft" },
  { key: "cancel", sourceText: CANCEL, text: "Annuler", status: "draft" },
];

/** A one-pixel PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const commentsTable = schema.projectTranslationComments;
const issuesTable = schema.issueSheetIssues;
const notificationsTable = schema.issueNotifications;

/**
 * A project with three strings, a localisation manager, and a translator with a task on all of
 * them. The translator is signed in; `switchTo` signs the other one in.
 */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginWithRole(page, "admin");
  const fixture = await provisionEditorFixture(owner, STRINGS);
  const manager = await signInMember(page, owner, "localization_manager", MANAGER);
  const translator = await signInMember(page, owner, "translator", TRANSLATOR);
  await seedTaskForFile(fixture.project, translator.userId, fixture.file);
  const switchTo = async ({ identity }: { identity: EmulatorIdentity }) => {
    await page.context().clearCookies();
    await loginAsIdentity(page, identity);
  };
  return { page, owner, manager, translator, switchTo, ...fixture };
}

type Fixture = Awaited<ReturnType<typeof provision>>;

function button(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

/** Opens a panel. The editor remembers open ones, and a click on an open tab would close it. */
async function openTool(page: Page, id: "comments" | "visual") {
  const tab = page.locator(`[data-tab][data-tab-id="${id}"]`);
  await tab.waitFor({ timeout: UI_TIMEOUT });
  const isOpen = await tab.evaluate(
    (element) =>
      element.hasAttribute("data-tab-selected") &&
      !element.closest("[data-tabset-id]")?.hasAttribute("data-tabset-collapsed"),
  );
  if (!isOpen) await tab.click({ timeout: UI_TIMEOUT });
}

function composer(page: Page) {
  return page.getByLabel(uiText(threadMessages.commentPlaceholder), { exact: true });
}

/** Opens the string and its Comments panel. */
async function openComments(page: Page, sourceText: string) {
  const row = editorRow(page, sourceText);
  await openRow(row);
  await openTool(page, "comments");
  await composer(page).waitFor({ timeout: UI_TIMEOUT });
  return row;
}

/** The thread that starts with, or has a reply with, this text. */
function thread(page: Page, text: string) {
  return page
    .locator("[data-inspector-comments]")
    .getByRole("listitem")
    .filter({ hasText: text })
    .first();
}

/** Opens the menu of a thread and returns this item of it. */
async function threadMenuItem(asking: Locator, message: MessageDescriptor) {
  await button(asking, threadMessages.more).click({ timeout: UI_TIMEOUT });
  return asking.page().getByRole("menuitem", { name: uiText(message), exact: true });
}

async function chooseInThreadMenu(asking: Locator, message: MessageDescriptor) {
  await (await threadMenuItem(asking, message)).click({ timeout: UI_TIMEOUT });
}

async function showsInThreadMenu(asking: Locator, message: MessageDescriptor) {
  const item = await threadMenuItem(asking, message);
  await item.waitFor({ timeout: UI_TIMEOUT });
  await item.press("Escape");
}

async function mention(page: Page, name: PersonName) {
  await page.keyboard.type(`@${name.firstName}`);
  await page
    .getByRole("listbox")
    .getByRole("option", { name: new RegExp(fullName(name)) })
    .click({ timeout: UI_TIMEOUT });
}

async function readComments(keyId: string) {
  return db
    .select()
    .from(commentsTable)
    .where(eq(commentsTable.translationKeyId, keyId))
    .orderBy(asc(commentsTable.createdAt));
}

/** Waits until the string has this many comments, and returns them. */
async function waitForComments(keyId: string, count: number) {
  return vi.waitFor(async () => {
    const comments = await readComments(keyId);
    expect(comments).toHaveLength(count);
    return comments;
  }, SAVED);
}

async function readNotifications(projectId: string) {
  return db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.projectId, projectId))
    .orderBy(asc(notificationsTable.createdAt));
}

/** Adds a comment of this person to a string, as posting it in the editor does. */
async function seedComment(
  { project, file }: Pick<Fixture, "project" | "file">,
  key: string,
  input: { authorUserId: string; text: string; resolved?: boolean; parentId?: string },
) {
  const [comment] = await db
    .insert(commentsTable)
    .values({
      organizationId: project.organizationId,
      projectId: project.projectId,
      translationKeyId: file.keyIds[key]!,
      targetLocale: FRENCH,
      type: "comment",
      text: input.text,
      authorUserId: input.authorUserId,
      parentId: input.parentId,
      ...(input.resolved ? { resolvedAt: new Date(), resolvedByUserId: input.authorUserId } : {}),
    })
    .returning({ id: commentsTable.id });
  return comment!.id;
}

async function isResolved(commentId: string) {
  const [comment] = await db
    .select({ resolvedAt: commentsTable.resolvedAt })
    .from(commentsTable)
    .where(eq(commentsTable.id, commentId));
  return comment!.resolvedAt !== null;
}

/** The editor shows exactly the rows with these source texts. */
async function expectRows(page: Page, sourceTexts: readonly string[]) {
  for (const text of sourceTexts) {
    await editorRow(page, text).waitFor({ timeout: UI_TIMEOUT });
  }
  await vi.waitFor(
    async () => expect(await page.locator("[data-segment-row]").count()).toBe(sourceTexts.length),
    SAVED,
  );
}

async function openWithCommentsFilter(
  page: Page,
  { project, file }: Pick<Fixture, "project" | "file">,
  comments: "with" | "without",
) {
  const url = new URL(contentEditorUrl(project, file.sourcePath));
  url.searchParams.set("queueAdvanced", JSON.stringify({ comments }));
  await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 60_000 });
}

/** Opens the row's dialog of linked queries. */
async function openLinkedIssues(page: Page, row: Locator) {
  await openRow(row);
  await chooseStringAction(page, row, stringTextActionsMessages.addToIssueSheet);
  const dialog = page.getByRole("dialog", { name: uiText(linkedMessages.title), exact: true });
  await dialog.waitFor({ timeout: UI_TIMEOUT });
  return dialog;
}

/** Creates a query from the open dialog of linked queries, with this type. */
async function createIssue(
  page: Page,
  linked: Locator,
  input: { title: string; type?: MessageDescriptor },
) {
  await button(linked, linkedMessages.createIssue).click();
  const messages = issueSheetCreateIssueDialogMessages;
  const dialog = page.getByRole("dialog", { name: uiText(messages.title), exact: true });
  await dialog
    .getByRole("textbox", { name: uiText(messages.titleLabel), exact: true })
    .fill(input.title);
  if (input.type) {
    await button(dialog, messages.moreProperties).click();
    await page.getByRole("menuitem", { name: uiText(messages.setType), exact: true }).click();
    await page.getByRole("menuitemradio", { name: uiText(input.type), exact: true }).click();
    // Choosing a type leaves the menu open; each Escape closes one level of it.
    await vi.waitFor(async () => {
      if ((await page.getByRole("menu").count()) > 0) await page.keyboard.press("Escape");
      expect(await page.getByRole("menu").count()).toBe(0);
    }, SAVED);
  }
  await dialog.getByRole("button", { name: uiText(messages.submit) }).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT });
  await linked.getByText(input.title, { exact: true }).waitFor({ timeout: UI_TIMEOUT });
}

async function readIssue(projectId: string, title: string) {
  const [issue] = await db
    .select()
    .from(issuesTable)
    .where(and(eq(issuesTable.projectId, projectId), eq(issuesTable.title, title)));
  return issue!;
}

/** A link drawn as a button, which has either role depending on the component. */
function linkButton(scope: Page | Locator, message: MessageDescriptor) {
  const name = uiText(message);
  return scope
    .getByRole("button", { name, exact: true })
    .or(scope.getByRole("link", { name, exact: true }))
    .first();
}

describe("comments, mentions and linked issues on a string", () => {
  useE2eBrowser();

  // @journey query.comment
  it(
    "takes a question to the mentioned manager, who replies, resolves and reopens it",
    async () => {
      const { page, project, file, manager, translator, switchTo } = await provision();
      const keyId = file.keyIds.cancel!;
      const question = "Is this a button or a title?";
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CANCEL);
      await page.keyboard.press("ControlOrMeta+Shift+KeyM");
      await vi.waitFor(
        async () =>
          expect(await composer(page).evaluate((box) => box.contains(document.activeElement))).toBe(
            true,
          ),
        SAVED,
      );
      await mention(page, MANAGER);
      await page.keyboard.type(question);
      await button(page, commentsMessages.addComment).click();

      const [asked] = await waitForComments(keyId, 1);
      expect(asked).toMatchObject({
        authorUserId: translator.userId,
        mentionedUserIds: [manager.userId],
        parentId: null,
      });
      await vi.waitFor(
        async () =>
          expect(await readNotifications(project.projectId)).toMatchObject([
            {
              type: "mentioned",
              recipientUserId: manager.userId,
              actorUserId: translator.userId,
              translationCommentId: asked!.id,
              payload: { translationKeyId: keyId, targetLocale: FRENCH },
            },
          ]),
        SAVED,
      );

      await switchTo(manager);
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByRole("link")
        .filter({ hasText: question })
        .first()
        .click({ timeout: UI_TIMEOUT });
      // The manager has not opened the editor before, so it asks about the layout first.
      await page.evaluate(() => localStorage.clear());
      await forgetEditorTips(project.organizationId);
      await linkButton(
        page.getByRole("region", { name: uiText(inboxNotificationsMessages.stringPanelLabel) }),
        inboxNotificationsMessages.openString,
      ).click();
      await editorRow(page, CANCEL)
        .and(page.locator("[data-focused]"))
        .waitFor({ timeout: UI_TIMEOUT });

      await openTool(page, "comments");
      const asking = thread(page, question);
      await button(asking, threadMessages.reply).click({ timeout: UI_TIMEOUT });
      const answer = "It is a button.";
      await asking.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
      await page.keyboard.type(answer);
      await button(asking, threadMessages.sendReply).click();
      const [, reply] = await waitForComments(keyId, 2);
      expect(reply).toMatchObject({
        text: answer,
        parentId: asked!.id,
        authorUserId: manager.userId,
      });
      // The answer reaches the person who asked.
      await vi.waitFor(
        async () =>
          expect((await readNotifications(project.projectId)).at(-1)).toMatchObject({
            type: "comment",
            recipientUserId: translator.userId,
            translationCommentId: reply!.id,
          }),
        SAVED,
      );

      await asking.getByText(answer, { exact: true }).waitFor({ timeout: UI_TIMEOUT });
      await button(asking, threadMessages.resolve).click();
      const badge = asking.getByText(
        uiText(commentMessages.resolvedBy, { name: fullName(MANAGER) }),
      );
      await badge.waitFor({ timeout: UI_TIMEOUT });
      expect(await isResolved(asked!.id)).toBe(true);
      await button(asking, threadMessages.reopen).click();
      await button(asking, threadMessages.resolve).waitFor({ timeout: UI_TIMEOUT });
      expect(await badge.count()).toBe(0);
      expect(await isResolved(asked!.id)).toBe(false);
    },
    TIMEOUT,
  );

  // @journey query.comment.thread
  it(
    "keeps a string with a resolved thread in Comments: With",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, switchTo } = fixture;
      const open = await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: "Which cart?",
      });
      await seedComment(fixture, "pay", {
        authorUserId: manager.userId,
        text: "Answered already",
        resolved: true,
      });
      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openWithCommentsFilter(page, fixture, "with");
      await expectRows(page, [CART, PAY]);

      // The last open thread of the string is resolved, and the string stays.
      await openComments(page, CART);
      await button(thread(page, "Which cart?"), threadMessages.resolve).click();
      await vi.waitFor(async () => expect(await isResolved(open)).toBe(true), SAVED);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectRows(page, [CART, PAY]);

      await openWithCommentsFilter(page, fixture, "without");
      await expectRows(page, [CANCEL]);
    },
    TIMEOUT,
  );

  // @journey query.comment.follow
  it(
    "tells a follower who wrote nothing about replies and the resolved thread, until they leave",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator, switchTo } = fixture;
      const keyId = file.keyIds.cart!;
      const question = "Which cart?";
      const root = await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: question,
      });
      const newsFor = async (userId: string) =>
        (await readNotifications(project.projectId))
          .filter(({ recipientUserId }) => recipientUserId === userId)
          .map(({ type }) => type);
      const openThread = async () => {
        await openContentEditor(page, project, file.sourcePath);
        await openComments(page, CART);
        return thread(page, question);
      };
      const reply = async (
        asking: Locator,
        text: string,
        count: number,
        mentioned?: PersonName,
      ) => {
        await button(asking, threadMessages.reply).click({ timeout: UI_TIMEOUT });
        await asking.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
        if (mentioned) await mention(page, mentioned);
        await page.keyboard.type(text);
        await button(asking, threadMessages.sendReply).click();
        await waitForComments(keyId, count);
      };

      // Provisioning signs the translator in last.
      await chooseInThreadMenu(await openThread(), threadMessages.follow);
      await showsInThreadMenu(thread(page, question), threadMessages.unfollow);
      await page.reload({ waitUntil: "domcontentloaded" });
      await openComments(page, CART);
      await showsInThreadMenu(thread(page, question), threadMessages.unfollow);

      await switchTo(manager);
      const asking = await openThread();
      // Who wrote in it follows it already.
      await showsInThreadMenu(asking, threadMessages.unfollow);
      await reply(asking, "The one in the header.", 2);
      await vi.waitFor(
        async () => expect(await newsFor(translator.userId)).toEqual(["comment"]),
        SAVED,
      );
      await button(asking, threadMessages.resolve).click({ timeout: UI_TIMEOUT });
      await vi.waitFor(
        async () =>
          expect(await newsFor(translator.userId)).toEqual(["comment", "comment_resolved"]),
        SAVED,
      );
      expect(await isResolved(root)).toBe(true);
      await button(asking, threadMessages.reopen).click({ timeout: UI_TIMEOUT });
      await vi.waitFor(async () => expect(await isResolved(root)).toBe(false), SAVED);

      await switchTo(translator);
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await showInboxView(page, "other");
      await page
        .getByRole("link")
        .filter({
          hasText: uiText(inboxNotificationsMessages.stringCommentsResolved, {
            actor: fullName(MANAGER),
            key: "cart",
          }),
        })
        .first()
        .waitFor({ timeout: UI_TIMEOUT });
      await chooseInThreadMenu(await openThread(), threadMessages.unfollow);
      await showsInThreadMenu(thread(page, question), threadMessages.follow);

      await switchTo(manager);
      const goingOn = await openThread();
      await reply(goingOn, "And the one in the footer.", 3);
      // Whoever left hears only when they are mentioned, and nothing of the reply before that.
      await reply(goingOn, "is that right?", 4, TRANSLATOR);
      await vi.waitFor(
        async () =>
          expect(await newsFor(translator.userId)).toEqual([
            "comment",
            "comment_resolved",
            "mentioned",
          ]),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey query.comment.picture
  it(
    "shows a picture from a comment and from its reply to the other person",
    async () => {
      const fixture = await provision();
      const { page, owner, project, file, manager, translator, switchTo } = fixture;
      const keyId = file.keyIds.cart!;
      const panel = page.locator("[data-inspector-comments]");
      const addPicture = (name: string) =>
        panel
          .locator("[data-markdown-image-input]")
          .first()
          .setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: PNG });
      const picture = (scope: Locator, name: string) =>
        scope.getByRole("button", {
          name: uiText(addingImagesMessages.openNamedImage, { name }),
          exact: true,
        });
      const expectLoaded = (image: Locator) =>
        vi.waitFor(
          async () =>
            expect(
              await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
            ).toBeGreaterThan(0),
          SAVED,
        );

      // The translator reaches the project through a task only. A picture is enough for a comment.
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const send = button(page, commentsMessages.addComment);
      expect(await send.isDisabled()).toBe(true);
      await addPicture("cut-off");
      await vi.waitFor(async () => expect(await send.isDisabled()).toBe(false), SAVED);
      await send.click();
      const [asked] = await waitForComments(keyId, 1);
      expect(asked!.authorUserId).toBe(translator.userId);
      const address = /^!\[cut-off\]\((\/api\/orgs\/[^/]+\/files\/file_[^)]+)\)$/.exec(
        asked!.text.trim(),
      )?.[1];
      expect(address).toBeDefined();
      await expectLoaded(picture(panel, "cut-off"));

      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      await expectLoaded(picture(panel, "cut-off"));
      await picture(panel, "cut-off").click();
      const viewer = page.getByRole("dialog", { name: "cut-off", exact: true });
      await viewer.waitFor({ timeout: UI_TIMEOUT });
      await page.keyboard.press("Escape");
      await viewer.waitFor({ state: "detached", timeout: UI_TIMEOUT });

      const asking = panel
        .getByRole("listitem")
        .filter({ has: picture(page.locator("body"), "cut-off") })
        .first();
      await button(asking, threadMessages.reply).click();
      await asking.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
      await page.keyboard.type("Fixed here:");
      await asking
        .locator("[data-markdown-image-input]")
        .setInputFiles({ name: "fixed.png", mimeType: "image/png", buffer: PNG });
      const sendReply = button(asking, threadMessages.sendReply);
      await picture(asking, "fixed").or(asking.getByAltText("fixed")).first().waitFor({
        timeout: UI_TIMEOUT,
      });
      await vi.waitFor(async () => expect(await sendReply.isDisabled()).toBe(false), SAVED);
      await sendReply.click();
      const [, reply] = await waitForComments(keyId, 2);
      expect(reply).toMatchObject({ parentId: asked!.id, authorUserId: manager.userId });
      expect(reply!.text).toMatch(/^Fixed here:\s+!\[fixed\]\(/);

      await switchTo(translator);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      await expectLoaded(picture(panel, "fixed"));

      // Someone of the workspace who is not on the project has the address, and gets nothing.
      const outsider = await provisionWorkspaceMember(owner, "member", OUTSIDER);
      await switchTo({ identity: outsider });
      expect((await page.request.get(e2eUrl(address!))).status()).toBe(404);
    },
    TIMEOUT,
  );

  // @journey query.raise
  it(
    "creates and links queries that lead from the string and back to it",
    async () => {
      const { page, project, file } = await provision();
      await openContentEditor(page, project, file.sourcePath);
      const title = "Is the cart shared?";
      await createIssue(page, await openLinkedIssues(page, editorRow(page, CART)), { title });
      const created = await readIssue(project.projectId, title);
      expect(created).toMatchObject({
        translationKeyId: file.keyIds.cart,
        targetLocale: FRENCH,
        sourcePath: file.sourcePath,
      });

      // Links the same query to another string instead.
      await page.reload({ waitUntil: "domcontentloaded" });
      const linked = await openLinkedIssues(page, editorRow(page, CANCEL));
      await button(linked, linkedMessages.linkExisting).click();
      await page.getByRole("option", { name: title }).click({ timeout: UI_TIMEOUT });
      await vi.waitFor(
        async () =>
          expect((await readIssue(project.projectId, title)).translationKeyId).toBe(
            file.keyIds.cancel,
          ),
        SAVED,
      );
      await linkButton(linked, linkedMessages.openIssue).click({ timeout: UI_TIMEOUT });
      await page.waitForURL((url) => url.pathname.includes("/issue-sheet/"), { timeout: 60_000 });
      await vi.waitFor(
        async () =>
          expect(
            await page
              .getByRole("textbox", { name: uiText(issueDetailPanelMessages.fieldTitle) })
              .inputValue(),
          ).toBe(title),
        { timeout: UI_TIMEOUT, interval: 250 },
      );

      await linkButton(page, issueStatusPanelMessages.openInEditor).click();
      await editorRow(page, CANCEL)
        .and(page.locator("[data-focused]"))
        .waitFor({ timeout: 60_000 });
    },
    TIMEOUT,
  );

  // @journey query.raise
  it(
    "saves each query with its type, and tells only the manager about a source mistake",
    async () => {
      const { page, project, file, manager, translator } = await provision();
      await openContentEditor(page, project, file.sourcePath);
      const linked = await openLinkedIssues(page, editorRow(page, CART));
      const types = [
        ["context_request", issueLabelMessages.issueTypeContextRequest],
        ["source_mistake", issueLabelMessages.issueTypeSourceMistake],
        ["translation_mistake", issueLabelMessages.issueTypeTranslationMistake],
        ["general_question", issueLabelMessages.issueTypeGeneralQuestion],
      ] as const;
      for (const [issueType, label] of types) {
        const title = `Raised as ${issueType}`;
        await createIssue(page, linked, { title, type: label });
        expect(await readIssue(project.projectId, title)).toMatchObject({
          issueType,
          translationKeyId: file.keyIds.cart,
          reporterUserId: translator.userId,
        });
      }
      const mistake = await readIssue(project.projectId, "Raised as source_mistake");
      const notifications = await readNotifications(project.projectId);
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        type: "source_mistake_raised",
        issueId: mistake.id,
        recipientUserId: manager.userId,
        actorUserId: translator.userId,
      });
    },
    TIMEOUT,
  );

  // @journey query.screenshot
  it(
    "answers a request for context with a screenshot the translator sees",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator, switchTo } = fixture;
      const request = "Where does this show?";
      await seedComment(fixture, "cart", { authorUserId: translator.userId, text: request });

      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const asking = thread(page, request);
      await button(asking, threadMessages.reply).click({ timeout: UI_TIMEOUT });
      await asking.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
      await page.keyboard.type("See the screenshot.");
      await button(asking, threadMessages.sendReply).click();
      await waitForComments(file.keyIds.cart!, 2);
      // On the string itself, where it stays for everyone who opens the string.
      await openTool(page, "visual");
      await page
        .locator('input[type="file"][accept*="image/png"]:not([data-markdown-image-input])')
        .first()
        .setInputFiles({ name: "checkout.png", mimeType: "image/png", buffer: PNG });
      const screenshots = page.locator("figure img");
      await screenshots.first().waitFor({ timeout: UI_TIMEOUT });

      await switchTo(translator);
      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, CART));
      await openTool(page, "visual");
      await screenshots.first().waitFor({ timeout: UI_TIMEOUT });
      expect(await screenshots.count()).toBe(1);
      await vi.waitFor(
        async () =>
          expect(
            await screenshots.first().evaluate((image) => (image as HTMLImageElement).naturalWidth),
          ).toBeGreaterThan(0),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey query.screenshot.list
  it(
    "shows a string's screenshot on its row once the translator turns the column on",
    async () => {
      const { page, project, file, manager, translator, switchTo } = await provision();
      const thumbnails = page.locator('[data-slot="string-screenshot"]');
      const showColumn = async () => {
        await button(page, viewMenuMessages.triggerAria).click({ timeout: UI_TIMEOUT });
        await page
          .getByRole("switch", { name: uiText(contentEditorRowSizeMessages.screenshotColumn) })
          .click();
        await page.keyboard.press("Escape");
      };

      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, CART));
      await showColumn();
      await openTool(page, "visual");
      await page
        .locator('input[type="file"][accept*="image/png"]:not([data-markdown-image-input])')
        .first()
        .setInputFiles({ name: "checkout.png", mimeType: "image/png", buffer: PNG });
      // The list gets the new screenshot without a reload.
      await thumbnails.first().waitFor({ timeout: UI_TIMEOUT });

      await switchTo(translator);
      await openContentEditor(page, project, file.sourcePath);
      await editorRow(page, CART).waitFor({ timeout: UI_TIMEOUT });
      expect(await thumbnails.count()).toBe(0);
      await showColumn();
      const thumbnail = editorRow(page, CART).locator('[data-slot="string-screenshot"]');
      await thumbnail.waitFor({ timeout: UI_TIMEOUT });
      expect(await thumbnails.count()).toBe(1);

      await thumbnail.click();
      const viewer = page.getByRole("dialog", { name: "checkout", exact: true });
      await viewer.waitFor({ timeout: UI_TIMEOUT });
      await page.keyboard.press("Escape");
      await viewer.waitFor({ state: "detached", timeout: UI_TIMEOUT });

      // The choice stays after a reload.
      await page.reload();
      await thumbnail.waitFor({ timeout: UI_TIMEOUT });
    },
    TIMEOUT,
  );

  // @journey query.comment.group
  it(
    "tells the people of a mentioned team, and everyone on the project",
    async () => {
      const { page, owner, project, file, manager, translator, switchTo } = await provision();
      const keyId = file.keyIds.cart!;
      const reviewer = await signInMember(page, owner, "reviewer", REVIEWER);
      const outsider = await provisionWorkspaceMember(owner, "member", OUTSIDER);
      await switchTo({ identity: outsider });
      const { user: outsideUser } = await resolveIdentityOrganizationAndUser(outsider);
      const teamName = "French reviewers";
      const teamId = await createTeam(project.organizationId, teamName);
      // The outsider is in the team and still cannot open the project.
      await addTeamMembers(teamId, [reviewer.userId, outsideUser.id]);

      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const mentionGroup = async (typed: string, name: string, count: number) => {
        await composer(page).click();
        await page.keyboard.type(`@${typed}`);
        // It says how many people hear about it: not the writer, nor anyone outside the project.
        await page
          .getByRole("listbox")
          .getByRole("option")
          .filter({ has: page.getByText(name, { exact: true }) })
          .filter({ hasText: uiText(mentioningMessages.mentionGroupPeople, { count }) })
          .click({ timeout: UI_TIMEOUT });
      };
      const toldAbout = async (commentId: string) =>
        (await readNotifications(project.projectId))
          .filter(({ translationCommentId }) => translationCommentId === commentId)
          .map(({ type, recipientUserId }) => `${type} ${recipientUserId}`)
          .sort();

      await mentionGroup("French", teamName, 1);
      await page.keyboard.type("is this the formal form?");
      await button(page, commentsMessages.addComment).click();
      const [toTeam] = await waitForComments(keyId, 1);
      expect(toTeam!.text).toContain(`(mention:team:${teamId})`);
      await vi.waitFor(
        async () => expect(await toldAbout(toTeam!.id)).toEqual([`mentioned ${reviewer.userId}`]),
        SAVED,
      );
      await thread(page, "is this the formal form?").waitFor({ timeout: UI_TIMEOUT });

      const everyone = uiText(mentioningMessages.mentionEveryone);
      await mentionGroup(everyone, everyone, 3);
      await page.keyboard.type("the deadline moved to Friday.");
      await button(page, commentsMessages.addComment).click();
      const [, toEveryone] = await waitForComments(keyId, 2);
      expect(toEveryone).toMatchObject({ parentId: null, authorUserId: manager.userId });
      expect(toEveryone!.text).toContain("(mention:everyone)");
      await vi.waitFor(
        async () =>
          expect(await toldAbout(toEveryone!.id)).toEqual(
            [project.userId, reviewer.userId, translator.userId]
              .map((userId) => `mentioned ${userId}`)
              .sort(),
          ),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey query.comment.thread > query.comment.thread.told
  it(
    "tells everyone who wrote in a thread about a reply that mentions nobody",
    async () => {
      const fixture = await provision();
      const { page, owner, project, file, manager, translator, switchTo } = fixture;
      const reviewer = await signInMember(page, owner, "reviewer", REVIEWER);
      const question = "Is this formal?";
      const questionId = await seedComment(fixture, "cart", {
        authorUserId: translator.userId,
        text: question,
      });
      await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: "I will ask the client.",
        parentId: questionId,
      });
      // Someone in another thread of the string does not hear about this one.
      await seedComment(fixture, "cart", {
        authorUserId: project.userId,
        text: "Keep it short.",
      });

      // The reviewer is signed in, and is new to the thread.
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const asking = thread(page, question);
      await button(asking, threadMessages.reply).click({ timeout: UI_TIMEOUT });
      await asking.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
      const answer = "The style guide says informal.";
      await page.keyboard.type(answer);
      await button(asking, threadMessages.sendReply).click();
      const reply = await vi.waitFor(async () => {
        const saved = (await readComments(file.keyIds.cart!)).find(({ text }) => text === answer);
        expect(saved).toMatchObject({
          parentId: questionId,
          authorUserId: reviewer.userId,
          mentionedUserIds: [],
        });
        return saved!;
      }, SAVED);
      await vi.waitFor(async () => {
        const notices = await readNotifications(project.projectId);
        expect(
          notices
            .map(({ type, recipientUserId, translationCommentId }) =>
              [type, recipientUserId, translationCommentId].join(" "),
            )
            .sort(),
        ).toEqual(
          [manager.userId, translator.userId]
            .map((userId) => `comment ${userId} ${reply.id}`)
            .sort(),
        );
      }, SAVED);

      await switchTo(manager);
      await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/inbox")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      await page
        .getByRole("link")
        .filter({ hasText: answer })
        .first()
        .waitFor({ timeout: UI_TIMEOUT });
    },
    TIMEOUT,
  );

  // @journey query.comment.outside
  it(
    "neither offers nor notifies a member who is not on the project",
    async () => {
      const { page, owner, project, file, translator, switchTo } = await provision();
      const outsider = await provisionWorkspaceMember(owner, "member", OUTSIDER);
      // Signing in adds the person to the workspace here, so only the project keeps them out.
      await switchTo({ identity: outsider });
      const { user } = await resolveIdentityOrganizationAndUser(outsider);
      await switchTo(translator);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);

      // The manager is offered, so the empty list below is not a broken picker.
      await composer(page).click();
      await page.keyboard.type(`@${MANAGER.firstName}`);
      const option = (name: PersonName) =>
        page.getByRole("option", { name: new RegExp(fullName(name)) });
      await option(MANAGER).waitFor({ timeout: UI_TIMEOUT });
      await page.keyboard.press("ControlOrMeta+KeyA");
      await page.keyboard.press("Delete");

      await page.keyboard.type(`@${OUTSIDER.firstName}`);
      await page
        .getByText(uiText(mentioningMessages.mentionEmpty), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT });
      expect(await option(OUTSIDER).count()).toBe(0);
      await page.keyboard.type(` ${OUTSIDER.lastName} can you check?`);
      await button(page, commentsMessages.addComment).click();

      const [comment] = await waitForComments(file.keyIds.cart!, 1);
      expect(comment!.text).toContain(fullName(OUTSIDER));
      expect(comment!.mentionedUserIds).toEqual([]);
      await thread(page, fullName(OUTSIDER)).waitFor({ timeout: UI_TIMEOUT });
      const told = await readNotifications(project.projectId);
      expect(told.filter(({ recipientUserId }) => recipientUserId === user.id)).toEqual([]);
      expect(told).toEqual([]);
    },
    TIMEOUT,
  );

  // @journey query.comment.failed
  it(
    "refuses a blank comment, and keeps the text when posting fails",
    async () => {
      const { page, project, file } = await provision();
      const keyId = file.keyIds.cart!;
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const send = button(page, commentsMessages.addComment);
      expect(await send.isDisabled()).toBe(true);
      await composer(page).click();
      await page.keyboard.type("   ");
      expect(await send.isDisabled()).toBe(true);
      const text = "Is this shared?";
      await page.keyboard.type(text);

      let failed = false;
      const failOnce = async (route: Route) => {
        if (failed || route.request().method() !== "POST") return route.fallback();
        failed = true;
        await route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          // What go-svc sends for an unexpected failure.
          json: { error: "internal_error", message: "Internal server error" },
        });
      };
      const isPost = (url: URL) => url.pathname.endsWith("/files/detail/cat/comments");
      await page.route(isPost, failOnce);
      try {
        await send.click();
        await page
          .getByText(uiText(useContentEditorMutationsMessages.failedToPostComment), { exact: true })
          .first()
          .waitFor({ timeout: UI_TIMEOUT });
        expect(await composer(page).innerText()).toContain(text);
        expect(await readComments(keyId)).toEqual([]);

        await send.click();
        const [posted] = await waitForComments(keyId, 1);
        expect(posted!.text.trim()).toBe(text);
      } finally {
        await page.unroute(isPost, failOnce);
      }
    },
    TIMEOUT,
  );

  // @journey query.comment.safe
  it(
    "shows a script in a comment as text",
    async () => {
      const { page, project, file } = await provision();
      const script = "<img src=x onerror=alert(1)>";
      const dialogs: string[] = [];
      const onDialog = (dialog: Dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      };
      page.on("dialog", onDialog);
      try {
        await openContentEditor(page, project, file.sourcePath);
        await openComments(page, CART);
        await composer(page).click();
        await page.keyboard.type(script);
        await button(page, commentsMessages.addComment).click();
        await waitForComments(file.keyIds.cart!, 1);
        // Once as it was posted, and once as another visit reads it.
        for (const reload of [false, true]) {
          if (reload) {
            await page.reload({ waitUntil: "domcontentloaded" });
            await openComments(page, CART);
          }
          const comment = thread(page, script);
          await comment.waitFor({ timeout: UI_TIMEOUT });
          expect(await comment.locator("img[src='x']").count()).toBe(0);
        }
        expect(dialogs).toEqual([]);
      } finally {
        page.off("dialog", onDialog);
      }
    },
    TIMEOUT,
  );

  // @journey query.comment.thread
  it(
    "lets a translator resolve their own thread and nobody else's",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator } = fixture;
      const theirs = "Use the formal form.";
      const own = "Is this plural?";
      const theirsId = await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: theirs,
      });
      const ownId = await seedComment(fixture, "cart", {
        authorUserId: translator.userId,
        text: own,
      });
      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      await openComments(page, CART);

      await button(thread(page, theirs), threadMessages.reply).waitFor({ timeout: UI_TIMEOUT });
      expect(await button(thread(page, theirs), threadMessages.resolve).count()).toBe(0);
      const refused = await page.request.patch(
        `${base}/files/detail/cat/comments/${theirsId}/resolve`,
        { headers },
      );
      expect(refused.status()).toBe(403);
      expect(await isResolved(theirsId)).toBe(false);

      await button(thread(page, own), threadMessages.resolve).click();
      await thread(page, own)
        .getByText(uiText(commentMessages.resolvedBy, { name: fullName(TRANSLATOR) }))
        .waitFor({ timeout: UI_TIMEOUT });
      expect(await isResolved(ownId)).toBe(true);
      await button(thread(page, own), threadMessages.reopen).click();
      await button(thread(page, own), threadMessages.resolve).waitFor({ timeout: UI_TIMEOUT });
      expect(await isResolved(ownId)).toBe(false);
    },
    TIMEOUT,
  );

  // @journey query.comment.change
  it(
    "lets the author change and delete their comment, a manager delete it, and nobody else",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator, switchTo } = fixture;
      const keyId = file.keyIds.cart!;
      const theirs = "Use the formal form.";
      const theirsId = await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: theirs,
      });
      const ownId = await seedComment(fixture, "cart", {
        authorUserId: translator.userId,
        text: "Is this plural?",
      });
      await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: "Always one cart.",
        parentId: ownId,
      });
      const comment = (text: string) =>
        page.locator("[data-inspector-comments] [data-slot=comment]").filter({ hasText: text });
      const menuItem = async (text: string, message: MessageDescriptor) =>
        threadMenuItem(comment(text), message);
      const { base, headers } = await openContentEditorWithAuth(page, project, file.sourcePath);
      const changeUrl = (id: string) =>
        `${base}/files/detail/cat/comments/${id}?${new URLSearchParams({
          sourcePath: file.sourcePath,
          targetLocale: FRENCH,
        })}`;
      await openComments(page, CART);

      // The translator can follow the manager's thread, but not change or delete it.
      const follow = await menuItem(theirs, threadMessages.follow);
      await follow.waitFor({ timeout: UI_TIMEOUT });
      for (const message of [threadMessages.edit, threadMessages.delete]) {
        expect(await page.getByRole("menuitem", { name: uiText(message) }).count()).toBe(0);
      }
      await follow.press("Escape");
      const refused = [
        await page.request.patch(changeUrl(theirsId), {
          headers,
          data: { text: "Anything goes.", mentionedUserIds: [] },
        }),
        await page.request.delete(changeUrl(theirsId), { headers }),
      ];
      expect(refused.map((response) => response.status())).toEqual([403, 403]);

      await (await menuItem("Is this plural?", threadMessages.edit)).click();
      const box = page.locator("[data-inspector-comments] [data-slot=comment] .ProseMirror");
      await box.click({ timeout: UI_TIMEOUT });
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.type(" Or a count?");
      await button(
        page.locator("[data-inspector-comments] [data-slot=comment]"),
        commentingMessages.save,
      ).click();
      const changed = "Is this plural? Or a count?";
      await comment(changed)
        .getByText(uiText(commentMessages.edited))
        .waitFor({ timeout: UI_TIMEOUT });
      const [first, own, answer] = await readComments(keyId);
      expect(first).toMatchObject({ text: theirs, editedAt: null });
      expect(own).toMatchObject({ id: ownId, text: changed, authorUserId: translator.userId });
      expect(own!.editedAt).not.toBeNull();
      expect(answer).toMatchObject({ parentId: ownId, editedAt: null });

      // A manager can delete it, but not put other words in the translator's mouth.
      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      const remove = await menuItem(changed, threadMessages.delete);
      await remove.waitFor({ timeout: UI_TIMEOUT });
      expect(
        await page
          .getByRole("menuitem", { name: uiText(threadMessages.edit), exact: true })
          .count(),
      ).toBe(0);
      await remove.click();
      const question = deleteDialog(page, {
        title: uiText(threadMessages.deleteTitle, { author: fullName(TRANSLATOR) }),
        confirm: uiText(threadMessages.deleteConfirm),
      });
      await question.dialog
        .getByText(uiText(threadMessages.deleteDescription, { count: 1 }))
        .waitFor({ timeout: UI_TIMEOUT });
      await question.confirm.click();
      await comment(changed).waitFor({ state: "detached", timeout: UI_TIMEOUT });
      // The answer goes with the comment it was for, and the other thread stays.
      expect((await readComments(keyId)).map(({ id }) => id)).toEqual([theirsId]);
      await comment(theirs).waitFor({ timeout: UI_TIMEOUT });
    },
    TIMEOUT,
  );

  // @journey query.comment.clear
  it(
    "deletes the resolved threads on several strings, then all of their comments",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator, switchTo } = fixture;
      const seed = (
        key: string,
        text: string,
        rest: { resolved?: boolean; parentId?: string } = {},
      ) => seedComment(fixture, key, { authorUserId: translator.userId, text, ...rest });
      const answered = await seed("cart", "Is this the cart page?", { resolved: true });
      await seed("cart", "Yes, it is.", { parentId: answered });
      await seed("cart", "Keep this one short.");
      await seed("pay", "Which button is this?", { resolved: true });
      await seed("cancel", "Checked with legal.", { resolved: true });
      const textsOf = async (key: string) =>
        (await readComments(file.keyIds[key]!)).map((comment) => comment.text);
      const deleteComments = async (choice: MessageDescriptor) => {
        await tickRows(page, [CART, PAY]);
        await chooseBulkAction(page, bulkActionMessages.bulkDeleteComments);
        const dialog = page.getByRole("alertdialog");
        await dialog.getByRole("radio", { name: uiText(choice), exact: true }).click();
        await button(dialog, deleteCommentsMessages.confirm).click();
        await dialog.waitFor({ state: "detached", timeout: UI_TIMEOUT });
      };

      await switchTo(manager);
      await openContentEditor(page, project, file.sourcePath);
      await openComments(page, CART);
      await thread(page, "Is this the cart page?").waitFor({ timeout: UI_TIMEOUT });

      await deleteComments(deleteCommentsMessages.onlyResolved);
      await vi.waitFor(async () => {
        expect(await textsOf("cart")).toEqual(["Keep this one short."]);
        expect(await textsOf("pay")).toEqual([]);
      }, SAVED);
      // The panel drops them without a reload, and the string that was not ticked keeps its own.
      await thread(page, "Is this the cart page?").waitFor({
        state: "detached",
        timeout: UI_TIMEOUT,
      });
      expect(await textsOf("cancel")).toEqual(["Checked with legal."]);

      await openContentEditor(page, project, file.sourcePath);
      await deleteComments(deleteCommentsMessages.all);
      await vi.waitFor(async () => expect(await textsOf("cart")).toEqual([]), SAVED);
      expect(await textsOf("cancel")).toEqual(["Checked with legal."]);
    },
    TIMEOUT,
  );

  // @journey editor.find.comments
  it(
    "finds strings by the words in their comments",
    async () => {
      const fixture = await provision();
      const { page, project, file, manager, translator } = fixture;
      const askedId = await seedComment(fixture, "cart", {
        authorUserId: manager.userId,
        text: "Is this the shopping cart or the checkout?",
      });
      await seedComment(fixture, "cart", {
        authorUserId: translator.userId,
        text: "Legal wants the Refund Policy wording here.",
        parentId: askedId,
      });
      await seedComment(fixture, "pay", {
        authorUserId: manager.userId,
        text: "The refund policy names this button.",
        resolved: true,
      });
      await seedComment(fixture, "cancel", {
        authorUserId: manager.userId,
        text: "Keep it short.",
      });
      await openContentEditor(page, project, file.sourcePath);
      await expectRows(page, [CART, PAY, CANCEL]);

      // A reply and a resolved comment count too, in any case.
      const words = "refund policy";
      const active = activeFilters(page).getByText(
        uiText(fieldMessages.commentsContaining, { text: words }),
      );
      await queueFilterField(page, filterMessages.comments, () =>
        page
          .getByRole("searchbox", { name: uiText(fieldMessages.searchComments), exact: true })
          .fill(words),
      );
      await expectRows(page, [CART, PAY]);
      await active.waitFor({ timeout: UI_TIMEOUT });

      // The filter is part of the address, so a reload or a shared link keeps it.
      await page.reload({ waitUntil: "domcontentloaded" });
      await active.waitFor({ timeout: UI_TIMEOUT });
      await expectRows(page, [CART, PAY]);
      await clearFilters(page);
      await expectRows(page, [CART, PAY, CANCEL]);

      // The search box looks at the strings only. Its empty list offers the comments instead.
      await page.getByLabel(uiText(stringsToolbarMessages.searchAria)).fill(words);
      await button(page, emptyListMessages.searchComments).click({ timeout: UI_TIMEOUT });
      await active.waitFor({ timeout: UI_TIMEOUT });
      await expectRows(page, [CART, PAY]);
    },
    TIMEOUT,
  );
});
