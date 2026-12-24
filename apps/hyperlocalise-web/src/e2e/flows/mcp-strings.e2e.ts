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
 * What an agent does with strings, reviews, tasks and queries through the MCP tools: each write is
 * read back from the database, with its history, and looked up in the editor or on its page. The
 * last test goes through the same tools as people who may not use them.
 */
import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorAdvancedFilterMessages } from "@/components/content-editor/queue/content-editor-advanced-filter.messages";
import { jobDetailEditableTitleMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/jobs/[jobId]/_components/job-detail-editable-title.messages";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/components/content-editor/editor/content-editor-comment-threads.messages";
import { contentEditorQueuePanelMessages as queueMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";
import type { CatReplaceApplyResponse } from "@/lib/go-svc/go-svc-cat-replace.types";

import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  filterQueue,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  seedStringsTask,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { commentThread, openPanel } from "../helpers/editor-actions";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openJobPage, readJob, seedJobChain } from "../helpers/job-page-fixture";
import {
  addAgentTeammate,
  expectRefusals,
  signInAgent,
  uploadJsonSource,
  type Refusal,
} from "../helpers/mcp-agent";
import { mcpToolJson } from "../helpers/mcp-client";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  openProjectQueries,
  readColumns,
  readProjectQueries,
  readQuery,
} from "../helpers/query-fixture";
import { link, readLinks, screenshotOf } from "../helpers/screenshot-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const DESIGN = "https://www.figma.com/file/e2e-checkout";
/** A valid id that no string, comment or revision has. */
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

type Revisions = {
  revisions: Array<{ id: string; text: string; isCurrent: boolean; operationId: string | null }>;
};
type Screenshots = {
  screenshots: Array<{ id: string; name: string; imageUrl: string }>;
};
type ActivityLogs = { activityLogs: Array<{ eventType: string; actor: string }> };
type BulkStatus = {
  updatedCount: number;
  failed: Array<{ externalStringId: string; error: string }>;
};

/** A new workspace with a seeded file in French and German, and an agent signed in as its admin. */
async function provisionStrings(strings: readonly SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(admin, strings, {
    targetLocales: [FRENCH, GERMAN],
  });
  const agent = await signInAgent(page, admin);
  const { sourcePath, keyIds } = file;
  const inFile = { project: project.projectId, sourcePath };
  return { page, admin, project, agent, sourcePath, keyIds, inFile };
}

/** The strings of a project by key, with what a manager sets on them. */
async function readKeys(projectId: string) {
  const keys = schema.projectTranslationKeys;
  const rows = await db
    .select({
      key: keys.key,
      sourceText: keys.sourceText,
      isHidden: keys.isHidden,
      tags: keys.tags,
      maxLength: keys.maxLength,
      designUrl: keys.designUrl,
    })
    .from(keys)
    .where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

/** The ids of the strings locked in French. */
async function readLockedIds(projectId: string) {
  const locks = schema.projectContentEditorSegmentLocks;
  const rows = await db
    .select({ id: locks.externalStringId })
    .from(locks)
    .where(and(eq(locks.projectId, projectId), eq(locks.targetLocale, FRENCH)));
  return rows.map(({ id }) => id);
}

/** Every revision of a string's French translation, oldest first. */
async function readHistory(keyId: string) {
  const revisions = schema.projectTranslationRevisions;
  return db
    .select({ text: revisions.text, status: revisions.status })
    .from(revisions)
    .innerJoin(
      schema.projectTranslations,
      eq(schema.projectTranslations.id, revisions.translationId),
    )
    .where(
      and(
        eq(revisions.translationKeyId, keyId),
        eq(schema.projectTranslations.targetLocale, FRENCH),
      ),
    )
    .orderBy(asc(revisions.createdAt), asc(revisions.id));
}

/**
 * Replaces a word in the French translations of these strings, as Find and replace in the editor
 * does, and returns the operation that undoes it. No MCP tool writes many strings as one operation.
 */
async function replaceInEditor(
  person: EmulatorIdentity,
  { projectId, sourcePath }: { projectId: string; sourcePath: string },
  change: { find: string; replace: string; externalStringIds: string[] },
) {
  const { status, body } = await requestAs(
    { identity: person },
    "POST",
    `/projects/${projectId}/files/detail/cat/replace`,
    { sourcePath, targetLocale: FRENCH, ...change },
  );
  expect(status, JSON.stringify(body)).toBe(200);
  const { operationId } = body as unknown as CatReplaceApplyResponse;
  expect(operationId).toEqual(expect.any(String));
  return operationId!;
}

describe("MCP tools for strings, review, tasks and queries", () => {
  useE2eBrowser();

  // @journey dev.assistant-strings
  it(
    "changes the source text, tags and limit of strings, and hides and locks them",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "MCP strings E2E");
      const { projectId } = project;
      const agent = await signInAgent(page, admin);
      const sourcePath = "locales/checkout.json";
      // Only the strings of an uploaded file have a source text that can be changed.
      const ids = await uploadJsonSource(agent, projectId, sourcePath, {
        cart: "Your cart",
        greeting: "Hello {name}",
        legacy: "Old checkout",
        brand: "Pay with Acme",
      });
      const inFile = { project: projectId, sourcePath };
      const update = (key: string, targetText: string) => ({
        projectId,
        translationKeyId: ids[key]!,
        targetLocale: FRENCH,
        targetText,
      });
      await mcpToolJson(agent, "update_translation", update("brand", "Payer avec Acme"));

      await expectRefusals(agent, "admin before the project allows it", [
        [
          "set_source_text",
          { ...inFile, externalStringId: ids.cart, sourceText: "Your basket" },
          "source_text_not_editable",
        ],
      ]);
      await mcpToolJson(agent, "update_editor_behavior", {
        project: projectId,
        sourceTextEditable: true,
      });
      await mcpToolJson(agent, "set_source_text", {
        ...inFile,
        externalStringId: ids.cart,
        sourceText: "Your basket",
      });
      await mcpToolJson(agent, "set_string_tags", {
        ...inFile,
        externalStringIds: [ids.cart, ids.greeting],
        addTags: ["checkout", "home"],
      });
      await mcpToolJson(agent, "set_string_tags", {
        ...inFile,
        externalStringIds: [ids.cart],
        removeTags: ["home"],
      });
      for (const key of ["cart", "greeting"]) {
        await mcpToolJson(agent, "set_string_max_length", {
          ...inFile,
          externalStringId: ids[key],
          maxLength: 14,
        });
      }
      await mcpToolJson(agent, "set_string_hidden", {
        ...inFile,
        externalStringIds: [ids.legacy],
        isHidden: true,
      });
      await mcpToolJson(agent, "set_string_locked", {
        ...inFile,
        targetLocale: FRENCH,
        externalStringIds: [ids.brand],
        isLocked: true,
      });

      expect(await readKeys(projectId)).toMatchObject({
        cart: { sourceText: "Your basket", tags: ["checkout"], maxLength: 14, isHidden: false },
        greeting: { sourceText: "Hello {name}", maxLength: 14, isHidden: false },
        legacy: { sourceText: "Old checkout", tags: [], maxLength: null, isHidden: true },
        brand: { sourceText: "Pay with Acme", tags: [], maxLength: null, isHidden: false },
      });
      expect((await readKeys(projectId)).greeting!.tags.toSorted()).toEqual(["checkout", "home"]);
      expect(await readLockedIds(projectId)).toEqual([ids.brand]);

      await expectRefusals(agent, "admin", [
        ["update_translation", update("legacy", "Ancien paiement"), "translation_not_found"],
        ["update_translation", update("brand", "Payez avec Acme"), "translation_locked"],
        ["update_translation", update("greeting", "Bonjour"), "invalid_translation"],
        // 25 characters, and the string takes 14.
        ["update_translation", update("cart", "Votre panier de commandes"), "qa_must_fix_failed"],
        [
          "update_translation",
          { ...update("cart", "Votre panier de commandes"), approve: true },
          "qa_must_fix_failed",
        ],
      ]);
      expect(await readTranslations(projectId)).toEqual({
        brand: { text: "Payer avec Acme", status: "draft" },
      });
      await mcpToolJson(agent, "update_translation", update("cart", "Votre panier"));
      expect(await readTranslations(projectId)).toMatchObject({
        cart: { text: "Votre panier", status: "draft" },
      });

      await openContentEditor(page, project, sourcePath);
      await openRow(editorRow(page, "Your basket"));
      await openPanel(page, "key");
      await page
        .getByRole("button", { name: "Remove tag checkout", exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await filterQueue(
        page,
        contentEditorAdvancedFilterMessages.visibility,
        uiText(queueMessages.filterNotHidden),
      );
      await editorRow(page, "Old checkout").waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
      expect(await editorRow(page, "Your basket").count()).toBe(1);

      // The same tools show and unlock them again.
      await mcpToolJson(agent, "set_string_hidden", {
        ...inFile,
        externalStringIds: [ids.legacy],
        isHidden: false,
      });
      await mcpToolJson(agent, "set_string_locked", {
        ...inFile,
        targetLocale: FRENCH,
        externalStringIds: [ids.brand],
        isLocked: false,
      });
      await mcpToolJson(agent, "update_translations", {
        projectId,
        updates: [update("legacy", "Ancien paiement"), update("brand", "Payez avec Acme")],
      });
      expect(await readTranslations(projectId)).toMatchObject({
        legacy: { text: "Ancien paiement" },
        brand: { text: "Payez avec Acme" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-screenshot
  it(
    "adds a screenshot to one string, looks at it, and shows it to the translator",
    async () => {
      const { page, admin, project, agent, sourcePath, keyIds, inFile } = await provisionStrings([
        { key: "pay", sourceText: "Pay now", text: "Payer" },
        { key: "cancel", sourceText: "Cancel order", text: "Annuler" },
      ]);
      const { projectId, organizationId } = project;
      const pay = { ...inFile, externalStringId: keyIds.pay };
      const cancel = { ...inFile, externalStringId: keyIds.cancel };
      const image = screenshotOf("Checkout", [{ text: "Pay now", at: [10, 20, 30, 8] }]);
      const upload = { filename: image.name, contentBase64: image.buffer.toString("base64") };
      expect(await mcpToolJson<Screenshots>(agent, "get_visual_context", pay)).toEqual({
        screenshots: [],
      });

      const missing = { ...inFile, externalStringId: MISSING_ID };
      const lookOnly = await addAgentTeammate(page, admin, organizationId, "member");
      await expectRefusals(agent, "admin", [
        ["upload_visual_context", { ...pay, ...upload, filename: "checkout.gif" }, "invalid_input"],
        ["upload_visual_context", { ...missing, ...upload }, "cat_segment_not_found"],
      ]);
      await expectRefusals(lookOnly.agent, "member", [
        ["upload_visual_context", { ...pay, ...upload }, "forbidden"],
      ]);
      expect(await readLinks(projectId)).toEqual([]);

      const uploaded = await mcpToolJson<Screenshots>(agent, "upload_visual_context", {
        ...pay,
        ...upload,
      });
      expect(uploaded.screenshots).toMatchObject([{ name: "Checkout" }]);
      expect(await readLinks(projectId)).toEqual([link("pay", "manual", null)]);

      // Somebody else's agent gets the same picture, and the other string has none.
      const seen = await mcpToolJson<Screenshots>(lookOnly.agent, "get_visual_context", pay);
      expect(seen.screenshots.map(({ id }) => id)).toEqual([uploaded.screenshots[0]!.id]);
      const picture = await fetch(seen.screenshots[0]!.imageUrl);
      expect(picture.status).toBe(200);
      expect(Buffer.from(await picture.arrayBuffer()).equals(image.buffer)).toBe(true);
      expect(await mcpToolJson<Screenshots>(agent, "get_visual_context", cancel)).toEqual({
        screenshots: [],
      });

      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      await openContentEditor(page, project, sourcePath);
      await openRow(editorRow(page, "Pay now"));
      await openPanel(page, "visual");
      await page
        .locator('figure img[alt="Checkout"]')
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-review
  it(
    "approves several strings at once, and says which ones it could not approve",
    async () => {
      const { page, project, agent, sourcePath, keyIds, inFile } = await provisionStrings([
        { key: "pay", sourceText: "Pay now", text: "Payer" },
        { key: "cancel", sourceText: "Cancel order", text: "Annuler" },
        { key: "help", sourceText: "Need help?", text: "Aide" },
        { key: "locked", sourceText: "Pay with Acme", text: "Payer avec Acme" },
        { key: "long", sourceText: "Save", text: "Enregistrer tout", maxLength: 8 },
        { key: "empty", sourceText: "Contact us" },
      ]);
      const { projectId } = project;
      await mcpToolJson(agent, "set_string_locked", {
        ...inFile,
        targetLocale: FRENCH,
        externalStringIds: [keyIds.locked],
        isLocked: true,
      });

      const result = await mcpToolJson<BulkStatus>(agent, "bulk_update_status", {
        ...inFile,
        targetLocale: FRENCH,
        externalStringIds: [...Object.values(keyIds), MISSING_ID],
        status: "approved",
      });
      expect(result.updatedCount).toBe(3);
      const errors = Object.fromEntries(
        result.failed.map(({ externalStringId, error }) => [externalStringId, error]),
      );
      expect(errors).toEqual({
        [keyIds.locked!]: "cat_segment_locked",
        [keyIds.long!]: "qa_must_fix_failed",
        [keyIds.empty!]: expect.any(String),
        [MISSING_ID]: expect.any(String),
      });
      expect(await readTranslations(projectId)).toEqual({
        pay: { text: "Payer", status: "approved" },
        cancel: { text: "Annuler", status: "approved" },
        help: { text: "Aide", status: "approved" },
        locked: { text: "Payer avec Acme", status: "needs_review" },
        long: { text: "Enregistrer tout", status: "needs_review" },
      });
      expect((await readHistory(keyIds.pay!)).at(-1)).toEqual({
        text: "Payer",
        status: "approved",
      });

      await openContentEditor(page, project, sourcePath);
      await editorRow(page, "Annuler").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-review
  it(
    "restores an earlier translation, undoes a change of many strings, and logs who did what",
    async () => {
      const { page, admin, project, agent, sourcePath, keyIds, inFile } = await provisionStrings([
        { key: "cart", sourceText: "Your cart", text: "Votre chariot" },
        { key: "empty", sourceText: "Your cart is empty", text: "Votre chariot est vide" },
        { key: "open", sourceText: "Open your cart", text: "Ouvrir le chariot" },
      ]);
      const { projectId } = project;
      const inFrench = { ...inFile, targetLocale: FRENCH };
      const cart = { ...inFrench, externalStringId: keyIds.cart };
      const write = (key: string, targetText: string) =>
        mcpToolJson(agent, "update_translation", {
          projectId,
          translationKeyId: keyIds[key],
          targetLocale: FRENCH,
          targetText,
        });

      await write("cart", "Panier");
      await write("cart", "Mon panier");
      const { revisions } = await mcpToolJson<Revisions>(agent, "list_revisions", cart);
      expect(revisions[0]).toMatchObject({ text: "Mon panier", isCurrent: true });
      const earlier = revisions.find(({ text }) => text === "Panier")!;
      await expectRefusals(agent, "admin with an old list of revisions", [
        [
          "restore_revision",
          { ...cart, revisionId: earlier.id, expectedCurrentRevisionId: earlier.id },
          "cat_revision_conflict",
        ],
      ]);
      await mcpToolJson(agent, "restore_revision", {
        ...cart,
        revisionId: earlier.id,
        expectedCurrentRevisionId: revisions[0]!.id,
      });
      expect(await readTranslations(projectId)).toMatchObject({ cart: { text: "Panier" } });
      expect((await readHistory(keyIds.cart!)).map(({ text }) => text).slice(-3)).toEqual([
        "Panier",
        "Mon panier",
        "Panier",
      ]);

      const replaced = [keyIds.empty!, keyIds.open!];
      const operationId = await replaceInEditor(
        admin,
        { projectId, sourcePath },
        { find: "chariot", replace: "panier", externalStringIds: replaced },
      );
      expect(await readTranslations(projectId)).toMatchObject({
        empty: { text: "Votre panier est vide" },
        open: { text: "Ouvrir le panier" },
      });
      // The agent finds the operation in the history of any string it changed.
      const history = await mcpToolJson<Revisions>(agent, "list_revisions", {
        ...inFrench,
        externalStringId: keyIds.open,
      });
      expect(history.revisions[0]).toMatchObject({ operationId, isCurrent: true });
      // Somebody changes one of the strings before the undo, so that one stays.
      await write("open", "Voir le panier");
      expect(
        await mcpToolJson(agent, "undo_operation", { ...inFrench, operationId }),
      ).toMatchObject({ restoredCount: 1, skippedChangedCount: 1 });
      expect(await readTranslations(projectId)).toMatchObject({
        cart: { text: "Panier" },
        empty: { text: "Votre chariot est vide" },
        open: { text: "Voir le panier" },
      });
      await expectRefusals(agent, "admin", [
        ["undo_operation", { ...inFrench, operationId: "missing" }, "cat_operation_not_found"],
      ]);

      await mcpToolJson(agent, "bulk_update_status", {
        ...inFrench,
        externalStringIds: [keyIds.cart],
        status: "approved",
      });
      const [person] = await db
        .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
        .from(schema.users)
        .where(eq(schema.users.id, project.userId));
      await vi.waitFor(
        async () => {
          const { activityLogs } = await mcpToolJson<ActivityLogs>(agent, "list_activity_logs", {
            ...inFile,
            segmentId: keyIds.cart,
          });
          expect(activityLogs).toEqual(
            expect.arrayContaining([
              // A translation tool writes as the agent, and the review tools as the person.
              expect.objectContaining({ actor: "Agent" }),
              expect.objectContaining({ actor: `${person!.firstName} ${person!.lastName}` }),
            ]),
          );
        },
        { timeout: UI_TIMEOUT_MS, interval: 500 },
      );

      await openContentEditor(page, project, sourcePath);
      await editorRow(page, "Voir le panier").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-strings
  it(
    "resolves a comment and adds a design link that a translator sees",
    async () => {
      const { page, admin, project, agent, sourcePath, keyIds, inFile } = await provisionStrings([
        { key: "pay", sourceText: "Pay now", text: "Payer" },
      ]);
      const { organizationId, projectId } = project;
      const question = "Is this a button?";
      const { comment } = await mcpToolJson<{ comment: { id: string } }>(
        agent,
        "add_translation_comment",
        { projectId, translationKeyId: keyIds.pay, targetLocale: FRENCH, text: question },
      );
      await mcpToolJson(agent, "resolve_comment", { ...inFile, comment: comment.id });
      const [stored] = await db
        .select({
          text: schema.projectTranslationComments.text,
          resolvedAt: schema.projectTranslationComments.resolvedAt,
        })
        .from(schema.projectTranslationComments)
        .where(eq(schema.projectTranslationComments.id, comment.id));
      expect(stored).toEqual({ text: question, resolvedAt: expect.any(Date) });

      const pay = { ...inFile, externalStringId: keyIds.pay };
      await mcpToolJson(agent, "set_segment_design_url", { ...pay, designUrl: DESIGN });
      await expectRefusals(agent, "admin", [
        [
          "set_segment_design_url",
          { ...pay, designUrl: "javascript:alert(1)" },
          "invalid_design_url",
        ],
      ]);
      expect(await readKeys(projectId)).toMatchObject({ pay: { designUrl: DESIGN } });

      const lookup = { ...inFile, key: "pay", text: "Pay now" };
      expect(
        await mcpToolJson(agent, "find_string_context", { ...lookup, cachedOnly: true }),
      ).toEqual({ summary: null, cached: true });
      // A new lookup reads the project's code, and this project has no repository (HL-2083).
      await expectRefusals(agent, "admin", [
        ["find_string_context", lookup, "repository_not_enabled"],
      ]);

      await addAgentTeammate(page, admin, organizationId, "translator");
      await openContentEditor(page, project, sourcePath);
      await openRow(editorRow(page, "Pay now"));
      await openPanel(page, "key");
      await page
        .getByRole("link", { name: "Open design figma.com" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openPanel(page, "comments");
      await commentThread(page, question)
        .getByText(uiPattern(threadMessages.resolvedBy))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-task
  it(
    "changes a task's due date and assignee, and cancels a running job",
    async () => {
      const { page, admin, project, agent, keyIds } = await provisionStrings([
        { key: "pay", sourceText: "Pay now", text: "Payer" },
      ]);
      const { organizationId } = project;
      const translator = await addAgentTeammate(page, admin, organizationId, "translator");
      const taskId = await seedStringsTask(project, {
        ownerUserId: project.userId,
        keyIds: [keyIds.pay!],
      });
      const [runningId] = await seedJobChain(project, {
        createdByUserId: project.userId,
        keyIds: [keyIds.pay!],
        steps: [{ kind: "agent", status: "running", title: "AI translation" }],
      });
      const changes = {
        title: "Translate the checkout",
        dueAt: "2030-01-05T09:00:00.000Z",
        ownerUserId: translator.userId,
      };

      await expectRefusals(translator.agent, "translator", [
        ["update_job", { jobId: taskId, ...changes }, "job_not_found"],
        ["cancel_job", { jobId: runningId }, "job_not_found"],
      ]);
      await mcpToolJson(agent, "update_job", { jobId: taskId, ...changes });
      expect(await readJob(taskId)).toMatchObject({
        ownerUserId: translator.userId,
        dueAt: new Date(changes.dueAt),
        title: changes.title,
      });
      await mcpToolJson(agent, "cancel_job", { jobId: runningId });
      expect(await readJob(runningId!)).toMatchObject({ status: "cancelled" });
      expect(await readJob(taskId)).toMatchObject({ status: "waiting_for_review" });
      await expectRefusals(agent, "admin", [
        ["cancel_job", { jobId: runningId }, "job_action_unavailable"],
      ]);

      // The browser is signed in as the translator, who owns the task now.
      await openJobPage(page, project, taskId);
      const title = page.getByRole("textbox", {
        name: uiText(jobDetailEditableTitleMessages.titleAriaLabel),
      });
      await expect.poll(() => title.inputValue(), { timeout: UI_TIMEOUT_MS }).toBe(changes.title);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-query
  it(
    "reads the query columns, changes several queries, and imports more from a file",
    async () => {
      const { page, admin, project, agent } = await provisionStrings([]);
      const { organizationId, projectId, userId } = project;
      const first = await addQuery(project, { title: "What is a basket?" });
      const second = await addQuery(project, { title: "Is Pay a verb?" });
      const target = { project: projectId };

      const { columns } = await mcpToolJson<{ columns: Array<{ id: string; key: string }> }>(
        agent,
        "issue_columns",
        target,
      );
      expect(columns.map(({ key }) => key)).toEqual(
        (await readColumns(projectId)).map(({ key }) => key),
      );

      const ids = [first.id, second.id];
      expect(
        await mcpToolJson(agent, "bulk_queries", {
          ...target,
          ids: [...ids, MISSING_ID],
          action: "assign",
          assignee: userId,
        }),
      ).toMatchObject({
        requested: 3,
        succeeded: 2,
        failed: 1,
        failures: [{ issueId: MISSING_ID, error: expect.any(String) }],
      });
      await mcpToolJson(agent, "bulk_queries", {
        ...target,
        ids,
        action: "set_priority",
        priority: "P1",
      });
      for (const id of ids) {
        expect(await readQuery(id)).toMatchObject({ assigneeUserId: userId, priority: "P1" });
      }

      const csv = {
        ...target,
        content: "Question,Details\nWho is Acme?,A partner\nIs Total a noun?,\n",
        mapping: JSON.stringify([
          { csvHeader: "Question", target: { kind: "system", field: "title" } },
          { csvHeader: "Details", target: { kind: "system", field: "description" } },
        ]),
      };
      expect(await mcpToolJson(agent, "import_queries", { ...csv, dryRun: true })).toMatchObject({
        dryRun: true,
        totalRows: 2,
      });
      expect(await readProjectQueries(projectId)).toHaveLength(2);
      expect(await mcpToolJson(agent, "import_queries", csv)).toMatchObject({
        dryRun: false,
        created: 2,
      });
      const titles = [first.title, second.title, "Who is Acme?", "Is Total a noun?"];
      const stored = await readProjectQueries(projectId);
      expect(stored.map(({ title }) => title)).toEqual(titles);
      expect(stored[2]).toMatchObject({ description: "A partner" });

      const queriesPage = await openProjectQueries(page, project);
      await queriesPage
        .getByRole("link")
        .filter({ hasText: "Who is Acme?" })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const member = await addAgentTeammate(page, admin, organizationId, "member");
      await expectRefusals(member.agent, "member", [["import_queries", csv, "forbidden"]]);
      expect(await readProjectQueries(projectId)).toHaveLength(4);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.assistant-access
  it(
    "gives a translator, a reviewer and a developer what the editor gives them",
    async () => {
      const { page, admin, project, agent, sourcePath, keyIds, inFile } = await provisionStrings([
        { key: "mine", sourceText: "Pay now", text: "Payer" },
        { key: "other", sourceText: "Cancel order", text: "Annuler" },
        { key: "another", sourceText: "Cancel delivery", text: "Annuler la livraison" },
      ]);
      const { organizationId, projectId } = project;
      await mcpToolJson(agent, "update_editor_behavior", {
        project: projectId,
        sourceTextEditable: true,
      });
      const { comment } = await mcpToolJson<{ comment: { id: string } }>(
        agent,
        "add_translation_comment",
        {
          projectId,
          translationKeyId: keyIds.mine,
          targetLocale: FRENCH,
          text: "Please keep it short",
        },
      );
      const operationId = await replaceInEditor(
        admin,
        { projectId, sourcePath },
        {
          find: "Annuler",
          replace: "Abandonner",
          externalStringIds: [keyIds.other!, keyIds.another!],
        },
      );
      const { revisions } = await mcpToolJson<Revisions>(agent, "list_revisions", {
        ...inFile,
        targetLocale: FRENCH,
        externalStringId: keyIds.other,
      });
      const before = {
        keys: await readKeys(projectId),
        translations: await readTranslations(projectId),
      };

      const one = { ...inFile, externalStringId: keyIds.mine };
      const many = { ...inFile, externalStringIds: [keyIds.mine] };
      const inFrench = { targetLocale: FRENCH };
      const sourceText: Refusal = [
        "set_source_text",
        { ...one, sourceText: "Pay today" },
        "forbidden",
      ];
      const tags: Refusal = ["set_string_tags", { ...many, addTags: ["mine"] }, "forbidden"];
      const design: Refusal = [
        "set_segment_design_url",
        { ...one, designUrl: DESIGN },
        "forbidden",
      ];
      const manage: Refusal[] = [
        ["set_string_hidden", { ...many, isHidden: true }, "forbidden"],
        ["set_string_locked", { ...many, ...inFrench, isLocked: true }, "forbidden"],
        ["set_string_max_length", { ...one, maxLength: 5 }, "forbidden"],
      ];
      const resolve: Refusal = ["resolve_comment", { ...inFile, comment: comment.id }, "forbidden"];
      const approve = { ...many, ...inFrench, status: "approved" };
      const refusedApproval = {
        updatedCount: 0,
        failed: [{ externalStringId: keyIds.mine, error: "forbidden" }],
      };

      const translator = await addAgentTeammate(page, admin, organizationId, "translator");
      await seedStringsTask(project, {
        ownerUserId: translator.userId,
        keyIds: [keyIds.mine!],
        targetLocales: [FRENCH],
      });
      const draft = (key: string, targetLocale: string) => ({
        projectId,
        translationKeyId: keyIds[key]!,
        targetLocale,
        targetText: "Brouillon",
      });
      const outside = { ...inFile, ...inFrench, externalStringId: keyIds.other };
      await expectRefusals(translator.agent, "translator", [
        sourceText,
        tags,
        design,
        ...manage,
        resolve,
        ["update_translation", draft("other", FRENCH), "outside_assigned_task"],
        ["update_translation", draft("mine", GERMAN), "outside_assigned_task"],
        [
          "restore_revision",
          { ...outside, revisionId: revisions.at(-1)!.id },
          "outside_assigned_task",
        ],
      ]);
      expect(await mcpToolJson(translator.agent, "bulk_update_status", approve)).toMatchObject(
        refusedApproval,
      );

      const member = await addAgentTeammate(page, admin, organizationId, "member");
      await expectRefusals(member.agent, "member", [
        ["undo_operation", { ...inFile, ...inFrench, operationId }, "forbidden"],
        ["find_string_context", { ...inFile, key: "mine", text: "Pay now" }, "forbidden"],
        ["restore_revision", { ...outside, revisionId: revisions.at(-1)!.id }, "forbidden"],
      ]);
      const reviewer = await addAgentTeammate(page, admin, organizationId, "reviewer");
      await expectRefusals(reviewer.agent, "reviewer", [sourceText, tags, design, ...manage]);
      const developer = await addAgentTeammate(page, admin, organizationId, "developer");
      await expectRefusals(developer.agent, "developer", [...manage, resolve]);
      expect(await mcpToolJson(developer.agent, "bulk_update_status", approve)).toMatchObject(
        refusedApproval,
      );

      expect({
        keys: await readKeys(projectId),
        translations: await readTranslations(projectId),
      }).toEqual(before);
      expect(await readLockedIds(projectId)).toEqual([]);

      // What each of them may do.
      await mcpToolJson(translator.agent, "update_translation", draft("mine", FRENCH));
      expect(await readTranslations(projectId)).toMatchObject({
        mine: { text: "Brouillon", status: "draft" },
      });
      await mcpToolJson(reviewer.agent, "resolve_comment", { ...inFile, comment: comment.id });
      expect(await mcpToolJson(reviewer.agent, "bulk_update_status", approve)).toMatchObject({
        updatedCount: 1,
        failed: [],
      });
      expect(await readTranslations(projectId)).toMatchObject({
        mine: { text: "Brouillon", status: "approved" },
      });
      await mcpToolJson(developer.agent, "set_string_tags", { ...many, addTags: ["mine"] });
      await mcpToolJson(developer.agent, "set_segment_design_url", { ...one, designUrl: DESIGN });
      expect(await readKeys(projectId)).toMatchObject({
        mine: { tags: ["mine"], designUrl: DESIGN },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
