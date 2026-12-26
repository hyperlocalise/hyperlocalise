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
 * Intercom: connect in the sign-in window, import Help Center articles as files, and push approved
 * translations back as drafts. Intercom is docker/intercom-mock-e2e, at its real addresses.
 */

import { toolValuesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-tool-values.messages";
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { intercomConnectionPanelMessages as panelMessages } from "@/packages/integrations/connecting-marketing-tools/intercom-connection-panel.messages";
import { db, schema } from "@/lib/database/client";
import { INTERCOM_PIPES_SLUG } from "@/lib/intercom/constants";
import { intercomPushUiMessages as pushMessages } from "@/lib/intercom/intercom-push-ui.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  addTool,
  changeToolSettings,
  tickToolContent,
  chooseFormMenuItem,
  formButton,
  readAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  saveDraft,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import { showView } from "../helpers/document-fixture";
import {
  connectIntercom,
  deleteIntercomArticle,
  editIntercomArticle,
  INTERCOM_HELP_CENTER,
  type IntercomArticle,
  intercomPath,
  type IntercomSettings,
  type IntercomText,
  loadIntercomWorkspace,
  publishIntercomArticle,
  readIntercomArticles,
  readIntercomToken,
  requestHelpCenters,
  runIntercomAutomation,
  seedIntercomAutomation,
  setIntercomMode,
} from "../helpers/intercom-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const HARBOUR = "100";
const HARBOUR_PATH = intercomPath("harbour");
const TITLE = "md.frontmatter/title";
const BODY = "md.Paragraph[0]/line[0]";
/** Long before a test starts, so that an edit in the test is newer. */
const LAST_YEAR = Date.UTC(2025, 0, 1) / 1000;

const text = (title: string, body: string, fields: Partial<IntercomText> = {}): IntercomText => ({
  title,
  body_markdown: body,
  updated_at: LAST_YEAR,
  ...fields,
});

const harbourArticle = (contents: Record<string, IntercomText> = {}): IntercomArticle => ({
  id: HARBOUR,
  parent_ids: [11],
  contents: { en: text("Harbour", "Open daily"), ...contents },
});

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([key, value]) => [
      key,
      { text: value, status: "approved" as const },
    ]),
  );

/** A project with an automation that imports these articles with the owner's connection. */
async function provisionIntercom(
  page: Page,
  articles: IntercomArticle[],
  {
    locales = ["en", "fr"],
    targetLocales,
    ...settings
  }: { locales?: string[]; targetLocales?: string[] } & Omit<
    IntercomSettings,
    "helpCenterLocales" | "targetLocales"
  > = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Intercom E2E", { targetLocales });
  const token = await connectIntercom(owner);
  await loadIntercomWorkspace(token, articles, { locales });
  const automationId = await seedIntercomAutomation(project, owner, {
    helpCenterLocales: locales,
    ...settings,
  });
  const run = (push?: { sourcePaths: string[] }) =>
    runIntercomAutomation(page, project, automationId, push);
  return { owner, project, token, automationId, run };
}

/** Opens the article in the editor as a list of strings. Markdown opens as a document. */
async function openArticle(page: Page, project: NativeProjectFixture) {
  await openContentEditor(page, project, HARBOUR_PATH);
  await showView(page, "grid");
  await editorRow(page, "Harbour").first().waitFor({ timeout: UI_TIMEOUT_MS });
}

describe("Intercom", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.connect
  it(
    "connects a workspace in Europe, and says so when Intercom no longer accepts the connection",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, connect, manage } = integrationRow(page, INTERCOM_PIPES_SLUG);

      await connect.click({ timeout: UI_TIMEOUT_MS });
      // The emulator's own page, so there is no app message for this label.
      await page
        .getByRole("button", { name: "Allow", exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await manage.waitFor({ timeout: UI_TIMEOUT_MS });
      const token = await readIntercomToken(owner);
      await loadIntercomWorkspace(token, [harbourArticle()], { region: "eu" });

      await waitForSettledPage(page);
      await manage.click();
      await settings
        .getByText(INTERCOM_HELP_CENTER.name, { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await requestHelpCenters({ identity: owner })).toMatchObject({
        status: 200,
        body: { restEndpoint: "eu", helpCenters: [{ id: INTERCOM_HELP_CENTER.id }] },
      });

      await setIntercomMode(token, "expired");
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      await manage.click();
      // The server writes this sentence, so there is no app message for it.
      await settings
        .getByText("Disconnect Intercom, then connect it again.")
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestHelpCenters({ identity: owner })).status).toBe(401);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.publish
  it(
    "imports articles, and pushes a translation back from the editor as a draft once it is approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Intercom E2E");
      const body = (read: string, guide: string, heading: string, item: string, map: string) =>
        [
          `## ${heading}`,
          `${read}[${guide}](https://harbour.example/tides).`,
          `- ${item}`,
          `![${map}](https://harbour.example/map.png)`,
        ].join("\n\n");
      const token = await connectIntercom(owner);
      await loadIntercomWorkspace(token, [
        harbourArticle({
          en: text("Harbour", body("Read the ", "tide guide", "Summer", "Open daily", "Map"), {
            description: "When we are open",
          }),
        }),
        { ...harbourArticle({ en: text("Boats", "Boats to rent") }), id: "200", parent_ids: [12] },
      ]);

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate articles");
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the articles.");
      await addTool(page, uiText(formMessages.syncIntercomTitle));
      // The form picks the only Help Center by itself. Only one of its collections is imported.
      await changeToolSettings(page, uiText(formMessages.syncIntercomTitle), async () => {
        await tickToolContent(page, uiText(toolValuesMessages.collections), "Visits");
      });
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          intercom: {
            restEndpoint: "us",
            helpCenterId: INTERCOM_HELP_CENTER.id,
            helpCenterLocales: ["en", "fr"],
            collectionIds: ["11"],
            sourceLocale: "en",
            existingTranslationPolicy: "seed_empty",
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importIntercomArticles: { imported: 1, failed: 0 } },
      });

      // The link and the image keep the source's tags. The title is typed in the editor.
      const { projectTranslationKeys: keys } = schema;
      const sources = await db
        .select({ key: keys.key, text: keys.sourceText })
        .from(keys)
        .where(eq(keys.projectId, project.projectId));
      const translate = (source: string) =>
        [
          ["When we are open", "Nos horaires"],
          ["Summer", "Été"],
          ["Read the ", "Lisez le "],
          ["tide guide", "guide des marées"],
          ["Open daily", "Ouvert tous les jours"],
          ["Map", "Plan"],
        ].reduce((result, [from, to]) => result.replace(from!, to!), source);
      await seedTranslations(
        project,
        "fr-FR",
        Object.fromEntries(
          sources
            .filter(({ key }) => key !== TITLE)
            .map(({ key, text: source }) => [key, { text: translate(source), status: "draft" }]),
        ),
      );
      await openArticle(page, project);
      await saveDraft(page, editorRow(page, "Harbour").first(), "Le port");
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(6);
      }, SAVED);

      // Nothing goes out before every text is approved.
      const before = await readIntercomArticles(token);
      const early = await runIntercomAutomation(page, project, automationId, {
        sourcePaths: [HARBOUR_PATH],
      });
      expect(early.output).toMatchObject({
        pushIntercomTranslations: {
          pushedLocales: 0,
          skipped: [{ locale: "fr-FR", reason: "incomplete_translations" }],
        },
      });
      expect(await readIntercomArticles(token)).toEqual(before);

      await openArticle(page, project);
      await approveAllTranslations(page, project.projectId, 6);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectArticlesTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedArticles, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({ status: "succeeded" });

      const after = await readIntercomArticles(token);
      expect(after[HARBOUR]!.contents.fr).toMatchObject({
        title: "Le port",
        description: "Nos horaires",
        body_markdown: `${body("Lisez le ", "guide des marées", "Été", "Ouvert tous les jours", "Plan")}\n`,
        state: "draft",
      });
      expect(after[HARBOUR]!.contents.en).toEqual(before[HARBOUR]!.contents.en);
      expect(after["200"]).toEqual(before["200"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.languages
  it(
    "keeps a published translation online with the new draft next to it, and names languages the Help Center lacks",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionIntercom(
        page,
        [
          harbourArticle({
            en: text("Harbour", "Read the [guide](https://harbour.example/tides)"),
            // The French article links to its own page.
            fr: text("Le port", "Lisez le [guide](https://harbour.example/marees)"),
            de: text("Der Hafen", "Hier ist der Hafen"),
          }),
        ],
        { locales: ["en", "fr", "de"], targetLocales: ["fr-FR", "es-ES"] },
      );
      await run();
      expect(await readTranslations(project.projectId)).toEqual(
        approved({
          [TITLE]: "Le port",
          [BODY]: "Lisez le [guide](https://harbour.example/marees)",
        }),
      );
      const online = (await readIntercomArticles(token))[HARBOUR]!.contents.fr!;

      const push = { sourcePaths: [HARBOUR_PATH] };
      await openArticle(page, project);
      const title = editorRow(page, "Harbour").first();
      await saveDraft(page, title, "Le vieux port");
      await approveTranslation(title);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))[TITLE]).toEqual({
          text: "Le vieux port",
          status: "approved",
        });
      }, SAVED);
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushIntercomTranslations: { pushedLocales: 1, unmappedLocales: ["es-ES"] },
      });
      expect((await readIntercomArticles(token))[HARBOUR]!.contents.fr).toEqual({
        ...online,
        draft: {
          title: "Le vieux port",
          description: "",
          body_markdown: online.body_markdown,
        },
      });

      // Publishing that draft in Intercom is not a change for the next push.
      await publishIntercomArticle(token, HARBOUR, "fr");
      expect((await run(push)).output).toMatchObject({
        pushIntercomTranslations: { pushedLocales: 0, skipped: [{ reason: "unchanged" }] },
      });

      // The project gets German. The article has not changed, and its German text still comes in.
      await db
        .update(schema.projects)
        .set({ targetLocales: ["fr-FR", "de-DE"] })
        .where(eq(schema.projects.id, project.projectId));
      await run();
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(
        approved({ [TITLE]: "Der Hafen", [BODY]: "Hier ist der Hafen" }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.existing
  it(
    "takes over translations that Intercom has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const token = await connectIntercom(owner);
      await loadIntercomWorkspace(token, [
        harbourArticle({ fr: text("Le port", "Ouvert tous les jours") }),
      ]);
      const start = async (
        existingTranslationPolicy: "seed_empty" | "refresh_imported" | "overwrite_all",
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy);
        const automationId = await seedIntercomAutomation(project, owner, {
          existingTranslationPolicy,
          overwriteIntercomDrafts: false,
        });
        const run = (push?: { sourcePaths: string[] }) =>
          runIntercomAutomation(page, project, automationId, push);
        await run();
        return { project, run };
      };
      const titles = async (projects: Awaited<ReturnType<typeof start>>[]) =>
        Promise.all(
          projects.map(
            async ({ project }) => (await readTranslations(project.projectId))[TITLE]?.text,
          ),
        );

      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      expect(await titles(all)).toEqual(["Le port", "Le port", "Le port", "Le port"]);
      expect((await readTranslations(empty.project.projectId))[TITLE]!.status).toBe("approved");

      // Somebody works on two of them here, then an editor changes the French text in Intercom.
      for (const { project } of [edited, overwrite]) {
        await openArticle(page, project);
        await saveDraft(page, editorRow(page, "Harbour").first(), "Le havre");
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))[TITLE]!.text).toBe("Le havre");
        }, SAVED);
      }
      // The same text again is not a change.
      await overwrite.run();
      expect(await titles([overwrite])).toEqual(["Le havre"]);

      await editIntercomArticle(token, HARBOUR, "fr", { title: "Le vieux port" });
      for (const { run } of all) {
        await run();
      }
      expect(await titles(all)).toEqual(["Le port", "Le vieux port", "Le havre", "Le vieux port"]);

      // With overwrite off, a push leaves text that was changed in Intercom.
      const changed = await readIntercomArticles(token);
      const pushed = await empty.run({ sourcePaths: [HARBOUR_PATH] });
      expect(pushed.output).toMatchObject({
        pushIntercomTranslations: { pushedLocales: 0, skipped: [{ reason: "remote_newer" }] },
      });
      expect(await readIntercomArticles(token)).toEqual(changed);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.again
  it(
    "imports only what changed, and keeps the translations of the rest",
    async () => {
      const page = getE2ePage();
      const outside = ["201", "202", "203"].map((id) => ({
        ...harbourArticle({ en: text(`Pier ${id}`, "A pier") }),
        id,
        parent_ids: [],
      }));
      const { project, token, run } = await provisionIntercom(page, [harbourArticle(), ...outside]);
      // Articles outside a collection come from a search, which answers a few at a time.
      expect((await run()).output).toMatchObject({ importIntercomArticles: { imported: 4 } });
      expect((await run()).output).toMatchObject({ importIntercomArticles: { imported: 0 } });

      const push = { sourcePaths: [HARBOUR_PATH] };
      await openArticle(page, project);
      for (const [source, translation] of [
        ["Harbour", "Le port"],
        ["Open daily", "Ouvert tous les jours"],
      ] as const) {
        await saveDraft(page, editorRow(page, source).first(), translation);
      }
      await approveAllTranslations(page, project.projectId, 2);
      expect((await run(push)).output).toMatchObject({
        pushIntercomTranslations: { pushedLocales: 1 },
      });
      await publishIntercomArticle(token, HARBOUR, "fr");

      await editIntercomArticle(token, HARBOUR, "en", { body_markdown: "Open on weekends" });
      expect((await run()).output).toMatchObject({
        importIntercomArticles: { imported: 1, failed: 0 },
      });
      await openArticle(page, project);
      const changed = editorRow(page, "Open on weekends").first();
      await changed.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readTranslations(project.projectId))[TITLE]).toEqual({
        text: "Le port",
        status: "approved",
      });

      await saveDraft(page, changed, "Ouvert le week-end");
      await approveAllTranslations(page, project.projectId, 2);
      await run(push);
      const pushed = (await readIntercomArticles(token))[HARBOUR]!.contents.fr;
      expect(pushed).toMatchObject({
        state: "published",
        body_markdown: "Ouvert tous les jours\n",
        draft: { title: "Le port", body_markdown: "Ouvert le week-end\n" },
      });

      // Translations of text that Intercom has changed since are not pushed.
      await editIntercomArticle(token, HARBOUR, "en", { body_markdown: "Closed" });
      expect((await run(push)).output).toMatchObject({
        pushIntercomTranslations: { pushedLocales: 0, skipped: [{ reason: "source_changed" }] },
      });
      expect((await readIntercomArticles(token))[HARBOUR]!.contents.fr).toEqual(pushed);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.trouble
  it(
    "waits while Intercom is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionIntercom(page, [harbourArticle()], {
        locales: ["en", "fr", "de"],
        targetLocales: ["fr-FR", "de-DE"],
      });
      const push = { sourcePaths: [HARBOUR_PATH] };
      await setIntercomMode(token, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importIntercomArticles: { imported: 1, failed: 0 },
      });
      await seedTranslations(
        project,
        "fr-FR",
        approved({ [TITLE]: "Le port", [BODY]: "Ouvert tous les jours" }),
      );
      await seedTranslations(
        project,
        "de-DE",
        approved({ [TITLE]: "Der Hafen", [BODY]: "Täglich geöffnet" }),
      );

      // The app tries a call three times.
      await setIntercomMode(token, "failing", { after: 1, times: 3 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushIntercomTranslations: {
          pushedLocales: 1,
          failedLocales: 1,
          failures: [{ articleId: HARBOUR, locale: "de-DE" }],
        },
      });

      // The second push adds what is missing, and leaves the rest.
      const { fr } = (await readIntercomArticles(token))[HARBOUR]!.contents;
      expect((await run(push)).output).toMatchObject({
        pushIntercomTranslations: {
          pushedLocales: 1,
          failedLocales: 0,
          skipped: [{ locale: "fr-FR", reason: "unchanged" }],
        },
      });
      expect((await readIntercomArticles(token))[HARBOUR]!.contents).toMatchObject({
        fr,
        de: { title: "Der Hafen", body_markdown: "Täglich geöffnet\n", state: "draft" },
      });

      await setIntercomMode(token, "expired");
      const expired = await run(push);
      expect(JSON.stringify(expired)).toContain("disconnect Intercom, then connect it again");

      await setIntercomMode(token, "normal");
      await deleteIntercomArticle(token, HARBOUR);
      expect((await run(push)).output).toMatchObject({
        pushIntercomTranslations: {
          pushedLocales: 0,
          skipped: [
            { locale: "fr-FR", reason: "article_deleted" },
            { locale: "de-DE", reason: "article_deleted" },
          ],
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.intercom > connect.cms.intercom.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, automationId, run } = await provisionIntercom(page, [
        harbourArticle({ fr: text("Le port", "Ouvert tous les jours") }),
      ]);
      await run();
      const before = await readTranslations(project.projectId);
      expect(before).toEqual(approved({ [TITLE]: "Le port", [BODY]: "Ouvert tous les jours" }));
      const articles = await readIntercomArticles(token);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "GET", `/pipes/${INTERCOM_PIPES_SLUG}/authorize-url`),
        requestHelpCenters(translator),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openArticle(page, project);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, connect, manage } = integrationRow(page, INTERCOM_PIPES_SLUG);
      await manage.click();
      await settings
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestHelpCenters({ identity: owner })).status).not.toBe(200);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect(await readIntercomArticles(token)).toEqual(articles);
    },
    TEST_TIMEOUT_MS,
  );
});
