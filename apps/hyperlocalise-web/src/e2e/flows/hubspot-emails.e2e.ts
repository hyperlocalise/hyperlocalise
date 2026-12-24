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
 * HL-2022: marketing emails from HubSpot. An automation imports them as files, and people push the
 * approved translations back from the editor as unpublished copies. HubSpot is docker/hubspot-mock-e2e,
 * at its real address. Connecting in the sign-in window is in pipes-connection.e2e.ts.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationsNewPageContentMessages as newPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-new-page-content.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { connectorSettingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { hubspotConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/hubspot-connection-panel.messages";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { hubspotPushUiMessages as pushMessages } from "@/lib/hubspot/hubspot-push-ui.messages";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  chooseFormMenuItem,
  formButton,
  readAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  approveTranslation,
  editorRow,
  readTranslations,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import {
  deleteHubspotEmail,
  editHubspotEmail,
  hubspotEmail,
  type HubspotEmail,
  type HubspotSettings,
  hubspotTexts,
  loadHubspotAccount,
  readHubspotEmails,
  requestHubspotLibrary,
  seedHubspotAutomation,
  setHubspotMode,
} from "../helpers/hubspot-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readTranslationJobs } from "../helpers/job-page-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  connectWithToken,
  expectLostTagIsFlagged,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { hubspotRow, openIntegrations } from "../helpers/pipes-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FERRY = "100";
const FERRY_PATH = "hubspot/emails/100/ferry-welcome.html";
const FERRY_FR = "Ferry welcome [fr-FR]";
const push = { sourcePaths: [FERRY_PATH] };

const ENGLISH = {
  subject: "Welcome aboard, {{ contact.firstname }}",
  preview: "Your ticket is inside",
  greeting: "<p>Your first crossing is free.</p>",
};
const FRENCH = {
  subject: "Bienvenue à bord, {{ contact.firstname }}",
  preview: "Votre billet est ici",
  greeting: "<p>Votre première traversée est gratuite.</p>",
};

/** What the project holds: each source text, with its translation. */
const FRENCH_TEXTS = {
  [ENGLISH.subject]: FRENCH.subject,
  [ENGLISH.preview]: FRENCH.preview,
  "Your first crossing is free.": "Votre première traversée est gratuite.",
};

const ferryEmail = (fields?: Partial<HubspotEmail>) =>
  hubspotEmail(FERRY, "Ferry welcome", ENGLISH, fields);
const frenchCopy = (texts: Partial<typeof FRENCH> = {}) =>
  hubspotEmail("101", FERRY_FR, { ...FRENCH, ...texts }, { language: "fr-fr", clonedFrom: FERRY });

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

/** A project with an automation that imports the ferry email with the owner's connection. */
async function provisionHubspot(
  page: Page,
  emails: HubspotEmail[],
  { targetLocales, ...settings }: HubspotSettings & { targetLocales?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "HubSpot E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
  await loadHubspotAccount(token, emails);
  const automationId = await seedHubspotAutomation(project, owner, {
    emailIds: [FERRY],
    ...settings,
  });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  return { owner, project, token, automationId, run };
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

/** Ticks an email in the open form, and creates the automation. */
async function createWithEmail(page: Page, name: string) {
  await page
    .getByRole("checkbox", { name: uiText(connectorSettingsMessages.selectItem, { name }) })
    .click({ timeout: UI_TIMEOUT_MS });
  await formButton(page, uiText(newPageMessages.createAutomation)).click();
  await page.waitForURL(/\/automations\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

describe("HubSpot emails", () => {
  useE2eBrowser();

  // @journey connect.email.hubspot > connect.email.hubspot.publish
  it(
    "imports a chosen email, and pushes its approved translation back as an unpublished copy",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "HubSpot E2E", {
        sourceLocale: "en",
      });
      const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
      await loadHubspotAccount(token, [
        ...["Spring sale", "Newsletter [de-DE]"].map((name, index) =>
          hubspotEmail(`${index + 1}`, name, ENGLISH),
        ),
        ferryEmail({ isPublished: true }),
      ]);

      await openNewAutomation(page, project);
      await page
        .getByRole("textbox", { name: uiText(formMessages.automationNameLabel) })
        .fill("Translate emails");
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill("Import the emails.");
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.syncHubspotTitle),
      );
      // Copies in other languages are not offered.
      await page.getByText("Spring sale", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await page.getByText("Newsletter [de-DE]", { exact: true }).count()).toBe(0);
      const automationId = await createWithEmail(page, "Ferry welcome");
      expect(await readAutomation(automationId)).toMatchObject({
        toolConfig: {
          hubspot: {
            workosUserId: owner.workosUserId,
            emailIds: [FERRY],
            existingTranslationPolicy: "seed_empty",
          },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importHubspotContent: { imported: 1, failed: 0 } },
      });

      const before = await readHubspotEmails(token);
      await openEmail(page, project, FERRY_PATH);
      await expectLostTagIsFlagged(
        page,
        editorRow(page, ENGLISH.subject),
        "Bienvenue à bord",
        "contact.firstname",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(3);
      }, SAVED);
      // Nothing goes out before it is approved.
      expect((await runServiceAutomation(page, project, automationId, push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 0 },
      });
      expect(await readHubspotEmails(token)).toEqual(before);

      await openEmail(page, project, FERRY_PATH);
      await approveAllTranslations(page, project.projectId, 3);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: { pushHubspotContent: { pushedLocales: 1, failedLocales: 0 } },
      });

      const { [FERRY_FR]: copy, ...rest } = await readHubspotEmails(token);
      expect(copy).toMatchObject({ language: "fr-fr", clonedFrom: FERRY, isPublished: false });
      expect(hubspotTexts(copy!)).toEqual(FRENCH);
      expect(rest).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.languages
  it(
    "keeps French and Canadian French apart, and names a language that HubSpot lacks",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(page, [ferryEmail()], {
        targetLocales: ["fr-FR", "fr-CA", "ht-HT"],
      });
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      await writeApprovedTranslations(project, "fr-CA", {
        ...FRENCH_TEXTS,
        [ENGLISH.preview]: "Votre billet est ci-joint",
      });
      await writeApprovedTranslations(project, "ht-HT", { [ENGLISH.preview]: "Tikè ou a anndan" });
      const pushed = await run(push);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: {
          pushHubspotContent: {
            pushedLocales: 2,
            warnings: [expect.stringContaining("ht-HT")],
          },
        },
      });
      const {
        [FERRY_FR]: french,
        "Ferry welcome [fr-CA]": canadian,
        ...rest
      } = await readHubspotEmails(token);
      expect(Object.keys(rest)).toEqual(["Ferry welcome"]);
      expect([french!.language, canadian!.language]).toEqual(["fr-fr", "fr-ca"]);
      expect(hubspotTexts(french!)).toEqual(FRENCH);
      expect(hubspotTexts(canadian!)).toEqual({ ...FRENCH, preview: "Votre billet est ci-joint" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.existing
  it(
    "takes over translations that HubSpot has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
      await loadHubspotAccount(token, [ferryEmail(), frenchCopy()]);
      const start = async (
        existingTranslationPolicy: HubspotSettings["existingTranslationPolicy"],
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy!, {
          sourceLocale: "en",
        });
        const automationId = await seedHubspotAutomation(project, owner, {
          emailIds: [FERRY],
          existingTranslationPolicy,
        });
        const run = (pushed?: { sourcePaths: string[] }) =>
          runServiceAutomation(page, project, automationId, pushed);
        await run();
        return { project, run };
      };
      const previews = async (projects: Awaited<ReturnType<typeof start>>[]) =>
        Promise.all(
          projects.map(
            async ({ project }) =>
              (await readTranslationsBySource(project.projectId))[ENGLISH.preview]?.text,
          ),
        );

      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      expect(await readTranslationsBySource(empty.project.projectId)).toEqual(
        approved(FRENCH_TEXTS),
      );
      expect(await previews(all)).toEqual(Array.from({ length: 4 }, () => FRENCH.preview));

      // Somebody works on two of them here. The same text from HubSpot again is not a change.
      for (const { project } of [edited, overwrite]) {
        await writeApprovedTranslations(project, "fr-FR", { [ENGLISH.preview]: "Billet inclus" });
      }
      await overwrite.run();
      expect(await previews([overwrite])).toEqual(["Billet inclus"]);

      await editHubspotEmail(token, "101", { preview: "Votre billet vous attend" });
      for (const { run } of all) {
        await run();
      }
      expect(await previews(all)).toEqual([
        FRENCH.preview,
        "Votre billet vous attend",
        "Billet inclus",
        "Votre billet vous attend",
      ]);

      // A copy that somebody else made stays as it is with "Only empty locales".
      const before = await readHubspotEmails(token);
      expect((await empty.run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 0 },
      });
      expect(await readHubspotEmails(token)).toEqual(before);
      // The other automations took it over, so they may update it.
      expect((await edited.run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 1 },
      });
      expect(hubspotTexts((await readHubspotEmails(token))[FERRY_FR]!).preview).toBe(
        "Billet inclus",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.again
  it(
    "asks only for the text that changed, and updates the copy it made before",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(page, [ferryEmail()]);
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      expect((await run(push)).output).toMatchObject({ pushHubspotContent: { pushedLocales: 1 } });
      const first = (await readHubspotEmails(token))[FERRY_FR]!;
      // Nothing changed, so there is nothing to push or to take over.
      expect((await run(push)).output).toMatchObject({ pushHubspotContent: { pushedLocales: 0 } });
      expect((await readHubspotEmails(token))[FERRY_FR]).toEqual(first);

      // A marketer rewrites the greeting, adds a block and renames the email.
      await editHubspotEmail(token, FERRY, {
        name: "Ferry hello",
        widgets: { greeting: "<p>Children sail free.</p>", postscript: "<p>See you soon.</p>" },
      });
      expect((await run()).output).toMatchObject({
        importHubspotContent: { imported: 1, failed: 0 },
      });
      const { "Children sail free.": changed, ...kept } = await readTranslationsBySource(
        project.projectId,
      );
      expect(changed?.status ?? "missing").not.toBe("approved");
      expect(kept).toEqual(
        approved({ [ENGLISH.subject]: FRENCH.subject, [ENGLISH.preview]: FRENCH.preview }),
      );

      await openEmail(page, project, FERRY_PATH);
      const written = {
        "Children sail free.": "Gratuit pour les enfants.",
        "See you soon.": "À bientôt.",
      };
      for (const [source, text] of Object.entries(written)) {
        await saveDraft(page, editorRow(page, source), text);
        await approveTranslation(editorRow(page, source));
        await vi.waitFor(async () => {
          expect(await readTranslationsBySource(project.projectId)).toMatchObject(
            approved({ [source]: text }),
          );
        }, SAVED);
      }
      // The copy gets the new greeting. It has no place for the new block, and the run says so.
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushHubspotContent: {
          pushedLocales: 1,
          failedLocales: 0,
          warnings: [expect.stringContaining("lacks 1 block")],
        },
      });
      const translated = {
        subject: FRENCH.subject,
        preview: FRENCH.preview,
        greeting: "<p>Gratuit pour les enfants.</p>",
      };
      const updated = Object.values(await readHubspotEmails(token));
      expect(updated.map(({ id }) => id)).toEqual([FERRY, first.id]);
      expect(hubspotTexts(updated[1]!)).toEqual(translated);

      // Without the old copy, the next push makes a complete one.
      await deleteHubspotEmail(token, first.id);
      expect((await run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 1, warnings: [] },
      });
      const remade = Object.values(await readHubspotEmails(token));
      expect(remade).toHaveLength(2);
      expect(hubspotTexts(remade[1]!)).toEqual({
        ...translated,
        postscript: "<p>À bientôt.</p>",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.teammate
  it(
    "leaves a copy alone that a teammate changed in HubSpot, also after a push of another language",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(page, [ferryEmail()], {
        targetLocales: ["fr-FR", "de-DE"],
        overwriteWhenRemoteNewer: false,
      });
      await run();
      for (const locale of ["fr-FR", "de-DE"]) {
        await writeApprovedTranslations(project, locale, FRENCH_TEXTS);
      }
      expect((await run(push)).output).toMatchObject({ pushHubspotContent: { pushedLocales: 2 } });

      const { id } = (await readHubspotEmails(token))[FERRY_FR]!;
      await editHubspotEmail(token, id, { preview: "Votre billet, enfin" });
      await writeApprovedTranslations(project, "de-DE", { [ENGLISH.preview]: "Ihr Ticket" });
      expect((await run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 1, warnings: [] },
      });

      await writeApprovedTranslations(project, "fr-FR", { [ENGLISH.preview]: "Billet inclus" });
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject({
        pushHubspotContent: {
          pushedLocales: 0,
          failedLocales: 0,
          warnings: [expect.stringContaining("[fr-FR]: left as it is")],
        },
      });
      const emails = await readHubspotEmails(token);
      expect(hubspotTexts(emails[FERRY_FR]!).preview).toBe("Votre billet, enfin");
      expect(hubspotTexts(emails["Ferry welcome [de-DE]"]!).preview).toBe("Ihr Ticket");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.trouble
  it(
    "waits while HubSpot is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, run } = await provisionHubspot(page, [ferryEmail()], {
        targetLocales: ["fr-FR", "de-DE"],
      });
      await setHubspotMode(token, "busy", { times: 2 });
      expect((await run()).output).toMatchObject({
        importHubspotContent: { imported: 1, failed: 0 },
      });
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      await writeApprovedTranslations(project, "de-DE", {
        ...FRENCH_TEXTS,
        [ENGLISH.preview]: "Ihr Ticket ist dabei",
      });

      // A copy takes two saves: the clone, and its text. The German text fails, and a call is tried
      // three times.
      await setHubspotMode(token, "failing", { after: 3, times: 3 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushHubspotContent: {
          pushedLocales: 1,
          failedLocales: 1,
          warnings: [expect.stringContaining("de-DE")],
        },
      });
      const half = await readHubspotEmails(token);
      expect(hubspotTexts(half[FERRY_FR]!)).toEqual(FRENCH);

      // The second push fills the German copy that it already made, and leaves the French one.
      expect((await run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 1, failedLocales: 0 },
      });
      const whole = await readHubspotEmails(token);
      expect(Object.keys(whole)).toEqual(Object.keys(half));
      expect(whole[FERRY_FR]).toEqual(half[FERRY_FR]);
      expect(hubspotTexts(whole["Ferry welcome [de-DE]"]!).preview).toBe("Ihr Ticket ist dabei");

      // Somebody deletes the French copy in HubSpot. The next push makes it again.
      await deleteHubspotEmail(token, whole[FERRY_FR]!.id);
      expect((await run(push)).output).toMatchObject({
        pushHubspotContent: { pushedLocales: 1, failedLocales: 0 },
      });
      expect(hubspotTexts((await readHubspotEmails(token))[FERRY_FR]!)).toEqual(FRENCH);

      await setHubspotMode(token, "expired");
      const expired = await run(push);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired)).toContain("Reconnect HubSpot");
      expect((await requestHubspotLibrary({ identity: owner })).body).toMatchObject({
        message: expect.stringContaining("Reconnect HubSpot"),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.template
  it(
    "imports and translates an email with the ready-made automation, and sends it back once approved",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "HubSpot E2E", {
        sourceLocale: "en",
      });
      const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
      await loadHubspotAccount(token, [ferryEmail()]);
      await openNewAutomation(page, project, "?template=translate-hubspot-content");
      const automationId = await createWithEmail(page, "Ferry welcome");
      expect(await readAutomation(automationId)).toMatchObject({
        status: "active",
        triggerConfig: { mode: "scheduled" },
        toolConfig: { hubspot: { emailIds: [FERRY] }, assignTranslateWithAgent: { enabled: true } },
      });

      const imported = await runServiceAutomation(page, project, automationId);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: { importHubspotContent: { imported: 1, jobsCreated: 1 } },
      });
      await vi.waitFor(async () => {
        expect(await readTranslationJobs(project.projectId)).toMatchObject([
          { status: "succeeded" },
        ]);
      }, BACKGROUND_WORK);
      await openEmail(page, project, FERRY_PATH);
      await approveAllTranslations(page, project.projectId, 3);
      await runServiceAutomation(page, project, automationId, push);
      expect(hubspotTexts((await readHubspotEmails(token))[FERRY_FR]!)).toEqual({
        subject: `[fr-FR] ${ENGLISH.subject}`,
        preview: `[fr-FR] ${ENGLISH.preview}`,
        greeting: "<p>[fr-FR] Your first crossing is free.</p>",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.hubspot > connect.email.hubspot.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, token, automationId, run } = await provisionHubspot(page, [
        ferryEmail(),
        frenchCopy(),
      ]);
      await run();
      const before = await readTranslationsBySource(project.projectId);
      expect(before).toEqual(approved(FRENCH_TEXTS));
      const emails = await readHubspotEmails(token);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "GET", `/pipes/${HUBSPOT_PIPES_SLUG}/authorize-url`),
        requestHubspotLibrary(translator),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openEmail(page, project, FERRY_PATH);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = hubspotRow(page);
      await manage.click();
      await row
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestHubspotLibrary({ identity: owner })).status).not.toBe(200);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await run(push)).toMatchObject({ status: "failed" });
      expect(await readTranslationsBySource(project.projectId)).toEqual(before);
      expect(await readHubspotEmails(token)).toEqual(emails);
    },
    TEST_TIMEOUT_MS,
  );
});
