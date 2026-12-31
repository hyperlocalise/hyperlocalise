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
 * Storyblok: connect a space, import its stories as files, and push approved translations back to the
 * stories' other languages. Storyblok is docker/storyblok-mock-e2e, at its real addresses.
 */

import { toolValuesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-tool-values.messages";
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { connectionDisconnectDialogMessages as disconnectMessages } from "@/packages/integrations/browsing-integrations/disconnect-dialog.messages";
import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { integrationRowMessages as rowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { storyblokConnectionPanelMessages as panelMessages } from "@/packages/integrations/connecting-content-systems/storyblok-connection-panel.messages";
import { db, schema } from "@/lib/database/client";
import { storyblokPushUiMessages as pushMessages } from "@/lib/storyblok/storyblok-push-ui.messages";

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
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  saveDraft,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { openIntegrations, serviceRow } from "../helpers/pipes-fixture";
import {
  connectionPayload,
  connectSpace,
  createSpace,
  deleteStory,
  editStory,
  readConnections,
  readStory,
  runStoryblokAutomation,
  type SeedStory,
  seedStoryblokAutomation,
  setStoryblokMode,
  storyPath,
  type StoryTexts,
} from "../helpers/storyblok-fixture";
import { uiText } from "../helpers/ui-text";
import { failureNotice } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

/** A story in the News folder, and the keys of its text. */
const HARBOUR = "101";
const HARBOUR_SLUG = "news/harbour";
const TITLE = "0c1f:page:title";
const INTRO = "0c1f:page:intro";
const PIER = "102";

const harbour = (
  english: StoryTexts = { [TITLE]: "Harbour" },
  translations: Record<string, StoryTexts> = {},
): SeedStory => ({
  id: HARBOUR,
  fullSlug: HARBOUR_SLUG,
  texts: { default: english, ...translations },
});

const pier: SeedStory = {
  id: PIER,
  fullSlug: "places/pier",
  texts: { default: { "7be2:page:title": "Pier" } },
};

const approved = (texts: StoryTexts) =>
  Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [key, { text, status: "approved" as const }]),
  );

/** A project with an automation that imports the stories of a new space. */
async function provisionStoryblok(
  page: Page,
  stories: SeedStory[],
  options: { targetLocales?: string[]; languages?: { code: string; name: string }[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Storyblok E2E", options);
  const space = await createSpace(stories, { languages: options.languages });
  const connectionId = await connectSpace(owner, space);
  const automationId = await seedStoryblokAutomation(project, connectionId);
  const run = (push?: { sourcePaths: string[] }) =>
    runStoryblokAutomation(page, project, automationId, push);
  return { owner, project, space, connectionId, automationId, run };
}

/** Opens Storyblok's settings on the Integrations page. `label` is the button that opens it. */
async function openStoryblokSettings(page: Page, owner: EmulatorIdentity, label: string) {
  await openIntegrations(page, owner);
  await waitForSettledPage(page);
  const { row, settings } = serviceRow(page, "Storyblok");
  await row.getByRole("button", { name: label }).click();
  return settings;
}

describe("Storyblok", () => {
  useE2eBrowser();

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.connect
  it(
    "connects a space, and saves nothing when Storyblok refuses the token or lacks the export",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Storyblok E2E");
      const space = await createSpace([harbour(), pier]);
      const wrongToken = `pat-${randomUUID()}`;

      const settings = await openStoryblokSettings(page, owner, uiText(rowMessages.connect));
      const token = settings.getByLabel(uiText(panelMessages.accessTokenLabel));
      const load = settings.getByRole("button", { name: uiText(panelMessages.loadSpaces) });
      const save = settings.getByRole("button", { name: uiText(panelMessages.saveConnection) });
      const region = settings.getByRole("combobox").first();
      const refusal = failureNotice(page, "Invalid or expired Storyblok personal access token.");

      // The space is in the United States, and the form starts with Europe.
      await token.fill(space.token);
      await load.click();
      await refusal.waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await save.count()).toBe(0);
      const refused = await requestAs({ identity: owner }, "POST", "/storyblok-connections", {
        ...connectionPayload(space),
        accessToken: wrongToken,
      });
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(await readConnections(project.organizationId)).toEqual([]);

      await region.click();
      await page.getByRole("option", { name: uiText(panelMessages.regionUs) }).click();
      await load.click();
      await settings.getByRole("checkbox", { name: "news" }).click({ timeout: UI_TIMEOUT_MS });
      await save.click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toMatchObject([
          {
            spaceId: space.spaceId,
            region: "us",
            folderSlugs: ["news"],
            validationStatus: "valid",
          },
        ]);
      }, SAVED);

      // Neither a wrong token nor a space that the token does not reach takes its place.
      const [connection] = await readConnections(project.organizationId);
      const path = `/storyblok-connections/${connection!.id}`;
      for (const change of [{ accessToken: wrongToken }, { spaceId: "1" }, { region: "eu" }]) {
        const replaced = await requestAs({ identity: owner }, "PATCH", path, change);
        expect(replaced.status, JSON.stringify(replaced.body)).toBe(400);
      }
      expect(await readConnections(project.organizationId)).toEqual([connection]);

      const cheaper = await createSpace([harbour()], { canExport: false });
      const lacking = await requestAs(
        { identity: owner },
        "POST",
        "/storyblok-connections",
        connectionPayload(cheaper),
      );
      expect(lacking.status).toBe(400);
      expect(JSON.stringify(lacking.body)).toContain("plan doesn't include translation export");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.publish
  it(
    "imports a folder, and pushes a story back from the editor once it is approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Storyblok E2E");
      // Storyblok gives each piece of a rich text its own key, and keeps the links to itself.
      const richText = "5d3a:paragraph:@richtext:richtext/content[0:paragraph].content";
      const english: StoryTexts = {
        [TITLE]: "Harbour opens",
        [`${richText}[0].text`]: "Read the tide",
        [`${richText}[1].text`]: "guide",
      };
      const space = await createSpace([harbour(english), pier]);
      const connectionId = await connectSpace(owner, space);
      const sourcePath = storyPath(space, HARBOUR_SLUG);

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/new"),
        "page-automation-new",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate stories");
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the stories.");
      await addTool(page, uiText(formMessages.syncStoryblokTitle));
      await changeToolSettings(page, uiText(formMessages.syncStoryblokTitle), async () => {
        await tickToolContent(page, uiText(toolValuesMessages.folders), "news");
      });
      await formButton(page, uiText(newPageMessages.createAutomation)).click();
      await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      const automationId = new URL(page.url()).pathname.split("/").at(-1)!;
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          storyblok: {
            connectionId,
            folderSlugs: ["news"],
            existingTranslationPolicy: "seed_empty",
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importStoryblokStories: { imported: 1, failed: 0 } },
      });

      // Nothing goes out before every text is approved.
      await openContentEditor(page, project, sourcePath);
      const french = {
        [TITLE]: "Le port ouvre",
        [`${richText}[0].text`]: "Lisez les marées",
        [`${richText}[1].text`]: "horaires",
      };
      for (const [key, translation] of Object.entries(french)) {
        await saveDraft(page, editorRow(page, english[key]!).first(), translation);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(3);
      }, SAVED);
      const early = await runStoryblokAutomation(page, project, automationId, {
        sourcePaths: [sourcePath],
      });
      expect(early.output).toMatchObject({
        pushStoryblokTranslations: {
          pushedLocales: 0,
          outcomes: [{ locale: "fr-FR", status: "skipped", reason: "incomplete_translations" }],
        },
      });
      expect(await readStory(space, HARBOUR)).toEqual({ default: english });

      await openContentEditor(page, project, sourcePath);
      await approveAllTranslations(page, project.projectId, 3);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      const dialog = page.getByRole("dialog", { name: uiText(pushMessages.selectDocumentsTitle) });
      await dialog
        .getByRole("button", { name: uiText(pushMessages.pushSelectedDocuments, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({ status: "succeeded" });
      expect(await readStory(space, HARBOUR)).toEqual({ default: english, fr: french });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.existing
  it(
    "takes over translations that Storyblok has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const space = await createSpace([
        harbour({ [TITLE]: "Harbour" }, { fr: { [TITLE]: "Le port" } }),
      ]);
      const connectionId = await connectSpace(owner, space);
      const start = async (existingTranslationPolicy: string) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy);
        const automationId = await seedStoryblokAutomation(project, connectionId, {
          existingTranslationPolicy: existingTranslationPolicy as "seed_empty",
        });
        const run = () => runStoryblokAutomation(page, project, automationId);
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

      // Somebody works on two of them here, then an editor changes the French text in Storyblok.
      for (const { project } of [edited, overwrite]) {
        await openContentEditor(page, project, storyPath(space, HARBOUR_SLUG));
        await saveDraft(page, editorRow(page, "Harbour").first(), "Le havre");
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))[TITLE]!.text).toBe("Le havre");
        }, SAVED);
      }
      // The same text again is not a change.
      await overwrite.run();
      expect(await titles([overwrite])).toEqual(["Le havre"]);

      await editStory(space, HARBOUR, { language: "fr", texts: { [TITLE]: "Le vieux port" } });
      for (const { run } of all) {
        await run();
      }
      expect(await titles(all)).toEqual(["Le port", "Le vieux port", "Le havre", "Le vieux port"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.again
  it(
    "imports only what changed, and keeps the translations of the rest",
    async () => {
      const page = getE2ePage();
      const { project, space, run } = await provisionStoryblok(page, [
        harbour({ [TITLE]: "Harbour", [INTRO]: "Open daily" }),
        pier,
      ]);
      const sourcePath = storyPath(space, HARBOUR_SLUG);
      expect((await run()).output).toMatchObject({ importStoryblokStories: { imported: 2 } });
      expect((await run()).output).toMatchObject({ importStoryblokStories: { imported: 0 } });

      await openContentEditor(page, project, sourcePath);
      for (const [source, translation] of [
        ["Harbour", "Le port"],
        ["Open daily", "Ouvert tous les jours"],
      ] as const) {
        await saveDraft(page, editorRow(page, source).first(), translation);
      }
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toMatchObject({
          [TITLE]: { text: "Le port" },
          [INTRO]: { text: "Ouvert tous les jours" },
        });
      }, SAVED);

      // The story moves to another folder in Storyblok. It stays the same file.
      await editStory(space, HARBOUR, {
        fullSlug: "places/harbour",
        texts: { [INTRO]: "Open on weekends" },
      });
      expect((await run()).output).toMatchObject({
        importStoryblokStories: { imported: 1, failed: 0 },
      });
      await openContentEditor(page, project, sourcePath);
      await editorRow(page, "Open on weekends").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await readTranslations(project.projectId))[TITLE]!.text).toBe("Le port");

      // Translations of text that Storyblok has changed since are not pushed.
      await editStory(space, HARBOUR, { texts: { [INTRO]: "Closed" } });
      expect((await run({ sourcePaths: [sourcePath] })).output).toMatchObject({
        pushStoryblokTranslations: { outcomes: [{ status: "skipped", reason: "source_changed" }] },
      });
      expect(await readStory(space, HARBOUR)).not.toHaveProperty("fr");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.languages
  it(
    "names the languages that the space lacks, fills the others, and takes in one added later",
    async () => {
      const page = getE2ePage();
      const languages = [
        { code: "fr", name: "French" },
        { code: "pt-br", name: "Portuguese (Brazil)" },
        { code: "zh-hans", name: "Chinese (Simplified)" },
        { code: "zh-hant", name: "Chinese (Traditional)" },
        { code: "de", name: "German" },
      ];
      const { project, space, run } = await provisionStoryblok(
        page,
        [harbour({ [TITLE]: "Harbour" }, { de: { [TITLE]: "Der Hafen" } })],
        { targetLocales: ["fr-FR", "pt-BR", "zh-CN", "es-ES"], languages },
      );
      // Two kinds of Chinese could fit, and the app does not guess.
      const missing = ["zh-CN", "es-ES"].map((locale) => ({
        locale,
        reason: "target_locale_unmapped",
      }));
      expect((await run()).output).toMatchObject({
        importStoryblokStories: { imported: 1, skippedTargets: missing },
      });
      await seedTranslations(project, "fr-FR", approved({ [TITLE]: "Le port" }));
      await seedTranslations(project, "pt-BR", approved({ [TITLE]: "O porto" }));

      const pushed = await run({ sourcePaths: [storyPath(space, HARBOUR_SLUG)] });
      const { outcomes } = (pushed.output as { pushStoryblokTranslations: { outcomes: unknown[] } })
        .pushStoryblokTranslations;
      expect(outcomes).toEqual([
        { storyId: HARBOUR, locale: "fr-FR", status: "translated" },
        { storyId: HARBOUR, locale: "pt-BR", status: "translated" },
        ...missing.map((skipped) => ({ storyId: HARBOUR, status: "skipped", ...skipped })),
      ]);
      expect(await readStory(space, HARBOUR)).toEqual({
        default: { [TITLE]: "Harbour" },
        fr: { [TITLE]: "Le port" },
        "pt-br": { [TITLE]: "O porto" },
        de: { [TITLE]: "Der Hafen" },
      });

      // The project gets German. The story has not changed, and its German text still comes in.
      await db
        .update(schema.projects)
        .set({ targetLocales: ["fr-FR", "pt-BR", "de-DE"] })
        .where(eq(schema.projects.id, project.projectId));
      await run();
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(
        approved({ [TITLE]: "Der Hafen" }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.trouble
  it(
    "waits while Storyblok is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { project, space, run } = await provisionStoryblok(page, [harbour()], {
        targetLocales: ["fr-FR", "de-DE"],
        languages: [
          { code: "fr", name: "French" },
          { code: "de", name: "German" },
        ],
      });
      const push = { sourcePaths: [storyPath(space, HARBOUR_SLUG)] };
      await setStoryblokMode(space, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importStoryblokStories: { imported: 1, failed: 0 },
      });
      await seedTranslations(project, "fr-FR", approved({ [TITLE]: "Le port" }));
      await seedTranslations(project, "de-DE", approved({ [TITLE]: "Der Hafen" }));

      await setStoryblokMode(space, "failing", { after: 1 });
      expect((await run(push)).output).toMatchObject({
        pushStoryblokTranslations: { pushedLocales: 1, failedLocales: 1 },
      });
      expect(await readStory(space, HARBOUR)).not.toHaveProperty("de");

      expect((await run(push)).output).toMatchObject({
        pushStoryblokTranslations: {
          outcomes: [
            { locale: "fr-FR", status: "skipped", reason: "unchanged" },
            { locale: "de-DE", status: "translated" },
          ],
        },
      });
      expect(await readStory(space, HARBOUR)).toMatchObject({
        fr: { [TITLE]: "Le port" },
        de: { [TITLE]: "Der Hafen" },
      });

      await setStoryblokMode(space, "expired");
      const expired = await run(push);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired.error)).toContain("Unauthorized");

      await setStoryblokMode(space, "normal");
      await deleteStory(space, HARBOUR);
      expect(await run(push)).toMatchObject({
        status: "failed",
        output: {
          pushStoryblokTranslations: {
            outcomes: [
              { locale: "fr-FR", status: "failed", reason: "story_deleted" },
              { locale: "de-DE", status: "failed", reason: "story_deleted" },
            ],
          },
        },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.cms > connect.cms.storyblok > connect.cms.storyblok.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, space, connectionId, automationId, run } = await provisionStoryblok(
        page,
        [harbour({ [TITLE]: "Harbour" }, { fr: { [TITLE]: "Le port" } })],
      );
      await run();
      const before = await readTranslations(project.projectId);
      expect(before).toEqual(approved({ [TITLE]: "Le port" }));

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const path = `/storyblok-connections/${connectionId}`;
      const refused = await Promise.all([
        requestAs(translator, "POST", "/storyblok-connections", connectionPayload(space)),
        requestAs(translator, "PATCH", path, { enabled: false }),
        requestAs(translator, "DELETE", path),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
      await switchTo(page, translator);
      await openContentEditor(page, project, storyPath(space, HARBOUR_SLUG));
      await editorRow(page, "Harbour").first().waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      const settings = await openStoryblokSettings(page, owner, uiText(rowMessages.manage));
      await settings.getByRole("button", { name: uiText(panelMessages.disconnect) }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(disconnectMessages.confirm, { service: "Storyblok" }) })
        .click();
      await vi.waitFor(async () => {
        expect(await readConnections(project.organizationId)).toEqual([]);
      }, SAVED);
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect(await readStory(space, HARBOUR)).toMatchObject({ fr: { [TITLE]: "Le port" } });
    },
    TEST_TIMEOUT_MS,
  );
});
