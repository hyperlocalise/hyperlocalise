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
 * What a translator reads beside the strings without leaving the editor: the project's guideline
 * and style guide, a string's QA history, and the AI chat, which knows the focused string.
 *
 * Guidelines are added to the database as ready: the sheet reads their text, not the search index.
 * guideline-assignment.e2e.ts covers uploading and indexing them.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { replyComposerMessages } from "@/packages/inbox/following-conversations/reply-composer.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { appShellFooterMessages } from "@/components/app-shell/app-shell-footer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { contentEditorGuidelineSheetMessages } from "@/packages/content-editor/reading-guidelines/guideline-sheet.messages";
import { contentEditorQaHistoryMessages } from "@/packages/content-editor/viewing-check-history/check-history.messages";
import { contentEditorStyleGuideSheetMessages } from "@/packages/content-editor/reading-guidelines/style-guide-sheet.messages";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { db, schema } from "@/lib/database/client";
import { translationQaCheckLabel } from "@/lib/qa/map-finding-to-format-check";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { countTeamMemberships } from "../helpers/access-fixture";
import { setWorkspacePlan } from "../helpers/billing";
import {
  editorRow,
  openContentEditor,
  openRow,
  openTaskContentEditor,
  provisionEditorFixture,
  provisionFileTranslator,
  readTranslations,
  SAVED,
  saveDraft,
  seedPostEditTask,
  signInMember,
} from "../helpers/content-editor-fixture";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
} from "../helpers/issue-sheet-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const VISIBLE = { state: "visible", timeout: 30_000 } as const;
const sheetMessages = contentEditorGuidelineSheetMessages;

type ProjectRef = { organizationId: string; projectId: string };

/** Adds a guideline that has been read, for one project only. */
async function seedGuideline({ organizationId, projectId }: ProjectRef, name: string) {
  const title = `${name} guideline ${randomUUID().slice(0, 8)}`;
  const content = `Rules of the ${title}.`;
  const [document] = await db
    .insert(schema.guidelineDocuments)
    .values({
      organizationId,
      title,
      content,
      filename: `${name}.md`,
      contentType: "text/markdown",
      byteSize: content.length,
      storageLocationId: "e2e",
      storageKey: `e2e/${randomUUID()}/${name}.md`,
      status: "ready",
    })
    .returning({ id: schema.guidelineDocuments.id });
  await db
    .insert(schema.guidelineDocumentProjects)
    .values({ organizationId, documentId: document!.id, projectId });
  return { id: document!.id, title, content };
}

async function seedStyleGuide({ projectId }: ProjectRef, name: string) {
  const text = `Style of ${name} ${randomUUID().slice(0, 8)}`;
  await db
    .update(schema.projects)
    .set({ translationContext: text })
    .where(eq(schema.projects.id, projectId));
  return text;
}

/** A new workspace with project A, which has one file, and project B. */
async function provisionTwoProjects() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project: projectA, file } = await provisionEditorFixture(owner, [
    { key: "home.welcome", sourceText: "Welcome back", text: "Bon retour" },
  ]);
  const projectB = await provisionNativeProjectFixture(owner, "Other project");
  return { page, owner, projectA, projectB, file };
}

/** Opens the guideline sheet from the editor's footer. */
async function openGuidelineSheet(page: Page) {
  await page
    .getByRole("button", { name: uiText(appShellFooterMessages.guidelineAriaLabel), exact: true })
    .click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: uiText(sheetMessages.title), exact: true });
  await sheet.waitFor(VISIBLE);
  return sheet;
}

/** The messages of the workspace's chats from one side, oldest first. */
async function readChatMessages(organizationId: string, senderType: "user" | "agent") {
  const messages = schema.interactionMessages;
  const rows = await db
    .select({ text: messages.text })
    .from(messages)
    .innerJoin(schema.interactions, eq(schema.interactions.id, messages.interactionId))
    .where(
      and(
        eq(schema.interactions.organizationId, organizationId),
        eq(messages.senderType, senderType),
      ),
    )
    .orderBy(asc(messages.createdAt));
  return rows.map(({ text }) => text);
}

describe("Editor side panels", () => {
  useE2eBrowser();

  // @journey editor.context
  it(
    "shows the guideline and style guide of this project, not another's",
    async () => {
      const { page, owner, projectA, projectB, file } = await provisionTwoProjects();
      const guidelineA = await seedGuideline(projectA, "A");
      const guidelineB = await seedGuideline(projectB, "B");
      const styleA = await seedStyleGuide(projectA, "A");
      const styleB = await seedStyleGuide(projectB, "B");

      await signInMember(page, owner, "translator");
      await openContentEditor(page, projectA, file.sourcePath);
      const editorUrl = page.url();

      const sheet = await openGuidelineSheet(page);
      // The only guideline opens by itself.
      await sheet.getByText(guidelineA.content).waitFor(VISIBLE);
      expect(await sheet.getByText(guidelineA.title, { exact: true }).count()).toBe(1);
      expect(await sheet.getByText(guidelineB.title).count()).toBe(0);

      await sheet.getByRole("tab", { name: uiText(sheetMessages.tabStyleGuide) }).click();
      await sheet.getByText(styleA).waitFor(VISIBLE);
      expect(await sheet.getByText(styleB).count()).toBe(0);
      expect(page.url()).toBe(editorUrl);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.read
  it(
    "shows the style guide on a plan without guidelines",
    async () => {
      const { page, projectA, file } = await provisionTwoProjects();
      const style = await seedStyleGuide(projectA, "A");
      await setWorkspacePlan(projectA.organizationId, "free");

      await openContentEditor(page, projectA, file.sourcePath);
      await page
        .getByRole("button", {
          name: uiText(appShellFooterMessages.styleGuideAriaLabel),
          exact: true,
        })
        .click({ timeout: 30_000 });
      const sheet = page.getByRole("dialog", {
        name: uiText(contentEditorStyleGuideSheetMessages.title),
        exact: true,
      });
      await sheet.getByText(style).waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.read
  it(
    "shows the empty state when the project has no guideline",
    async () => {
      const { page, projectA, projectB, file } = await provisionTwoProjects();
      // Another project has one: an empty workspace would pass without any filter.
      const elsewhere = await seedGuideline(projectB, "B");
      await seedStyleGuide(projectB, "B");

      await openContentEditor(page, projectA, file.sourcePath);
      const sheet = await openGuidelineSheet(page);
      await sheet.getByText(uiText(sheetMessages.emptyGuideline)).waitFor(VISIBLE);
      expect(await sheet.getByText(elsewhere.title).count()).toBe(0);
      await sheet.getByRole("tab", { name: uiText(sheetMessages.tabStyleGuide) }).click();
      await sheet.getByText(uiText(sheetMessages.emptyStyleGuide)).waitFor(VISIBLE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.read
  it(
    "shows a translator who has only a task the guidance of the task's project",
    async () => {
      const { page, owner, projectA, projectB, file } = await provisionTwoProjects();
      const guidelineA = await seedGuideline(projectA, "A");
      const guidelineB = await seedGuideline(projectB, "B");
      const styleA = await seedStyleGuide(projectA, "A");
      await seedStyleGuide(projectB, "B");

      const translator = await provisionWorkspaceMember(owner, "translator");
      await page.context().clearCookies();
      await loginAsIdentity(page, translator);
      const { user } = await resolveIdentityOrganizationAndUser(translator);
      // In no team, so the task is their only way into the project.
      expect(await countTeamMemberships(projectA.organizationId, user.id)).toBe(0);
      const taskId = await seedPostEditTask(projectA, {
        ownerUserId: user.id,
        file,
        title: "Post-edit the welcome text",
      });

      await openTaskContentEditor(page, projectA, taskId);
      const auth = await captureGoSvcAuth(page, /\/cat\/guidance$/, () => openGuidelineSheet(page));
      const sheet = page.getByRole("dialog", { name: uiText(sheetMessages.title), exact: true });
      await sheet.getByText(guidelineA.content).waitFor(VISIBLE);
      expect(await sheet.getByText(guidelineB.title).count()).toBe(0);
      await sheet.getByRole("tab", { name: uiText(sheetMessages.tabStyleGuide) }).click();
      await sheet.getByText(styleA).waitFor(VISIBLE);
      // The project's own pages are closed to them.
      expect(await sheet.getByRole("link").count()).toBe(0);

      const guidance = (projectId: string, ...segments: string[]) =>
        goSvcOrgUrl(
          auth,
          projectA.organizationSlug,
          ...["projects", projectId, "files", "detail", "cat", "guidance", ...segments],
        );
      const statusOf = async (url: string) => (await callGoSvc(auth, "GET", url)).status;
      expect(await statusOf(guidance(projectA.projectId, "documents", guidelineA.id))).toBe(200);
      expect(await statusOf(guidance(projectA.projectId, "documents", guidelineB.id))).toBe(404);
      expect(await statusOf(guidance(projectB.projectId))).toBe(404);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.fix
  it(
    "lists a QA finding in the string's history, and who fixed it and when",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const sourceText = "Welcome back, {name}";
      const { project, file } = await provisionEditorFixture(owner, [
        { key: "home.welcome", sourceText, text: "Bon retour" },
      ]);
      // The owner starts the scan and somebody else fixes the finding.
      await page.goto(
        e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}/qa`)),
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      await page
        .getByRole("button", { name: uiText(qaProjectMessages.run) })
        .first()
        .click({ timeout: 30_000 });
      await vi.waitFor(async () => {
        const findings = await db
          .select({
            checkType: schema.translationQaFindings.checkType,
            runStatus: schema.translationQaRuns.status,
          })
          .from(schema.translationQaFindings)
          .innerJoin(
            schema.translationQaRuns,
            eq(schema.translationQaRuns.id, schema.translationQaFindings.runId),
          )
          .where(eq(schema.translationQaFindings.projectId, project.projectId));
        expect(findings).toContainEqual({
          checkType: "placeholder_mismatch",
          runStatus: "succeeded",
        });
      }, BACKGROUND_WORK);

      const name = { firstName: "Fixer", lastName: randomUUID().slice(0, 8) };
      const fixer = await provisionFileTranslator(owner, project, file, name);
      await page.context().clearCookies();
      await loginAsIdentity(page, fixer.identity);
      await openContentEditor(page, project, file.sourcePath);
      // Screen readers hear more beside a placeholder that the translation lacks.
      const row = editorRow(page, "Welcome back,");
      await openRow(row);
      await page.getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.qa) }).click();

      const history = page.locator("[data-qa-history]");
      const scan = history.getByRole("listitem").filter({
        hasText: uiText(contentEditorQaHistoryMessages.sourceManual),
      });
      const finding = scan.getByText(translationQaCheckLabel("placeholder_mismatch"), {
        exact: true,
      });
      await finding.waitFor(VISIBLE);

      const corrected = "Bon retour, {name}";
      await saveDraft(page, row, corrected);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          "home.welcome": { text: corrected, status: "draft" },
        });
      }, SAVED);
      const revisions = schema.projectTranslationRevisions;
      const [revision] = await db
        .select({ createdAt: revisions.createdAt })
        .from(revisions)
        .where(
          and(
            eq(revisions.translationKeyId, file.keyIds["home.welcome"]!),
            eq(revisions.actorUserId, fixer.userId),
          ),
        );
      // The browser formats it, in its own time zone, as the app does.
      const date = await page.evaluate(
        (at) =>
          new Intl.DateTimeFormat(document.documentElement.lang, {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(at)),
        revision!.createdAt.toISOString(),
      );

      // Without a reload, the fix is the current version and the finding is still listed.
      const current = history.locator("section").filter({
        has: page.getByText(uiText(contentEditorQaHistoryMessages.currentVersion), { exact: true }),
      });
      const actor = `${name.firstName} ${name.lastName}`;
      await current
        .getByText(uiText(contentEditorQaHistoryMessages.versionBy, { actor, date }), {
          exact: true,
        })
        .waitFor(VISIBLE);
      expect(await current.getByText(corrected, { exact: true }).count()).toBe(1);
      expect(
        await current.getByText(uiText(contentEditorQaHistoryMessages.savePassed)).count(),
      ).toBe(1);
      expect(await finding.count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.suggest.ai
  it(
    "sends the AI the focused string, and the next one after moving to another row",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      const suffix = randomUUID().slice(0, 8);
      const first = { key: `cart.pay.${suffix}`, sourceText: `Pay now ${suffix}a` };
      const second = { key: `cart.leave.${suffix}`, sourceText: `Leave the cart ${suffix}b` };
      const { project, file } = await provisionEditorFixture(owner, [
        { ...first, text: "Payer" },
        { ...second, text: "Quitter" },
      ]);
      const translator = await provisionFileTranslator(owner, project, file);
      await page.context().clearCookies();
      await loginAsIdentity(page, translator.identity);
      await openContentEditor(page, project, file.sourcePath);

      const ask = async (question: string) => {
        await page.getByPlaceholder(uiText(chatDockMessages.emptyComposer)).fill(question);
        await page.getByRole("button", { name: uiText(replyComposerMessages.sendReply) }).click();
        await page.getByText(`Mock reply to: ${question}`).first().waitFor({
          state: "visible",
          timeout: 60_000,
        });
        // The mock repeats the message it received. Read it as stored: the page formats it.
        return vi.waitFor(async () => {
          const reply = (await readChatMessages(project.organizationId, "agent")).at(-1);
          expect(reply).toContain(question);
          return reply!;
        }, SAVED);
      };

      await openRow(editorRow(page, first.sourceText));
      await page
        .getByRole("button", { name: uiText(chatDockMessages.newChat), exact: true })
        .click();
      const firstQuestion = `Is this formal ${suffix}?`;
      const firstReply = await ask(firstQuestion);
      for (const text of [first.sourceText, first.key, file.sourcePath, "en-US", "fr-FR"]) {
        expect(firstReply).toContain(text);
      }
      expect(firstReply).not.toContain(second.sourceText);

      // The open chat covers part of the editor.
      await page
        .getByRole("button", { name: uiText(chatDockMessages.collapsePanel), exact: true })
        .click();
      await openRow(editorRow(page, second.sourceText));
      await page
        .getByRole("group", { name: uiText(chatDockMessages.tabListAriaLabel) })
        .getByRole("button", { name: firstQuestion, exact: true })
        .click();
      const secondQuestion = `And this one ${suffix}?`;
      const secondReply = await ask(secondQuestion);
      expect(secondReply).toContain(second.sourceText);
      expect(secondReply).toContain(second.key);
      expect(secondReply).not.toContain(first.sourceText);

      // The person's own messages hold only what they typed.
      expect(await readChatMessages(project.organizationId, "user")).toEqual([
        firstQuestion,
        secondQuestion,
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
