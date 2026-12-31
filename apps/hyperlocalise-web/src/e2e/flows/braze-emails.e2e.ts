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
 * HL-2022: marketing emails from Braze. One automation imports email templates and Content Blocks as
 * files, and people push the approved translations back as copies named after the language. Another
 * translates the texts inside campaigns and Canvases. Braze is docker/braze-mock-e2e, at its real
 * address.
 */

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { connectorSettingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { brazeConnectionPanelMessages as panelMessages } from "@/packages/integrations/connecting-marketing-tools/braze-connection-panel.messages";
import { brazePushUiMessages as pushMessages } from "@/lib/braze/braze-push-ui.messages";
import { BRAZE_PIPES_SLUG, resolveBrazeRestBaseUrl } from "@/lib/braze/constants";
import {
  buildBrazeCampaignSourcePath,
  buildBrazeCanvasSourcePath,
} from "@/lib/braze/translation-map";
import { buildBrazeSourcePath } from "@/lib/braze/html-envelope";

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
  BRAZE_CLUSTER,
  type BrazeSettings,
  type BrazeTemplate,
  brazeTexts,
  connectBraze,
  deleteInBraze,
  editBraze,
  loadBrazeAccount,
  readBrazeAccount,
  requestBrazeLibrary,
  seedBrazeAutomation,
  seedBrazeCampaignAutomation,
  setBrazeMode,
} from "../helpers/braze-fixture";
import {
  approveAllTranslations,
  editorRow,
  readTranslations,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import { readSegments } from "../helpers/document-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readTranslationJobs } from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  expectLostTagIsFlagged,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FERRY = "ferry";
const FERRY_PATH = buildBrazeSourcePath("email_template", { id: FERRY, name: "Ferry welcome" });
const FERRY_FR = "Ferry welcome_fr-FR";
const FOOTER_PATH = buildBrazeSourcePath("content_block", { id: "footer", name: "footer" });
const push = { sourcePaths: [FERRY_PATH] };

const SUBJECT = "Welcome aboard, {{${first_name} | default: 'sailor'}}";
const PREVIEW = "Your ticket is inside";
const GREETING = "Hello {{${first_name}}}, your first crossing is free.";
const GOODBYE = "See you on board.";

/** The HTML of a body. Only the `{{ }}` in the greeting is text. The rest of the Liquid is layout. */
const body = (greeting: string, goodbye: string, extra = "") =>
  `{% if {{custom_attribute.\${vip}}} == true %}<p>${greeting}</p>{% endif %}${extra}<p>${goodbye}</p>{{content_blocks.\${footer}}}`;

const ENGLISH = { subject: SUBJECT, preheader: PREVIEW, body: body(GREETING, GOODBYE) };
const FRENCH_TEXTS = {
  [SUBJECT]: "Bienvenue à bord, {{${first_name} | default: 'sailor'}}",
  [PREVIEW]: "Votre billet est ici",
  [GREETING]: "Bonjour {{${first_name}}}, votre première traversée est gratuite.",
  [GOODBYE]: "À bientôt à bord.",
};
const FRENCH = {
  subject: FRENCH_TEXTS[SUBJECT]!,
  preheader: FRENCH_TEXTS[PREVIEW]!,
  body: body(FRENCH_TEXTS[GREETING]!, FRENCH_TEXTS[GOODBYE]!),
};

const ferry: BrazeTemplate = { id: FERRY, name: "Ferry welcome", ...ENGLISH };
const frenchCopy: BrazeTemplate = { id: "ferry-fr", name: FERRY_FR, ...FRENCH };

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

/** A project with an automation that imports the ferry email with the owner's connection. */
async function provisionBraze(
  page: Page,
  account: Parameters<typeof loadBrazeAccount>[1],
  { targetLocales, ...settings }: BrazeSettings & { targetLocales?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Braze E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const key = await connectBraze(owner, project);
  await loadBrazeAccount(key, account);
  const automationId = await seedBrazeAutomation(project, owner, {
    templateIds: [FERRY],
    ...settings,
  });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  return { owner, project, key, automationId, run };
}

async function openNewAutomation(page: Page, project: NativeProjectFixture, query = "") {
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/automations/new${query}`),
    "page-automation-new",
  );
  await waitForSettledPage(page);
  await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
}

/** Picks a template in the open form, and creates the automation. Returns the names on offer. */
async function createWithTemplate(page: Page, name: string) {
  const offered = await changeToolSettings(page, uiText(formMessages.syncBrazeTitle), async () => {
    await page
      .getByRole("button", {
        name: new RegExp(`^${uiText(connectorSettingsMessages.brazeEmailTemplates)}:`),
      })
      .click({ timeout: UI_TIMEOUT_MS });
    await page.getByRole("option", { name }).click({ timeout: UI_TIMEOUT_MS });
    // Each name has the number key that picks it after it.
    const names = (await page.getByRole("option").allTextContents()).map((text) =>
      text.replace(/\d$/, ""),
    );
    await page.keyboard.press("Escape");
    return names;
  });
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return { automationId: new URL(page.url()).pathname.split("/").at(-1)!, offered };
}

describe("Braze emails", () => {
  useE2eBrowser();

  // @journey connect.email.braze > connect.email.braze.publish
  it(
    "connects Braze, imports a chosen template, and pushes its approved translation as a copy",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Braze E2E", {
        sourceLocale: "en",
      });
      const key = `e2e-${project.projectId}`;
      await loadBrazeAccount(key, {
        templates: [
          ferry,
          { ...ENGLISH, id: "sale", name: "Spring sale" },
          { ...ENGLISH, id: "sale-fr", name: "Spring sale_fr-FR" },
        ],
      });

      // A key without all permissions is refused, with what it lacks.
      await setBrazeMode(key, "normal", { denied: ["/content_blocks/list"] });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, connect } = integrationRow(page, BRAZE_PIPES_SLUG);
      await connect.click();
      await settings.getByLabel(uiText(panelMessages.apiKeyLabel), { exact: true }).fill(key);
      await settings.getByRole("button", { name: uiText(panelMessages.clusterLabel) }).click();
      await page
        .getByRole("option", { name: resolveBrazeRestBaseUrl(BRAZE_CLUSTER) })
        .click({ timeout: UI_TIMEOUT_MS });
      const save = settings.getByRole("button", { name: uiText(panelMessages.save), exact: true });
      await save.click();
      await page.getByText(/missing Braze permissions: content_blocks\.list/).waitFor({
        timeout: UI_TIMEOUT_MS,
      });
      await setBrazeMode(key, "normal");
      await save.click();
      await waitForDone(page, doneMarkMessages.saved);

      await openNewAutomation(page, project);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate emails");
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the emails.");
      await addTool(page, uiText(formMessages.syncBrazeTitle));
      const { automationId, offered } = await createWithTemplate(page, "Ferry welcome");
      // Copies in other languages are not offered.
      expect(offered.toSorted()).toEqual([
        uiText(connectorSettingsMessages.allEmailTemplates),
        "Ferry welcome",
        "Spring sale",
      ]);
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: { braze: { workosUserId: owner.workosUserId, templateIds: [FERRY] } },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importBrazeTemplates: { imported: 1, failed: 0, warnings: [] } },
      });

      const before = await readBrazeAccount(key);
      await openEmail(page, project, FERRY_PATH);
      // Conditions around a paragraph are not text to translate.
      expect(await page.locator("[data-segment-row]").count()).toBe(4);
      await expectLostTagIsFlagged(
        page,
        editorRow(page, GREETING),
        "Bonjour, votre première traversée est gratuite.",
        "first_name",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(4);
      }, SAVED);
      // Nothing goes out before it is approved.
      expect((await runServiceAutomation(page, project, automationId, push)).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 0 },
      });
      expect(await readBrazeAccount(key)).toEqual(before);

      await openEmail(page, project, FERRY_PATH);
      await approveAllTranslations(page, project.projectId, 4);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: { pushBrazeTemplates: { pushedLocales: 1, failedLocales: 0, warnings: [] } },
      });
      const { [FERRY_FR]: copy, ...rest } = (await readBrazeAccount(key)).templates;
      expect(brazeTexts(copy)).toEqual(FRENCH);
      expect(rest).toEqual(before.templates);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.blocks
  it(
    "keeps regional languages apart, in the plain text version and in Content Blocks too",
    async () => {
      const page = getE2ePage();
      const { project, key, run } = await provisionBraze(
        page,
        {
          templates: [
            { ...ferry, plaintext_body: `See you soon.\n\n{{\${city}}}\nThe crew` },
            { id: "drag", name: "Drag and drop", subject: "x", body: "", dragAndDrop: true },
          ],
          blocks: [{ id: "footer", name: "footer", content: "<p>Sent by <b>Harbour</b></p>" }],
        },
        { targetLocales: ["fr-FR", "fr-CA"], templateIds: [FERRY, "drag"] },
      );
      expect((await run()).output).toMatchObject({
        importBrazeTemplates: {
          imported: 2,
          skipped: 1,
          failed: 0,
          warnings: [expect.stringContaining("Drag and drop: ")],
        },
      });
      // It has the marks of the bold text in it.
      const footer = (await readSegments(project.projectId)).find(({ sourceText }) =>
        sourceText.startsWith("Sent by"),
      )!.sourceText;
      for (const [locale, crew] of [
        ["fr-FR", "L'équipage"],
        ["fr-CA", "L'équipe"],
      ] as const) {
        await writeApprovedTranslations(project, locale, {
          ...FRENCH_TEXTS,
          "See you soon.": "À bientôt.",
          "The crew": crew,
          [footer]: footer.replace("Sent by", `Envoyé par ${crew}`),
        });
      }
      expect((await run({ sourcePaths: [FERRY_PATH, FOOTER_PATH] })).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 4, failedLocales: 0, warnings: [] },
      });
      const { templates, blocks } = await readBrazeAccount(key);
      for (const [locale, crew] of [
        ["fr-FR", "L'équipage"],
        ["fr-CA", "L'équipe"],
      ]) {
        expect(brazeTexts(templates[`Ferry welcome_${locale}`])).toEqual({
          ...FRENCH,
          plaintext_body: `À bientôt.\n\n{{\${city}}}\n${crew}`,
        });
        expect(blocks[`footer_${locale}`]).toMatchObject({
          content: `<p>Envoyé par ${crew} <b>Harbour</b></p>`,
          state: "draft",
        });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.existing
  it(
    "takes over translations that Braze has, as the automation says, each on its own text",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const first = await provisionNativeProjectFixture(owner, "Braze E2E", { sourceLocale: "en" });
      const key = await connectBraze(owner, first);
      // The copy has no preview text, and the goodbye is not translated yet.
      const copy = { ...frenchCopy, preheader: "", body: body(FRENCH_TEXTS[GREETING]!, GOODBYE) };
      await loadBrazeAccount(key, { templates: [ferry, copy] });
      const start = async (
        existingTranslationPolicy: NonNullable<BrazeSettings["existingTranslationPolicy"]>,
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy, {
          sourceLocale: "en",
        });
        const automationId = await seedBrazeAutomation(project, owner, {
          templateIds: [FERRY],
          existingTranslationPolicy,
        });
        await runServiceAutomation(page, project, automationId);
        return { project, run: () => runServiceAutomation(page, project, automationId) };
      };
      const subjects = async (projects: Awaited<ReturnType<typeof start>>[]) =>
        Promise.all(
          projects.map(
            async ({ project }) =>
              (await readTranslationsBySource(project.projectId))[SUBJECT]?.text,
          ),
        );

      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      expect(await readTranslationsBySource(empty.project.projectId)).toEqual(
        approved({ [SUBJECT]: FRENCH.subject, [GREETING]: FRENCH_TEXTS[GREETING]! }),
      );
      expect(await subjects(all)).toEqual(Array.from({ length: 4 }, () => FRENCH.subject));

      // Somebody works on two of them here. The same text from Braze again is not a change.
      const ours = "Ravis de vous voir, {{${first_name} | default: 'sailor'}}";
      for (const { project } of [edited, overwrite]) {
        await writeApprovedTranslations(project, "fr-FR", { [SUBJECT]: ours });
      }
      await overwrite.run();
      expect(await subjects([overwrite])).toEqual([ours]);

      const theirs = "Bonjour à bord, {{${first_name} | default: 'sailor'}}";
      await editBraze(key, "templates", copy.id, { subject: theirs });
      for (const { run } of all) {
        await run();
      }
      expect(await subjects(all)).toEqual([FRENCH.subject, theirs, ours, theirs]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.again
  it(
    "asks only for the text that changed, and updates the copy it made before",
    async () => {
      const page = getE2ePage();
      const { project, key, run } = await provisionBraze(page, { templates: [ferry] });
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      expect((await run(push)).output).toMatchObject({ pushBrazeTemplates: { pushedLocales: 1 } });
      const first = await readBrazeAccount(key);
      expect((await run(push)).output).toMatchObject({ pushBrazeTemplates: { pushedLocales: 0 } });
      expect(await readBrazeAccount(key)).toEqual(first);

      // A marketer renames the template, rewrites the preview text and adds a paragraph.
      await editBraze(key, "templates", FERRY, {
        name: "Ferry hello",
        preheader: "Children sail free",
        body: body(GREETING, GOODBYE, "<p>Bring a coat.</p>"),
      });
      expect((await run()).output).toMatchObject({
        importBrazeTemplates: { imported: 1, failed: 0 },
      });
      const { "Children sail free": changed, ...kept } = await readTranslationsBySource(
        project.projectId,
      );
      expect(changed?.status ?? "missing").not.toBe("approved");
      expect(kept).toMatchObject(
        approved({ [SUBJECT]: FRENCH.subject, [GREETING]: FRENCH_TEXTS[GREETING]! }),
      );
      expect(kept["Bring a coat."]?.status ?? "missing").not.toBe("approved");

      // The body waits until all of it is approved. The preview text does not.
      await writeApprovedTranslations(project, "fr-FR", {
        "Children sail free": "Gratuit pour les enfants",
      });
      const partial = await run(push);
      expect(partial.output, JSON.stringify(partial)).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 1, warnings: [expect.stringContaining("body")] },
      });
      const copyOf = async () => {
        const { templates } = await readBrazeAccount(key);
        expect(Object.keys(templates)).toHaveLength(2);
        return Object.values(templates)[1]!;
      };
      const translated = { ...FRENCH, preheader: "Gratuit pour les enfants" };
      expect(brazeTexts(await copyOf())).toEqual(translated);

      await writeApprovedTranslations(project, "fr-FR", {
        [GOODBYE]: FRENCH_TEXTS[GOODBYE]!,
        "Bring a coat.": "Prenez un manteau.",
      });
      expect((await run(push)).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 1, failedLocales: 0, warnings: [] },
      });
      const updated = await copyOf();
      expect(updated.id).toBe(first.templates[FERRY_FR]!.id);
      expect(brazeTexts(updated)).toEqual({
        ...translated,
        body: body(FRENCH_TEXTS[GREETING]!, FRENCH_TEXTS[GOODBYE]!, "<p>Prenez un manteau.</p>"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.teammate
  it(
    "leaves a copy alone that a teammate changed in Braze, also after a push of another language",
    async () => {
      const page = getE2ePage();
      const { project, key, run } = await provisionBraze(
        page,
        { templates: [ferry] },
        { targetLocales: ["fr-FR", "de-DE"], overwriteWhenRemoteNewer: false },
      );
      await run();
      for (const locale of ["fr-FR", "de-DE"]) {
        await writeApprovedTranslations(project, locale, FRENCH_TEXTS);
      }
      expect((await run(push)).output).toMatchObject({ pushBrazeTemplates: { pushedLocales: 2 } });

      const { id } = (await readBrazeAccount(key)).templates[FERRY_FR]!;
      await editBraze(key, "templates", id, { preheader: "Votre billet, enfin" });
      await writeApprovedTranslations(project, "de-DE", { [PREVIEW]: "Ihr Ticket" });
      expect((await run(push)).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 1, warnings: [] },
      });

      await writeApprovedTranslations(project, "fr-FR", { [PREVIEW]: "Billet inclus" });
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushBrazeTemplates: {
          pushedLocales: 0,
          failedLocales: 0,
          warnings: [expect.stringContaining("[fr-FR]: left as it is")],
        },
      });
      const { templates } = await readBrazeAccount(key);
      expect(templates[FERRY_FR]!.preheader).toBe("Votre billet, enfin");
      expect(templates["Ferry welcome_de-DE"]!.preheader).toBe("Ihr Ticket");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.trouble
  it(
    "waits while Braze is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { owner, project, key, run } = await provisionBraze(
        page,
        { templates: [ferry] },
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      await setBrazeMode(key, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importBrazeTemplates: { imported: 1, failed: 0 },
      });
      for (const locale of ["fr-FR", "de-DE"]) {
        await writeApprovedTranslations(project, locale, FRENCH_TEXTS);
      }

      await setBrazeMode(key, "failing", { after: 1 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushBrazeTemplates: {
          pushedLocales: 1,
          failedLocales: 1,
          warnings: [expect.stringContaining("de-DE")],
        },
      });
      const half = (await readBrazeAccount(key)).templates;
      expect(Object.keys(half)).toEqual(["Ferry welcome", FERRY_FR]);
      expect((await run(push)).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 1, failedLocales: 0 },
      });
      const whole = (await readBrazeAccount(key)).templates;
      expect(whole[FERRY_FR]).toEqual(half[FERRY_FR]);
      expect(brazeTexts(whole["Ferry welcome_de-DE"])).toEqual(FRENCH);

      // Somebody deletes the French copy in Braze. The next push makes it again.
      await deleteInBraze(key, "templates", whole[FERRY_FR]!.id);
      expect((await run(push)).output).toMatchObject({
        pushBrazeTemplates: { pushedLocales: 1, failedLocales: 0 },
      });
      expect(brazeTexts((await readBrazeAccount(key)).templates[FERRY_FR])).toEqual(FRENCH);

      // Without its source, an import keeps the file as it is.
      await deleteInBraze(key, "templates", FERRY);
      expect(await run()).toMatchObject({
        output: { importBrazeTemplates: { imported: 0, failed: 1 } },
      });
      expect(await readTranslationsBySource(project.projectId)).toEqual(approved(FRENCH_TEXTS));

      await setBrazeMode(key, "expired");
      const expired = await run();
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired)).toContain("did not accept the API key");
      expect((await requestBrazeLibrary({ identity: owner })).body).toMatchObject({
        message: expect.stringContaining("rejected the saved API key"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.campaigns
  it(
    "translates the texts of campaigns and Canvases, and names a language that a message lacks",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Braze E2E", {
        sourceLocale: "en",
        targetLocales: ["fr-FR", "de-DE"],
      });
      const key = await connectBraze(owner, project);
      const source = { title: "Sail today, {{${first_name}}}", button: "Book now" };
      const message = { name: "Variant 1", source, locales: { "fr-FR": {}, "es-ES": {} } };
      await loadBrazeAccount(key, {
        campaigns: [
          { id: "launch", name: "Launch", draft: true, messages: { v1: message } },
          { id: "plain", name: "Plain", draft: true, messages: { v1: { name: "V", source } } },
          { id: "live", name: "Live", draft: false, messages: { v1: message } },
        ],
        canvases: [
          {
            id: "journey",
            name: "Journey",
            draft: true,
            steps: [
              {
                id: "s1",
                name: "Day 1",
                messages: {
                  v1: { ...message, source: { title: "Day one" }, locales: { "fr-FR": {} } },
                },
              },
            ],
          },
        ],
      });
      const automationId = await seedBrazeCampaignAutomation(project, owner);
      const run = (pushed?: { sourcePaths: string[] }) =>
        runServiceAutomation(page, project, automationId, pushed);
      const imported = await run();
      expect(imported.output, JSON.stringify(imported)).toMatchObject({
        importBrazeCampaigns: {
          imported: 2,
          skipped: 2,
          failed: 0,
          warnings: expect.arrayContaining([
            expect.stringMatching(/^Plain: .*no texts to translate/),
            expect.stringMatching(/^Live: .*it is live/),
          ]),
        },
      });

      const french = { title: "Embarquez, {{${first_name}}}", button: "Réserver" };
      for (const locale of ["fr-FR", "de-DE"]) {
        await writeApprovedTranslations(project, locale, {
          [source.title]: french.title,
          [source.button]: french.button,
        });
      }
      await writeApprovedTranslations(project, "fr-FR", { "Day one": "Premier jour" });
      const paths = {
        sourcePaths: [
          buildBrazeCampaignSourcePath({
            campaignId: "launch",
            campaignName: "Launch",
            messageVariationId: "v1",
            variationName: "Variant 1",
          }),
          buildBrazeCanvasSourcePath({
            workflowId: "journey",
            canvasName: "Journey",
            stepId: "s1",
            stepName: "Day 1",
            messageVariationId: "v1",
            variationName: "Variant 1",
          }),
        ],
      };
      const pushed = await run(paths);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushBrazeCampaigns: {
          pushedLocales: 2,
          failedLocales: 0,
          warnings: [expect.stringContaining("[de-DE]: the message does not have this language")],
        },
      });
      const after = await readBrazeAccount(key);
      expect(after.campaigns[0]!.messages.v1!.locales).toEqual({ "fr-FR": french, "es-ES": {} });
      expect(after.canvases[0]!.steps[0]!.messages.v1!.locales).toEqual({
        "fr-FR": { title: "Premier jour" },
      });

      // The same text again is neither pushed nor taken over.
      expect((await run(paths)).output).toMatchObject({ pushBrazeCampaigns: { pushedLocales: 0 } });
      await writeApprovedTranslations(project, "fr-FR", { [source.button]: "Je réserve" });
      await run();
      expect((await run(paths)).output).toMatchObject({ pushBrazeCampaigns: { pushedLocales: 1 } });
      expect((await readBrazeAccount(key)).campaigns[0]!.messages.v1!.locales).toMatchObject({
        "fr-FR": { ...french, button: "Je réserve" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.template
  it(
    "imports and translates a template with the ready-made automation, and sends it back once approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Braze E2E", {
        sourceLocale: "en",
      });
      const key = await connectBraze(owner, project);
      await loadBrazeAccount(key, { templates: [ferry] });
      await openNewAutomation(page, project, "?template=translate-braze-email-templates");
      const { automationId } = await createWithTemplate(page, "Ferry welcome");
      expect(await readAutomation(automationId)).toMatchObject({
        status: "active",
        triggerConfig: { mode: "scheduled" },
        toolConfig: {
          braze: { templateIds: [FERRY] },
          assignTranslateWithAgent: { enabled: true },
        },
      });

      const imported = await runServiceAutomation(page, project, automationId);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importBrazeTemplates: { imported: 1, jobsCreated: 1 } },
      });
      await vi.waitFor(async () => {
        expect(await readTranslationJobs(project.projectId)).toMatchObject([
          { status: "succeeded" },
        ]);
      }, BACKGROUND_WORK);
      await openEmail(page, project, FERRY_PATH);
      await approveAllTranslations(page, project.projectId, 4);
      await runServiceAutomation(page, project, automationId, push);
      expect(brazeTexts((await readBrazeAccount(key)).templates[FERRY_FR])).toEqual({
        subject: `[fr-FR] ${SUBJECT}`,
        preheader: `[fr-FR] ${PREVIEW}`,
        body: body(`[fr-FR] ${GREETING}`, `[fr-FR] ${GOODBYE}`),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.braze > connect.email.braze.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, key, automationId, run } = await provisionBraze(page, {
        templates: [ferry, frenchCopy],
      });
      await run();
      const before = await readTranslationsBySource(project.projectId);
      expect(before).toEqual(approved(FRENCH_TEXTS));
      const account = await readBrazeAccount(key);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "PUT", "/pipes/braze/settings", {
          restEndpoint: BRAZE_CLUSTER,
          secret: key,
        }),
        requestBrazeLibrary(translator),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openEmail(page, project, FERRY_PATH);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { settings, connect, manage } = integrationRow(page, BRAZE_PIPES_SLUG);
      await manage.click();
      await settings
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestBrazeLibrary({ identity: owner })).status).not.toBe(200);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await run(push)).toMatchObject({ status: "failed" });
      expect(await readTranslationsBySource(project.projectId)).toEqual(before);
      expect(await readBrazeAccount(key)).toEqual(account);
    },
    TEST_TIMEOUT_MS,
  );
});
