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
 * Sanity: connect with an API token, import documents as files, and push approved translations back as
 * drafts. Sanity is docker/sanity-mock-e2e, at its real addresses.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { connectorSettingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { sanityConnectionPanelMessages as panelMessages } from "@/packages/integrations/connecting-content-systems/sanity-connection-panel.messages";
import { db, schema } from "@/lib/database/client";
import { SANITY_PIPES_SLUG } from "@/lib/sanity/constants";
import { sanityPushUiMessages as pushMessages } from "@/lib/sanity/sanity-push-ui.messages";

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
  chooseFormMenuItem,
  formButton,
  readAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  saveDraft,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import {
  createSanityToken,
  deleteSanityDocument,
  editSanityDocument,
  publishSanityDocument,
  readLinkedTranslations,
  readSanityDocuments,
  readSanityProjects,
  runSanityAutomation,
  SANITY_PROJECT,
  type SanitySettings,
  type SanityDocument,
  sanityPath,
  saveSanityToken,
  seedSanityAutomation,
  setSanityMode,
  translationLinks,
} from "../helpers/sanity-fixture";
import { uiText } from "../helpers/ui-text";
import { failureNotice } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const HARBOUR = "harbour-en";
const HARBOUR_PATH = sanityPath("page", "harbour", HARBOUR);

const harbourPage = (language: string, title: string, fields: Record<string, unknown> = {}) => ({
  _id: `harbour-${language}`,
  _type: "page",
  language,
  title,
  slug: { _type: "slug", current: "harbour" },
  ...fields,
});

/** A paragraph. A part with an address is a link. */
const paragraph = (key: string, ...parts: (string | { text: string; href: string })[]) => ({
  _type: "block",
  _key: key,
  style: "normal",
  markDefs: parts.flatMap((part, index) =>
    typeof part === "string" ? [] : [{ _type: "link", _key: `link${index}`, href: part.href }],
  ),
  children: parts.map((part, index) => ({
    _type: "span",
    _key: `${key}${index}`,
    text: typeof part === "string" ? part : part.text,
    marks: typeof part === "string" ? [] : [`link${index}`],
  })),
});

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [key, { text, status: "approved" as const }]),
  );

/** A project with an automation that imports these documents with the owner's token. */
async function provisionSanity(
  page: Page,
  documents: SanityDocument[],
  {
    languages,
    targetLocales,
    ...settings
  }: { languages?: Record<string, string>; targetLocales?: string[] } & Omit<
    SanitySettings,
    "languages" | "targetLocales"
  > = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Sanity E2E", { targetLocales });
  const token = await createSanityToken(documents, languages);
  const saved = await saveSanityToken({ identity: owner }, token);
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  const automationId = await seedSanityAutomation(project, owner, {
    ...(languages ? { languages: Object.keys(languages) } : {}),
    ...settings,
  });
  const run = (push?: { sourcePaths: string[] }) =>
    runSanityAutomation(page, project, automationId, push);
  return { owner, project, token, automationId, run };
}

describe("Sanity", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.connect
  it(
    "connects with an API token, and a token that Sanity refuses never takes its place",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const token = await createSanityToken([harbourPage("en", "Harbour")]);
      const wrongToken = `sk${randomUUID()}`;

      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, connect, manage } = integrationRow(page, SANITY_PIPES_SLUG);
      await connect.click();
      await settings.getByRole("combobox").first().click();
      await page.getByRole("option", { name: uiText(panelMessages.apiTokenMethodOption) }).click();
      const input = settings.getByTestId("sanity-api-token-input");
      const save = settings.getByRole("button", { name: uiText(panelMessages.saveApiToken) });
      const refusal = failureNotice(page, "Sanity refused this API token.");

      await input.fill(wrongToken);
      await save.click();
      await refusal.first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await readSanityProjects(owner)).toEqual([]);

      await input.fill(token);
      await save.click();
      await manage.waitFor({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect(await readSanityProjects(owner)).toEqual([SANITY_PROJECT.id]);
      }, SAVED);
      await settings
        .getByText(SANITY_PROJECT.name, { exact: true })
        .waitFor({ timeout: UI_TIMEOUT_MS });

      const replaced = await saveSanityToken({ identity: owner }, wrongToken);
      expect(replaced.status, JSON.stringify(replaced.body)).toBe(400);
      expect(await readSanityProjects(owner)).toEqual([SANITY_PROJECT.id]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.publish
  it(
    "imports documents, and pushes a translation back from the editor as a draft once it is approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Sanity E2E");
      const cover = { _type: "image", asset: { _type: "reference", _ref: "image-harbour" } };
      const body = (read: string, guide: string, warning: string) => [
        paragraph("a", read, { text: guide, href: "https://harbour.example/tides" }),
        { _type: "callout", _key: "b", heading: warning },
      ];
      const source = harbourPage("en", "Harbour opens", {
        cover,
        openedOn: "2026-05-01",
        body: body("Read the tide ", "guide", "Mind the step"),
      });
      const token = await createSanityToken([
        source,
        { _id: "image-harbour", _type: "sanity.imageAsset" },
      ]);
      await saveSanityToken({ identity: owner }, token);

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate documents");
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the documents.");
      await addTool(page, uiText(formMessages.syncSanityTitle));
      await changeToolSettings(page, uiText(formMessages.syncSanityTitle), async () => {
        await page.locator("#sanity-dataset").click({ timeout: UI_TIMEOUT_MS });
        await page.getByRole("option", { name: SANITY_PROJECT.dataset }).click();
        await page
          .getByRole("combobox", { name: uiText(connectorSettingsMessages.searchDocumentTypes) })
          .click({ timeout: UI_TIMEOUT_MS });
        await page.getByRole("option").filter({ hasText: "Page" }).click();
        await page.keyboard.press("Escape");
      });
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          sanity: {
            projectId: SANITY_PROJECT.id,
            dataset: SANITY_PROJECT.dataset,
            documentTypes: ["page"],
            documentTypeModes: { page: "document" },
            languages: ["en", "fr"],
            existingTranslationPolicy: "seed_empty",
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importSanityDocuments: { imported: 1, failed: 0 } },
      });

      // Nothing goes out before every text is approved.
      await openContentEditor(page, project, HARBOUR_PATH);
      for (const [text, translation] of [
        ["Harbour opens", "Le port ouvre"],
        ["Read the tide", "Lisez le guide des "],
        ["guide", "marées"],
        ["Mind the step", "Attention à la marche"],
      ] as const) {
        await saveDraft(page, editorRow(page, text).last(), translation);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(4);
      }, SAVED);
      const before = await readSanityDocuments(token);
      const early = await runSanityAutomation(page, project, automationId, {
        sourcePaths: [HARBOUR_PATH],
      });
      expect(early.output).toMatchObject({
        pushSanityTranslations: {
          pushedLocales: 0,
          skipped: [{ locale: "fr-FR", reason: "incomplete_translations" }],
        },
      });
      expect(await readSanityDocuments(token)).toEqual(before);

      await openContentEditor(page, project, HARBOUR_PATH);
      await approveAllTranslations(page, project.projectId, 4);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectDocumentsTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedDocuments, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({ status: "succeeded" });

      const { fr } = await readLinkedTranslations(token, HARBOUR);
      expect(fr).toMatchObject({
        _id: expect.stringMatching(/^drafts\./),
        _type: "page",
        language: "fr",
        title: "Le port ouvre",
        slug: source.slug,
        cover,
        openedOn: "2026-05-01",
        body: body("Lisez le guide des ", "marées", "Attention à la marche"),
      });
      expect((await readSanityDocuments(token))[HARBOUR]).toEqual(before[HARBOUR]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.languages
  it(
    "fills the languages inside a document, names the ones Sanity lacks, and keeps an editor's draft",
    async () => {
      const page = getE2ePage();
      const inLanguages = (values: Record<string, unknown>) =>
        Object.entries(values).map(([language, value]) => ({
          _type: "internationalizedArrayValue",
          _key: language,
          language,
          value,
        }));
      const boat = {
        _id: "boat",
        _type: "product",
        price: 40,
        name: inLanguages({ en: "Boat trip", de: "Bootsfahrt" }),
        details: inLanguages({
          en: [paragraph("a", "Leaves at noon"), paragraph("b", "Bring a hat")],
        }),
      };
      const { project, token, run } = await provisionSanity(page, [boat], {
        languages: { en: "English", fr: "French", de: "German" },
        targetLocales: ["fr-FR", "es-ES"],
        documentTypes: ["product"],
        documentTypeModes: { product: "field" },
        includeDrafts: false,
      });
      // The editor is already writing the next version, which this automation leaves out.
      const next = { ...boat, price: 45, name: inLanguages({ en: "Long boat trip" }) };
      await editSanityDocument(token, "drafts.boat", next);

      expect((await run()).output).toMatchObject({ importSanityDocuments: { imported: 1 } });
      const texts = {
        name: "Sortie en bateau",
        "details.0.children.0.text": "Départ à midi",
        "details.1.children.0.text": "Prenez un chapeau",
      };
      await seedTranslations(project, "fr-FR", approved(texts));
      const pushed = await run({ sourcePaths: [sanityPath("product", "boat", "boat")] });
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushSanityTranslations: { pushedLocales: 1, unmappedLocales: ["es-ES"] },
      });
      const documents = await readSanityDocuments(token);
      expect(documents.boat).toMatchObject(boat);
      expect(documents["drafts.boat"]).toMatchObject({
        price: 45,
        name: [
          { language: "en", value: "Long boat trip" },
          { language: "fr", value: "Sortie en bateau" },
        ],
        details: [
          { language: "en" },
          {
            language: "fr",
            value: [paragraph("a", "Départ à midi"), paragraph("b", "Prenez un chapeau")],
          },
        ],
      });

      // The project gets German. The document has not changed, and its German text still comes in.
      await db
        .update(schema.projects)
        .set({ targetLocales: ["fr-FR", "de-DE"] })
        .where(eq(schema.projects.id, project.projectId));
      await run();
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(
        approved({ name: "Bootsfahrt" }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.existing
  it(
    "takes over translations that Sanity has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const token = await createSanityToken([
        harbourPage("en", "Harbour"),
        harbourPage("fr", "Le port"),
        translationLinks({ en: HARBOUR, fr: "harbour-fr" }),
      ]);
      await saveSanityToken({ identity: owner }, token);
      const start = async (
        existingTranslationPolicy: "seed_empty" | "refresh_imported" | "overwrite_all",
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy);
        const automationId = await seedSanityAutomation(project, owner, {
          existingTranslationPolicy,
          overwriteSanityDrafts: false,
        });
        const run = (push?: { sourcePaths: string[] }) =>
          runSanityAutomation(page, project, automationId, push);
        await run();
        return { project, run };
      };
      const titles = async (projects: Awaited<ReturnType<typeof start>>[]) =>
        Promise.all(
          projects.map(
            async ({ project }) => (await readTranslations(project.projectId)).title?.text,
          ),
        );

      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      expect(await titles(all)).toEqual(["Le port", "Le port", "Le port", "Le port"]);
      expect((await readTranslations(empty.project.projectId)).title!.status).toBe("approved");

      // Somebody works on two of them here, then an editor changes the French document in Sanity.
      for (const { project } of [edited, overwrite]) {
        await openContentEditor(page, project, HARBOUR_PATH);
        await saveDraft(page, editorRow(page, "Harbour").first(), "Le havre");
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId)).title!.text).toBe("Le havre");
        }, SAVED);
      }
      // The same text again is not a change.
      await overwrite.run();
      expect(await titles([overwrite])).toEqual(["Le havre"]);

      await editSanityDocument(token, "harbour-fr", { title: "Le vieux port" });
      for (const { run } of all) {
        await run();
      }
      expect(await titles(all)).toEqual(["Le port", "Le vieux port", "Le havre", "Le vieux port"]);

      // With overwrite off, a push leaves text that was changed in Sanity.
      const pushed = await empty.run({ sourcePaths: [HARBOUR_PATH] });
      expect(pushed.output).toMatchObject({
        pushSanityTranslations: { pushedLocales: 0, skipped: [{ reason: "remote_newer" }] },
      });
      expect(await readSanityDocuments(token)).not.toHaveProperty(["drafts.harbour-fr"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.again
  it(
    "imports only what changed, and keeps the translations and what the translated document has of its own",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionSanity(page, [
        harbourPage("en", "Harbour", { intro: "Open daily" }),
        { ...harbourPage("en", "Pier"), _id: "pier-en", slug: { _type: "slug", current: "pier" } },
      ]);
      expect((await run()).output).toMatchObject({ importSanityDocuments: { imported: 2 } });
      expect((await run()).output).toMatchObject({ importSanityDocuments: { imported: 0 } });

      await openContentEditor(page, project, HARBOUR_PATH);
      for (const [text, translation] of [
        ["Harbour", "Le port"],
        ["Open daily", "Ouvert tous les jours"],
      ] as const) {
        await saveDraft(page, editorRow(page, text).first(), translation);
      }
      await approveAllTranslations(page, project.projectId, 2);
      expect((await run({ sourcePaths: [HARBOUR_PATH] })).output).toMatchObject({
        pushSanityTranslations: { pushedLocales: 1 },
      });

      // Editors give the French page its own address and publish it, then rename and change the source.
      const french = (await readLinkedTranslations(token, HARBOUR)).fr!;
      const frenchId = french._id.replace("drafts.", "");
      const slug = { _type: "slug", current: "le-port" };
      await editSanityDocument(token, french._id, { slug });
      await publishSanityDocument(token, frenchId);
      await editSanityDocument(token, HARBOUR, {
        slug: { _type: "slug", current: "old-harbour" },
        intro: "Open on weekends",
      });
      expect((await run()).output).toMatchObject({
        importSanityDocuments: { imported: 1, failed: 0 },
      });
      await openContentEditor(page, project, HARBOUR_PATH);
      const changed = editorRow(page, "Open on weekends").first();
      await changed.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readTranslations(project.projectId)).title).toMatchObject({
        text: "Le port",
        status: "approved",
      });

      await saveDraft(page, changed, "Ouvert le week-end");
      await approveAllTranslations(page, project.projectId, 2);
      await run({ sourcePaths: [HARBOUR_PATH] });
      const linked = await readLinkedTranslations(token, HARBOUR);
      expect(linked).toMatchObject({
        fr: { _id: `drafts.${frenchId}`, title: "Le port", intro: "Ouvert le week-end", slug },
      });

      // Translations of text that Sanity has changed since are not pushed.
      await editSanityDocument(token, HARBOUR, { intro: "Closed" });
      expect((await run({ sourcePaths: [HARBOUR_PATH] })).output).toMatchObject({
        pushSanityTranslations: { pushedLocales: 0, skipped: [{ reason: "source_changed" }] },
      });
      expect(await readLinkedTranslations(token, HARBOUR)).toEqual(linked);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.trouble
  it(
    "waits while Sanity is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionSanity(page, [harbourPage("en", "Harbour")], {
        languages: { en: "English", fr: "French", de: "German" },
        targetLocales: ["fr-FR", "de-DE"],
      });
      const push = { sourcePaths: [HARBOUR_PATH] };
      await setSanityMode(token, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importSanityDocuments: { imported: 1, failed: 0 },
      });
      await seedTranslations(project, "fr-FR", approved({ title: "Le port" }));
      await seedTranslations(project, "de-DE", approved({ title: "Der Hafen" }));

      await setSanityMode(token, "failing", { after: 1 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushSanityTranslations: {
          pushedLocales: 1,
          failedLocales: 1,
          failures: [{ documentId: HARBOUR }],
        },
      });

      // The second push adds what is missing, and makes no second copy of the rest.
      expect((await run(push)).output).toMatchObject({
        pushSanityTranslations: {
          pushedLocales: 1,
          failedLocales: 0,
          skipped: [{ locale: "fr-FR", reason: "unchanged" }],
        },
      });
      expect(await readLinkedTranslations(token, HARBOUR)).toMatchObject({
        fr: { title: "Le port" },
        de: { title: "Der Hafen" },
      });
      const pages = Object.values(await readSanityDocuments(token)).filter(
        ({ _type }) => _type === "page",
      );
      expect(pages).toHaveLength(3);

      await setSanityMode(token, "expired");
      const expired = await run(push);
      expect(JSON.stringify(expired)).toContain("Unauthorized");

      await setSanityMode(token, "normal");
      await deleteSanityDocument(token, HARBOUR);
      expect((await run(push)).output).toMatchObject({
        pushSanityTranslations: {
          pushedLocales: 0,
          skipped: [
            { locale: "fr-FR", reason: "document_deleted" },
            { locale: "de-DE", reason: "document_deleted" },
          ],
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.sanity > connect.cms.sanity.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, automationId, run } = await provisionSanity(page, [
        harbourPage("en", "Harbour"),
        harbourPage("fr", "Le port"),
        translationLinks({ en: HARBOUR, fr: "harbour-fr" }),
      ]);
      await run();
      const before = await readTranslations(project.projectId);
      expect(before).toEqual(approved({ title: "Le port" }));
      const documents = await readSanityDocuments(token);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        saveSanityToken(translator, token),
        requestAs(translator, "GET", "/sanity/projects"),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openContentEditor(page, project, HARBOUR_PATH);
      await editorRow(page, "Harbour").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, manage } = integrationRow(page, SANITY_PIPES_SLUG);
      await manage.click();
      await settings
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect(await readSanityProjects(owner)).toEqual([]);
      }, SAVED);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect(await readSanityDocuments(token)).toEqual(documents);
    },
    TEST_TIMEOUT_MS,
  );
});
