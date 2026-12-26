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
 * HL-2390: translating Notion pages and databases. An automation imports pages as files, and a push
 * writes approved translations to pages of their own. Notion is docker/notion-mock-e2e/server.mjs.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { notionSettingsMessages as settingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-notion-settings.messages";
import { notionPushUiMessages as pushMessages } from "@/lib/notion/notion-push-ui.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  addTool,
  changeToolSettings,
  formButton,
  readAutomation,
  startNewAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import { showView } from "../helpers/document-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  changeNotionPage,
  changeNotionSettings,
  connectNotion,
  NOTION_FILES_URL,
  type NotionAccount,
  type NotionDatabase,
  notionFilePath,
  type NotionPage,
  notionPage,
  notionPageLink,
  readNotionPage,
  readNotionPages,
  readNotionWrites,
  seedNotionAutomation,
  setNotionMode,
} from "../helpers/notion-fixture";
import { uiText } from "../helpers/ui-text";
import {
  approveFileTranslations,
  readFileStrings,
  readFileTranslations,
  runZendeskAutomation as runAutomation,
} from "../helpers/zendesk-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const paragraphs = (...text: string[]) => text.join("\n\n");

/** Approves French for the strings that hold one of these words, with the word replaced. */
async function approveWith(
  project: NativeProjectFixture,
  sourcePath: string,
  french: Record<string, string>,
) {
  const sources = [...(await readFileStrings(project.projectId, sourcePath)).keys()];
  const texts = sources.flatMap((source) => {
    const word = Object.keys(french).find((english) => source.startsWith(english));
    return word ? [[source, source.replace(word, french[word]!)]] : [];
  });
  await approveFileTranslations(project, sourcePath, "fr-FR", Object.fromEntries(texts));
  return sources;
}

/** Makes an automation on its page, and chooses one page or database in the dialog. */
async function createNotionAutomation(
  page: Page,
  project: NativeProjectFixture,
  title: string,
  kind?: "databases",
) {
  await startNewAutomation(page, project, "Translate pages");
  await addTool(page, uiText(formMessages.syncNotionTitle));
  await changeToolSettings(page, uiText(formMessages.syncNotionTitle), async () => {
    await formButton(page, uiText(settingsMessages.choose)).click();
    const picker = page.getByRole("dialog", { name: uiText(settingsMessages.dialogTitle) });
    if (kind) await picker.getByRole("radio", { name: uiText(settingsMessages[kind]) }).click();
    await picker.getByRole("checkbox", { name: title }).click({ timeout: UI_TIMEOUT_MS });
    await picker.getByRole("button", { name: uiText(settingsMessages.submit) }).click();
  });
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** A project with an automation that imports the given pages, or all pages of a database. */
async function provisionNotion(
  page: Page,
  account: Omit<NotionAccount, "id">,
  chosen: NotionPage[],
  settings?: Parameters<typeof seedNotionAutomation>[3],
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Notion E2E");
  const notion: NotionAccount = { id: randomUUID(), ...account };
  await connectNotion(owner, notion);
  const automation = await seedNotionAutomation(
    project,
    owner,
    chosen.map(({ id, title }) => ({ kind: "page", id, title })),
    settings,
  );
  const run = async (...sourcePaths: string[]) =>
    runAutomation(
      page,
      project,
      automation.id,
      sourcePaths.length > 0 ? { sourcePaths } : undefined,
    );
  const approve = (sourcePath: string, texts: Record<string, string>) =>
    approveFileTranslations(project, sourcePath, "fr-FR", texts);
  return { owner, project, notion, automation, run, approve };
}

describe("Notion pages", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.translate
  it(
    "imports a chosen page, and writes the approved translation to a page inside it",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Notion E2E");
      const picture = `/${randomUUID()}/box.png`;
      const returns = {
        ...notionPage(
          "Returns",
          paragraphs(
            "## Cost",
            "Free **for you**.",
            '<callout icon="💡">\nMind the date\n</callout>',
            `![The box](${NOTION_FILES_URL}${picture})`,
            '<link-preview url="https://example.com/x" />',
          ),
        ),
        icon: "📦",
      };
      const notion: NotionAccount = {
        id: randomUUID(),
        pages: [returns, notionPage("Holidays", "Nobody chose this.")],
        files: { [picture]: "a picture" },
      };
      await connectNotion(owner, notion);
      const sourcePath = notionFilePath(returns);

      const automationId = await createNotionAutomation(page, project, "Returns");
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          notion: {
            workosUserId: owner.workosUserId,
            sources: [{ kind: "page", id: returns.id, title: "Returns" }],
            overwriteRemoteChanges: false,
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: {
          importNotionPages: { imported: 1, failed: 0, leftOutBlocks: ["link-preview"] },
        },
      });

      // Nothing goes out before every text is approved.
      await openContentEditor(page, project, sourcePath);
      await showView(page, "grid");
      await saveDraft(page, editorRow(page, "Cost").first(), "Prix");
      await vi.waitFor(async () => {
        expect(await readFileTranslations(project.projectId, sourcePath)).toMatchObject({
          Cost: { text: "Prix" },
        });
      }, SAVED);
      const early = await runAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(early.output).toMatchObject({
        pushNotionTranslations: {
          pushedLocales: 0,
          outcomes: [{ locale: "fr-FR", status: "skipped", reason: "incomplete_translations" }],
        },
      });

      // The other strings hold the bold text as a placeholder.
      const sources = await approveWith(project, sourcePath, {
        Returns: "Retours",
        Free: "Gratuit",
        Mind: "Attention à",
        "The box": "La boîte",
      });
      await openContentEditor(page, project, sourcePath);
      await showView(page, "grid");
      await approveTranslation(editorRow(page, "Cost").first());
      await vi.waitFor(async () => {
        const saved = Object.values(await readFileTranslations(project.projectId, sourcePath));
        expect(saved.map(({ status }) => status)).toEqual(sources.map(() => "approved"));
      }, SAVED);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectDocumentsTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedDocuments, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: { pushNotionTranslations: { pushedLocales: 1, leftOutBlocks: ["link-preview"] } },
      });

      const translated = await readNotionPage(notion, "Retours (fr-FR)");
      expect(translated).toMatchObject({ parentId: returns.id, icon: "📦" });
      expect(translated.markdown.replace(/https:[^)]+\//, "")).toBe(
        paragraphs(
          "## Prix",
          "Gratuit **for you**.",
          '<callout icon="💡">\nAttention à the date\n</callout>',
          "![La boîte](box.png)",
        ),
      );
      // The picture is a copy, because the address of the first one belongs to its page.
      expect(translated.markdown).not.toContain(picture);
      expect(await readNotionPage(notion, "Returns")).toMatchObject({ markdown: returns.markdown });

      // The new page is inside the source page. That does not make it another text.
      const again = await runAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(again.output).toMatchObject({
        pushNotionTranslations: { outcomes: [{ status: "skipped", reason: "unchanged" }] },
      });
      expect((await runAutomation(page, project, automationId)).output).toMatchObject({
        importNotionPages: { imported: 0, skipped: 1 },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.again
  it(
    "asks for new translations only of what changed, and updates the same page",
    async () => {
      const page = getE2ePage();
      const returns = notionPage("Returns", paragraphs("Send it back.", "It is free."));
      const { project, notion, run, approve } = await provisionNotion(page, { pages: [returns] }, [
        returns,
      ]);
      const sourcePath = notionFilePath(returns);
      await run();
      await approve(sourcePath, {
        Returns: "Retours",
        "Send it back.": "Renvoyez-le.",
        "It is free.": "C'est gratuit.",
      });
      await run(sourcePath);
      const first = await readNotionPage(notion, "Retours (fr-FR)");

      // The page gets a new title and a new text. Its file and its translated page stay the same.
      await changeNotionPage(notion, returns, {
        title: "Send things back",
        markdown: paragraphs("Send it back.", "It costs 5 €."),
      });
      expect((await run(sourcePath)).output).toMatchObject({
        pushNotionTranslations: { outcomes: [{ status: "skipped", reason: "source_changed" }] },
      });
      expect((await run()).output).toMatchObject({ importNotionPages: { imported: 1 } });
      expect(await readFileTranslations(project.projectId, sourcePath)).toMatchObject({
        "Send it back.": { text: "Renvoyez-le.", status: "approved" },
      });
      await approve(sourcePath, {
        "Send things back": "Renvoyer",
        "It costs 5 €.": "Cela coûte 5 €.",
      });
      const before = (await readNotionWrites(notion)).length;
      await run(sourcePath);
      expect(await readNotionPage(notion, "Renvoyer (fr-FR)")).toMatchObject({
        id: first.id,
        markdown: paragraphs("Renvoyez-le.", "Cela coûte 5 €."),
      });
      // Only the changed text is written, so that comments on the others stay.
      const writes = (await readNotionWrites(notion)).slice(before);
      expect(writes.map(({ method, path }) => `${method} ${path}`)).toEqual([
        `PATCH /v1/pages/${first.id}`,
        `PATCH /v1/pages/${first.id}/markdown`,
      ]);
      expect(writes[1]!.body).toMatchObject({
        update_content: {
          content_updates: [{ old_str: "C'est gratuit.", new_str: "Cela coûte 5 €." }],
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.changed
  it(
    "keeps what someone wrote on a translated page until the automation may replace it",
    async () => {
      const page = getE2ePage();
      const returns = notionPage("Returns", "Send it back.");
      const { notion, automation, run, approve } = await provisionNotion(
        page,
        { pages: [returns] },
        [returns],
      );
      const sourcePath = notionFilePath(returns);
      const outcome = async () => {
        const { output } = await run(sourcePath);
        return (output as { pushNotionTranslations: { outcomes: object[] } }).pushNotionTranslations
          .outcomes[0];
      };
      await run();
      await approve(sourcePath, { Returns: "Retours", "Send it back.": "Renvoyez-le." });
      await run(sourcePath);
      const first = await readNotionPage(notion, "Retours (fr-FR)");

      await changeNotionPage(notion, first, { markdown: "Renvoyez-le vite !" });
      await approve(sourcePath, { "Send it back.": "Retournez-le." });
      expect(await outcome()).toMatchObject({ status: "skipped", reason: "changed_in_notion" });
      expect((await readNotionPage(notion, first.title)).markdown).toBe("Renvoyez-le vite !");

      await changeNotionSettings(automation, { overwriteRemoteChanges: true });
      expect(await outcome()).toMatchObject({ status: "translated" });
      expect((await readNotionPage(notion, first.title)).markdown).toBe("Retournez-le.");

      // Someone deleted the translated page. The next push makes another.
      await changeNotionPage(notion, first, { trashed: true });
      await approve(sourcePath, { "Send it back.": "Renvoyez-le." });
      expect(await outcome()).toMatchObject({ status: "translated" });
      const inside = (await readNotionPages(notion)).filter(({ parentId }) => parentId);
      expect(inside.map(({ markdown, trashed = false }) => ({ markdown, trashed }))).toEqual([
        { markdown: "Retournez-le.", trashed: true },
        { markdown: "Renvoyez-le.", trashed: false },
      ]);

      // The person took the access away, then the source page is gone.
      await setNotionMode(notion, "revoked");
      expect(await run()).toMatchObject({ status: "failed" });
      await setNotionMode(notion, "normal");
      await changeNotionPage(notion, returns, { trashed: true });
      expect(await run()).toMatchObject({
        status: "failed",
        output: { importNotionPages: { unavailable: ["Returns"] } },
      });
      expect(await outcome()).toMatchObject({
        status: "failed",
        reason: "The page is in the trash in Notion.",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.subpages
  it(
    "translates the pages inside a page, with links that lead to the translated ones",
    async () => {
      const page = getE2ePage();
      const guide = notionPage("Guide", "");
      const prices = notionPage("Prices", "Ask us.", guide);
      const hours = notionPage("Hours", "Nine to five.", guide);
      guide.markdown = `Look at [the prices](${notionPageLink(prices)}).`;
      const { project, notion, run } = await provisionNotion(
        page,
        { pages: [guide, prices, hours] },
        [guide],
        { includeSubpages: true },
      );
      expect((await run()).output).toMatchObject({ importNotionPages: { imported: 3 } });
      const [guidePath, pricesPath, hoursPath] = [guide, prices, hours].map((entry) =>
        notionFilePath(entry),
      );
      await approveWith(project, guidePath!, { Guide: "Le guide", "Look at": "Voyez" });
      await approveWith(project, pricesPath!, { Prices: "Les prix", "Ask us": "Demandez-nous" });
      const pushed = await run(guidePath!, pricesPath!, hoursPath!);
      expect(pushed.output).toMatchObject({
        pushNotionTranslations: { pushedLocales: 2, skippedLocales: 1 },
      });

      const french = await readNotionPage(notion, "Les prix (fr-FR)");
      expect(french).toMatchObject({ parentId: prices.id, markdown: "Demandez-nous." });
      const { markdown } = await readNotionPage(notion, "Le guide (fr-FR)");
      expect(markdown).toContain(`Voyez [the prices](https://www.notion.so/`);
      expect(markdown).toContain(french.id.replaceAll("-", ""));
      expect(markdown).not.toContain(prices.id.replaceAll("-", ""));
      // A page without a translation yet is mentioned as it is, and stays where it was.
      expect(markdown).toMatch(new RegExp(`<mention url="[^"]*${hours.id.replaceAll("-", "")}`));
      expect(await readNotionPage(notion, "Hours")).toMatchObject({ parentId: guide.id });

      // The translated pages are no source pages, also where they are inside one.
      expect((await run()).output).toMatchObject({
        importNotionPages: { imported: 0, skipped: 3 },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.notion > connect.cms.notion.database
  it(
    "translates the rows of a database into rows of their own",
    async () => {
      const page = getE2ePage();
      const products: NotionDatabase = {
        id: randomUUID(),
        title: "Products",
        columns: { Name: "title", Summary: "rich_text", Language: "select", Stage: "select" },
      };
      const row = (title: string, values: Record<string, string>, markdown = "") => ({
        ...notionPage(title, markdown),
        databaseId: products.id,
        values,
      });
      const tea = row(
        "Tea",
        { Summary: "Hot drink", Language: "English", Stage: "On sale" },
        "Dry.",
      );
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Notion E2E");
      const notion: NotionAccount = {
        id: randomUUID(),
        pages: [tea, row("Café", { Language: "French" }), row("", {})],
        databases: [products],
      };
      await connectNotion(owner, notion);
      const automationId = await createNotionAutomation(page, project, "Products", "databases");
      const run = async (...sourcePaths: string[]) =>
        runAutomation(
          page,
          project,
          automationId,
          sourcePaths.length > 0 ? { sourcePaths } : undefined,
        );

      expect((await run()).output).toMatchObject({
        importNotionPages: { imported: 1, skipped: 1, skippedOtherLanguage: 1, failed: 0 },
      });
      const sourcePath = notionFilePath(tea, "products/");
      await approveWith(project, sourcePath, { Tea: "Thé", "Hot drink": "Boisson", Dry: "Sec" });
      expect((await run(sourcePath)).output).toMatchObject({
        pushNotionTranslations: { pushedLocales: 1 },
      });
      expect(await readNotionPage(notion, "Thé")).toMatchObject({
        databaseId: products.id,
        markdown: "Sec.",
        values: { Summary: "Boisson", Language: "fr-FR", Stage: "On sale" },
      });
      expect((await run()).output).toMatchObject({
        importNotionPages: { imported: 0, skipped: 2, skippedOtherLanguage: 1 },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
