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
 * HL-2022: marketing messages from Iterable. An automation imports templates and snippets as files, and
 * people push the approved translations back from the editor as languages of the same template. Iterable is
 * docker/iterable-mock-e2e, at its real addresses.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { connectorSettingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { iterableConnectionPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/iterable-connection-panel.messages";
import {
  ITERABLE_PIPES_SLUG,
  type IterableRegion,
  iterableRegionOptionLabel,
} from "@/lib/iterable/constants";
import { iterablePushUiMessages as pushMessages } from "@/lib/iterable/iterable-push-ui.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { formButton, waitForAutomationRuns } from "../helpers/automation-fixture";
import {
  approveTranslation,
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
import {
  connectIterable,
  deleteIterableTemplate,
  editIterableTemplate,
  type IterableContent,
  type IterableProject,
  type IterableSettings,
  type IterableTemplate,
  loadIterableProject,
  readIterableProject,
  requestIterableLibrary,
  seedIterableAutomation,
  setIterableMode,
} from "../helpers/iterable-fixture";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import {
  createServiceAutomation,
  expectLostTagIsFlagged,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FERRY = 7001;
const FERRY_PATH = "iterable/templates/email/ferry-welcome-7001.html";
const push = { sourcePaths: [FERRY_PATH] };

/** An email whose lounge block is for members only. */
const emailHtml = (greeting: string, lounge: string, top = "") =>
  `<html><head><title>{{subject}}</title></head><body>${top}<p>${greeting}</p>{{#if isMember}}<p>${lounge}</p>{{/if}}<p>{{address}}</p></body></html>`;

const ENGLISH = {
  subject: "Welcome aboard, {{firstName}}",
  preheaderText: "Your ticket is inside",
  html: emailHtml("Hello {{firstName}}, your first crossing is free.", "Relax in our lounge."),
  plainText: "Your crossing is free.\nSee you soon.",
};
const FRENCH = {
  subject: "Bienvenue à bord, {{firstName}}",
  preheaderText: "Votre billet est ici",
  html: emailHtml(
    "Votre première traversée est gratuite, {{firstName}}.",
    "Détendez-vous dans notre salon.",
  ),
  plainText: "Votre traversée est gratuite.\nÀ bientôt.",
};

/** What the project holds: each source text, with its translation. */
const FRENCH_TEXTS = {
  [ENGLISH.subject]: FRENCH.subject,
  [ENGLISH.preheaderText]: FRENCH.preheaderText,
  "Hello {{firstName}}, your first crossing is free.":
    "Votre première traversée est gratuite, {{firstName}}.",
  "Relax in our lounge.": "Détendez-vous dans notre salon.",
  "Your crossing is free.": "Votre traversée est gratuite.",
  "See you soon.": "À bientôt.",
};

const ferryTemplate = (fields: Partial<IterableTemplate> = {}): IterableTemplate => ({
  id: FERRY,
  medium: "Email",
  name: "Ferry welcome",
  editorType: "WYSIWYG",
  settings: { fromName: "Harbour Ferries", fromEmail: "hello@harbour-ferries.test" },
  content: { en: ENGLISH },
  ...fields,
});
const withFrench = (french: IterableContent = FRENCH) =>
  ferryTemplate({ content: { en: ENGLISH, "fr-FR": french } });

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

const readTemplate = async (key: string, id = FERRY) =>
  (await readIterableProject(key)).templates.find((template) => template.id === id);

/** Approves the drafts of these texts in the open editor. */
async function approveRows(page: Page, project: NativeProjectFixture, sources: string[]) {
  for (const source of sources) {
    await approveTranslation(editorRow(page, source));
    await vi.waitFor(async () => {
      const saved = await readTranslationsBySource(project.projectId);
      expect(saved[source]?.status).toBe("approved");
    }, SAVED);
  }
}

/** A project with an automation that imports the ferry email with the owner's connection. */
async function provisionIterable(
  page: Page,
  iterable: Partial<IterableProject>,
  { targetLocales, ...settings }: IterableSettings & { targetLocales?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Iterable E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const key = await connectIterable(owner, project.organizationId);
  await loadIterableProject(key, { locales: ["en", "fr-FR", "de-DE"], ...iterable });
  const automationId = await seedIterableAutomation(project, owner, {
    templateIds: [`${FERRY}`],
    ...settings,
  });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  return { owner, project, key, automationId, run };
}

const pushedOutput = (pushedLocales: number, more: object = {}) => ({
  pushIterableTemplates: { pushedLocales, failedLocales: 0, ...more },
});
const importedOutput = (imported: number, more: object = {}) => ({
  importIterableTemplates: { imported, failed: 0, ...more },
});

describe("Iterable emails", () => {
  useE2eBrowser();

  // @journey connect.email.iterable > connect.email.iterable.publish
  it(
    "connects Iterable with an API key, imports a chosen email, and pushes its approved translation",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Iterable E2E", {
        sourceLocale: "en",
      });
      const key = `e2e${randomUUID()}`;
      await loadIterableProject(key, {
        region: "eu",
        locales: ["en", "fr-FR"],
        templates: [
          ferryTemplate(),
          ferryTemplate({ id: 7002, name: "Old news" }),
          ferryTemplate({ id: 7003, name: "HL Old news (localized)" }),
        ],
      });

      // The key works in its own data center only.
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = integrationRow(page, ITERABLE_PIPES_SLUG);
      await connect.click({ timeout: UI_TIMEOUT_MS });
      const save = async (region: IterableRegion) => {
        await row.getByLabel(uiText(panelMessages.apiKeyLabel), { exact: true }).fill(key);
        await row.getByText(iterableRegionOptionLabel(region), { exact: true }).click();
        await row.getByRole("button", { name: uiText(panelMessages.save), exact: true }).click();
      };
      await save("us");
      await page
        .getByText("Iterable rejected this API key for that data center.")
        .first()
        .waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestIterableLibrary({ identity: owner })).status).not.toBe(200);
      await save("eu");
      await waitForDone(page, doneMarkMessages.saved);
      await manage.waitFor({ timeout: UI_TIMEOUT_MS });
      // Copies that we made are not there to choose.
      const library = (await requestIterableLibrary({ identity: owner })).body as {
        templates: { name: string }[];
      };
      expect(library.templates.map(({ name }) => name)).toEqual(["Ferry welcome", "Old news"]);

      const automationId = await createServiceAutomation(page, project, {
        tool: uiText(formMessages.syncIterableTitle),
        list: uiText(connectorSettingsMessages.iterableTemplates),
        item: "Ferry welcome",
      });
      await formButton(page, uiText(detailMessages.runNow)).click();
      const imported = await waitForAutomationRuns(automationId, 1);
      expect(imported, JSON.stringify(imported)).toMatchObject({
        status: "succeeded",
        output: importedOutput(1),
      });

      // Variables stay in their sentence. Those with no words around them are not work for people.
      const before = await readIterableProject(key);
      const sources = (await readSegments(project.projectId)).map(({ sourceText }) => sourceText);
      expect(sources.toSorted()).toEqual(Object.keys(FRENCH_TEXTS).toSorted());

      await openEmail(page, project, FERRY_PATH);
      await expectLostTagIsFlagged(
        page,
        editorRow(page, ENGLISH.subject),
        "Bienvenue à bord.",
        "{{firstName}}",
      );
      for (const [source, text] of Object.entries(FRENCH_TEXTS)) {
        await saveDraft(page, editorRow(page, source), text);
      }
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(6);
      }, SAVED);
      // Nothing goes out before it is approved.
      expect((await runServiceAutomation(page, project, automationId, push)).output).toMatchObject(
        pushedOutput(0),
      );
      expect(await readIterableProject(key)).toEqual(before);

      await openEmail(page, project, FERRY_PATH);
      await approveRows(page, project, Object.keys(FRENCH_TEXTS));
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 3);
      expect(pushed, JSON.stringify(pushed)).toMatchObject({
        status: "succeeded",
        output: pushedOutput(1),
      });

      // French is a language of the same email. Everything else is as it was.
      const after = await readIterableProject(key);
      expect(after.templates).toEqual([
        { ...before.templates[0], content: { en: ENGLISH, "fr-FR": FRENCH } },
        ...before.templates.slice(1),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.iterable > connect.email.iterable.kinds
  it(
    "translates every kind of template and snippets, with one copy of each drag-and-drop message",
    async () => {
      const page = getE2ePage();
      const inbox = { title: "Boarding soon", subtitle: "Gate two", saveToInbox: true };
      const inApp = (id: number, text: string): IterableTemplate => ({
        id,
        medium: "InApp",
        name: "Boarding",
        settings: { inAppDisplaySettings: { top: { percentage: 10 } } },
        content: { en: { html: `<p>${text}</p>`, inboxMetadata: inbox } },
      });
      const { project, key, run } = await provisionIterable(
        page,
        {
          templates: [
            // Made with the drag-and-drop editor, so Iterable does not let us change them.
            ferryTemplate({ editorType: undefined }),
            inApp(7101, "Have your ticket ready, {{firstName}}."),
            inApp(7102, "Boarding is closed."),
            {
              id: 7201,
              medium: "Push",
              name: "Delay",
              content: { en: { title: "Your ferry is late", message: "New time: {{time}}" } },
            },
            {
              id: 7301,
              medium: "SMS",
              name: "Gate",
              content: { en: { message: "Go to gate {{gate}}." } },
            },
          ],
          snippets: [
            { name: "Footer", content: "<p>Call us any time.</p>", variables: ["phone"] },
            { name: "Footer_de-DE", content: "<p>Rufen Sie uns an.</p>" },
          ],
        },
        { templateIds: [], targetLocales: ["fr-FR", "de-DE"] },
      );
      const imported = await run();
      expect(imported.output, JSON.stringify(imported)).toMatchObject(importedOutput(6));
      const texts = {
        ...FRENCH_TEXTS,
        "Have your ticket ready, {{firstName}}.": "Préparez votre billet, {{firstName}}.",
        "Boarding is closed.": "Embarquement terminé.",
        "Your ferry is late": "Votre ferry est en retard",
        "New time: {{time}}": "Nouvel horaire : {{time}}",
        "Go to gate {{gate}}.": "Allez à la porte {{gate}}.",
        "Call us any time.": "Appelez-nous à tout moment.",
      };
      await writeApprovedTranslations(project, "fr-FR", texts);
      const all = {
        sourcePaths: [
          FERRY_PATH,
          "iterable/templates/in-app/boarding-7101.html",
          "iterable/templates/in-app/boarding-7102.html",
          "iterable/templates/push/delay-7201.json",
          "iterable/templates/sms/gate-7301.json",
          "iterable/snippets/footer.html",
        ],
      };
      const pushed = await run(all);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject(pushedOutput(6));

      const first = await readIterableProject(key);
      const byName = Object.fromEntries(
        first.templates.map((template) => [template.name, template]),
      );
      // The copy has the English text by default, and the sender of the email.
      expect(byName["HL Ferry welcome (localized)"]).toMatchObject({
        settings: { fromName: "Harbour Ferries", fromEmail: "hello@harbour-ferries.test" },
        content: { en: ENGLISH, "fr-FR": FRENCH },
      });
      expect(byName["HL Boarding (localized in-app 7101)"]).toMatchObject({
        settings: { inAppDisplaySettings: { top: { percentage: 10 } } },
        content: {
          en: { html: "<p>Have your ticket ready, {{firstName}}.</p>", inboxMetadata: inbox },
          "fr-FR": { html: "<p>Préparez votre billet, {{firstName}}.</p>" },
        },
      });
      expect(byName["HL Boarding (localized in-app 7102)"]!.content["fr-FR"]).toMatchObject({
        html: "<p>Embarquement terminé.</p>",
        inboxMetadata: { saveToInbox: true },
      });
      expect(byName.Delay!.content["fr-FR"]).toEqual({
        title: "Votre ferry est en retard",
        message: "Nouvel horaire : {{time}}",
      });
      expect(byName.Gate!.content["fr-FR"]).toEqual({ message: "Allez à la porte {{gate}}." });
      expect(first.snippets).toHaveLength(3);
      expect(first.snippets[2]).toEqual({
        name: "Footer_fr-FR",
        content: "<p>Appelez-nous à tout moment.</p>",
        variables: ["phone"],
      });

      // The next import leaves the copies out, and the next push updates them.
      const again = await run();
      expect(again.output, JSON.stringify(again)).toMatchObject(importedOutput(6));
      await writeApprovedTranslations(project, "fr-FR", {
        [ENGLISH.preheaderText]: "Billet inclus",
        "Boarding is closed.": "L'embarquement est fini.",
        "Go to gate {{gate}}.": "Porte {{gate}}.",
        "Call us any time.": "Appelez-nous.",
      });
      expect((await run(all)).output).toMatchObject(pushedOutput(4));
      const second = await readIterableProject(key);
      expect(second.templates.map(({ id }) => id)).toEqual(first.templates.map(({ id }) => id));
      const french = (name: string) =>
        second.templates.find((template) => template.name === name)!.content["fr-FR"];
      expect(french("HL Ferry welcome (localized)")).toEqual({
        ...FRENCH,
        preheaderText: "Billet inclus",
      });
      expect(french("HL Boarding (localized in-app 7102)")).toMatchObject({
        html: "<p>L'embarquement est fini.</p>",
      });
      expect(french("Gate")).toEqual({ message: "Porte {{gate}}." });
      expect(second.snippets[2]!.content).toBe("<p>Appelez-nous.</p>");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.iterable > connect.email.iterable.existing
  it(
    "takes over translations that Iterable has, as the automation says",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const notice: IterableTemplate = {
        id: 7201,
        medium: "Push",
        name: "Delay",
        content: { en: { title: "Late", message: "Sorry" }, "fr-FR": { title: "En retard" } },
      };
      let key = "";
      const start = async (
        existingTranslationPolicy: NonNullable<IterableSettings["existingTranslationPolicy"]>,
      ) => {
        const project = await provisionNativeProjectFixture(owner, existingTranslationPolicy, {
          sourceLocale: "en",
        });
        if (!key) {
          key = await connectIterable(owner, project.organizationId);
          await loadIterableProject(key, {
            locales: ["en", "fr-FR"],
            templates: [withFrench(), notice],
          });
        }
        const automationId = await seedIterableAutomation(project, owner, {
          existingTranslationPolicy,
        });
        const run = () => runServiceAutomation(page, project, automationId);
        await run();
        return { project, run };
      };
      const empty = await start("seed_empty");
      const refresh = await start("refresh_imported");
      const edited = await start("refresh_imported");
      const overwrite = await start("overwrite_all");
      const all = [empty, refresh, edited, overwrite];
      const previews = async (automations: typeof all) =>
        Promise.all(
          automations.map(
            async ({ project }) =>
              (await readTranslationsBySource(project.projectId))[ENGLISH.preheaderText]?.text,
          ),
        );
      expect(await readTranslationsBySource(empty.project.projectId)).toEqual(
        approved({ ...FRENCH_TEXTS, Late: "En retard" }),
      );
      expect(await previews(all)).toEqual(Array.from({ length: 4 }, () => FRENCH.preheaderText));

      // Somebody works on two of them here. The same text from Iterable again is not a change.
      for (const { project } of [edited, overwrite]) {
        await writeApprovedTranslations(project, "fr-FR", {
          [ENGLISH.preheaderText]: "Billet inclus",
        });
      }
      await overwrite.run();
      expect(await previews([overwrite])).toEqual(["Billet inclus"]);

      // A marketer changes the French email, and puts a block on top that the English one does not have.
      await editIterableTemplate(key, FERRY, {
        locale: "fr-FR",
        content: {
          preheaderText: "Votre billet vous attend",
          html: "<p>Promotion</p><p>Bonjour</p><p>Salon</p>",
        },
      });
      for (const { run } of all) {
        await run();
      }
      expect(await previews(all)).toEqual([
        FRENCH.preheaderText,
        "Votre billet vous attend",
        "Billet inclus",
        "Votre billet vous attend",
      ]);
      // No text of the French email lands on another English text.
      expect(await readTranslationsBySource(refresh.project.projectId)).toEqual(
        approved({
          ...FRENCH_TEXTS,
          Late: "En retard",
          [ENGLISH.preheaderText]: "Votre billet vous attend",
        }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.iterable > connect.email.iterable.again
  it(
    "asks only for the text that changed, and keeps what a colleague changed in Iterable",
    async () => {
      const page = getE2ePage();
      const { project, key, run } = await provisionIterable(page, {
        templates: [ferryTemplate()],
      });
      await run();
      await writeApprovedTranslations(project, "fr-FR", FRENCH_TEXTS);
      expect((await run(push)).output).toMatchObject(pushedOutput(1));
      // Nothing changed, so there is nothing to push.
      expect((await run(push)).output).toMatchObject(pushedOutput(0));
      expect(await readTemplate(key)).toEqual(withFrench());

      // A marketer rewrites the greeting, adds a block above it and renames the email.
      const news = "Children sail free, {{firstName}}.";
      await editIterableTemplate(key, FERRY, {
        name: "Ferry hello",
        content: { html: emailHtml(news, "Relax in our lounge.", "<h1>News</h1>") },
      });
      expect((await run()).output).toMatchObject(importedOutput(1));
      const kept = await readTranslationsBySource(project.projectId);
      const open = (await readSegments(project.projectId))
        .map(({ sourceText }) => sourceText)
        .filter((source) => kept[source]?.status !== "approved");
      expect(open.toSorted()).toEqual([news, "News"]);

      await openEmail(page, project, FERRY_PATH);
      await saveDraft(page, editorRow(page, "News"), "Nouvelles");
      await saveDraft(page, editorRow(page, news), "Gratuit pour les enfants, {{firstName}}.");
      await approveRows(page, project, ["News", news]);
      const pushed = await run(push);
      expect(pushed.output, JSON.stringify(pushed)).toMatchObject(pushedOutput(1));
      expect((await readTemplate(key))!.content["fr-FR"]).toEqual({
        ...FRENCH,
        html: emailHtml(
          "Gratuit pour les enfants, {{firstName}}.",
          "Détendez-vous dans notre salon.",
          "<h1>Nouvelles</h1>",
        ),
      });

      // A colleague improves the French in Iterable. A push does not undo it, and says so.
      await editIterableTemplate(key, FERRY, {
        locale: "fr-FR",
        content: { subject: "Bonjour, {{firstName}}" },
      });
      await writeApprovedTranslations(project, "fr-FR", {
        [ENGLISH.preheaderText]: "Billet inclus",
      });
      expect((await run(push)).output).toMatchObject(
        pushedOutput(0, { warnings: [expect.stringContaining("Overwrite all locales")] }),
      );
      expect((await readTemplate(key))!.content["fr-FR"]).toMatchObject({
        subject: "Bonjour, {{firstName}}",
        preheaderText: FRENCH.preheaderText,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.iterable > connect.email.iterable.trouble
  it(
    "waits while Iterable is busy, finishes a push that failed half way, and says what went wrong",
    async () => {
      const page = getE2ePage();
      const { owner, project, key, run } = await provisionIterable(
        page,
        { templates: [ferryTemplate({ editorType: undefined })] },
        // Nobody added Italian in Iterable.
        { targetLocales: ["fr-FR", "de-DE", "it-IT"] },
      );
      await setIterableMode(key, "busy", { times: 2 });
      expect((await run()).output).toMatchObject(importedOutput(1));
      for (const locale of ["fr-FR", "de-DE", "it-IT"]) {
        await writeApprovedTranslations(project, locale, FRENCH_TEXTS);
      }

      // The first save makes the copy, and the second gives it French. German fails, and a call is tried
      // three times.
      await setIterableMode(key, "failing", { after: 2, times: 3 });
      const failed = await run(push);
      expect(failed.output, JSON.stringify(failed)).toMatchObject({
        pushIterableTemplates: {
          pushedLocales: 1,
          failedLocales: 2,
          warnings: [
            expect.stringContaining("[de-DE]"),
            expect.stringMatching(/\[it-IT\].*Project Settings/),
          ],
        },
      });
      const readCopy = async () => {
        const { templates } = await readIterableProject(key);
        expect(templates).toHaveLength(2);
        return templates[1]!;
      };
      const half = await readCopy();
      expect(half.content).toEqual({ en: ENGLISH, "fr-FR": FRENCH });

      // The second push gives the same copy its German.
      expect((await run(push)).output).toMatchObject({
        pushIterableTemplates: { pushedLocales: 1, failedLocales: 1 },
      });
      const whole = await readCopy();
      expect(whole).toEqual({ ...half, content: { ...half.content, "de-DE": FRENCH } });

      // Somebody deletes the copy in Iterable. The next push makes it again.
      await deleteIterableTemplate(key, whole.id);
      expect((await run(push)).output).toMatchObject({
        pushIterableTemplates: { pushedLocales: 2, failedLocales: 1 },
      });
      expect((await readCopy()).content).toEqual(whole.content);

      await setIterableMode(key, "expired");
      const expired = await run(push);
      expect(expired).toMatchObject({ status: "failed" });
      expect(JSON.stringify(expired)).toContain("Reconnect Iterable in Integrations");
      expect((await requestIterableLibrary({ identity: owner })).status).not.toBe(200);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.email.iterable > connect.email.iterable.disconnect
  it(
    "keeps translators out, and keeps the translations after it is disconnected",
    async () => {
      const page = getE2ePage();
      const { owner, project, key, automationId, run } = await provisionIterable(page, {
        templates: [withFrench()],
      });
      await run();
      const before = await readTranslationsBySource(project.projectId);
      expect(Object.keys(before)).toHaveLength(6);
      const iterable = await readIterableProject(key);

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Moreau",
      });
      const refused = await Promise.all([
        requestAs(translator, "PUT", `/pipes/${ITERABLE_PIPES_SLUG}/settings`, {
          region: "us",
          secret: key,
        }),
        requestIterableLibrary(translator),
        requestAs(translator, "POST", `/automations/${automationId}/runs`, {}),
      ]);
      expect(refused.map(({ status }) => status)).toEqual([403, 403, 403]);
      await switchTo(page, translator);
      await openEmail(page, project, FERRY_PATH);
      expect(await formButton(page, uiText(pushMessages.pushButton)).count()).toBe(0);

      await switchTo(page, { ...translator, identity: owner });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const { row, connect, manage } = integrationRow(page, ITERABLE_PIPES_SLUG);
      await manage.click();
      await row
        .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await connect.waitFor({ timeout: UI_TIMEOUT_MS });
      expect((await requestIterableLibrary({ identity: owner })).status).not.toBe(200);
      expect(await run()).toMatchObject({ status: "failed" });
      expect(await run(push)).toMatchObject({ status: "failed" });
      expect(await readTranslationsBySource(project.projectId)).toEqual(before);
      expect(await readIterableProject(key)).toEqual(iterable);
    },
    TEST_TIMEOUT_MS,
  );
});
