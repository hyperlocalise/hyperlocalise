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
 * Every ready-made automation that brings content in to translate: a manager opens it from the list,
 * chooses the project and what to import, and one run imports it and has the AI translate it. How each
 * service is synced is in its own flow. The one for web research is in automation-setup.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { connectorSettingsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-connector-settings.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { automationToolsMessages as toolsMessages } from "@/packages/automations/setting-up-automations/automation-tools.messages";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  createAutomation,
  changeToolSettings,
  chooseToolValue,
  formButton,
  readAutomation,
  startFromTemplate,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import { connectBraze, loadBrazeAccount } from "../helpers/braze-fixture";
import {
  connectSpace as connectContentful,
  createSpace as createContentfulSpace,
  publishEntry,
  readEntryIn,
} from "../helpers/contentful-fixture";
import { connectCustomerIo } from "../helpers/customer-io-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { waitForFileJob } from "../helpers/file-job-fixture";
import { connectIntercom, loadIntercomWorkspace } from "../helpers/intercom-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { chooseOption } from "../helpers/job-template-fixture";
import { connectIterable, loadIterableProject } from "../helpers/iterable-fixture";
import { loadLoopsTeam } from "../helpers/loops-fixture";
import { loadMailchimpAccount } from "../helpers/mailchimp-fixture";
import { connectWithToken, readTranslationsBySource } from "../helpers/marketing-email-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { createSanityToken, SANITY_PROJECT, saveSanityToken } from "../helpers/sanity-fixture";
import {
  connectSpace as connectStoryblok,
  createSpace as createStoryblokSpace,
} from "../helpers/storyblok-fixture";
import { uiText } from "../helpers/ui-text";
import { connectSite, createSite } from "../helpers/webflow-fixture";
import {
  connectHelpCenter,
  createHelpCenter,
  REFUNDS,
  zendeskText,
} from "../helpers/zendesk-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI = { timeout: 30_000 };

const TITLE = "Harbour opens";
const FRENCH_TITLE = `[fr-FR] ${TITLE}`;
const EMAIL_HTML = "<html><body><p>Book now.</p></body></html>";

type Setup = { page: Page; owner: EmulatorIdentity; project: NativeProjectFixture };
type ImportTemplate = {
  /** What the list calls it. */
  card: string;
  /** What the new automation is called. */
  name: string;
  skill: string;
  /** Where the run says what it imported. */
  output: string;
  /** With what the item is in, such as its category. */
  imported?: number;
  connect: (setup: Setup) => Promise<unknown>;
  /** The tool in whose settings `choose` picks what to import. */
  tool?: MessageDescriptor;
  /** Without it, the form has nothing that must be picked. */
  choose?: (page: Page) => Promise<unknown>;
};

const checkbox = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });

async function chooseInList(page: Page, label: string, item: string) {
  await page.getByLabel(label).click(UI);
  await page.getByRole("option", { name: item, exact: true }).click(UI);
  await page.keyboard.press("Escape");
}

const TEMPLATES: ImportTemplate[] = [
  {
    card: "Translate Intercom Help Center articles",
    name: "Translate Intercom articles",
    skill: "translate-intercom-articles",
    output: "importIntercomArticles",
    connect: async ({ owner }) =>
      loadIntercomWorkspace(await connectIntercom(owner), [
        {
          id: "100",
          parent_ids: [11],
          contents: { en: { title: TITLE, body_markdown: "Open daily", updated_at: 1 } },
        },
      ]),
    tool: formMessages.syncIntercomTitle,
    choose: async (page) => {
      await page.locator("#intercom-collections").click(UI);
      await page.getByRole("option").filter({ hasText: "Visits" }).click(UI);
      await page.keyboard.press("Escape");
    },
  },
  {
    card: "Translate Webflow CMS items",
    name: "Translate Webflow items",
    skill: "translate-webflow-items",
    output: "importWebflowItems",
    connect: async ({ owner }) =>
      connectSite(
        owner,
        await createSite([
          { id: "post", fieldData: { "en-US": { slug: "harbour-opens", name: TITLE } } },
        ]),
      ),
    // The form ticks every collection of the site.
    tool: formMessages.syncWebflowTitle,
    choose: async (page) => {
      await checkbox(page, "Authors").click(UI);
      expect(await checkbox(page, "Authors").isChecked()).toBe(false);
    },
  },
  {
    card: "Translate Storyblok stories",
    name: "Translate Storyblok stories",
    skill: "translate-storyblok-stories",
    output: "importStoryblokStories",
    connect: async ({ owner }) =>
      connectStoryblok(
        owner,
        await createStoryblokSpace([
          {
            id: "501",
            fullSlug: "news/harbour",
            texts: { default: { "0c1f:page:title": TITLE } },
          },
        ]),
      ),
    tool: formMessages.syncStoryblokTitle,
    choose: (page) => page.getByRole("checkbox", { name: "news" }).click(UI),
  },
  {
    card: "Translate Zendesk articles",
    name: "Translate Zendesk articles",
    skill: "translate-zendesk-articles",
    output: "importZendeskArticles",
    // The article, its two sections and their category.
    imported: 4,
    connect: async ({ page, project }) =>
      connectHelpCenter(
        page,
        project.organizationSlug,
        await createHelpCenter([
          {
            id: "101",
            parentId: REFUNDS,
            sourceLocale: "en-us",
            texts: { "en-us": zendeskText(TITLE, "<p>Open daily.</p>") },
          },
        ]),
      ),
    tool: formMessages.syncZendeskTitle,
    choose: (page) => page.getByRole("checkbox", { name: "Orders" }).click(UI),
  },
  {
    card: "Translate Sanity documents",
    name: "Translate Sanity documents",
    skill: "translate-sanity-documents",
    output: "importSanityDocuments",
    connect: async ({ owner }) =>
      saveSanityToken(
        { identity: owner },
        await createSanityToken([
          {
            _id: "harbour-en",
            _type: "page",
            language: "en",
            title: TITLE,
            slug: { _type: "slug", current: "harbour" },
          },
        ]),
      ),
    tool: formMessages.syncSanityTitle,
    choose: async (page) => {
      await page.locator("#sanity-dataset").click(UI);
      await page.getByRole("option", { name: SANITY_PROJECT.dataset }).click(UI);
      await page
        .getByRole("combobox", { name: uiText(connectorSettingsMessages.searchDocumentTypes) })
        .click(UI);
      await page.getByRole("option").filter({ hasText: "Page" }).click(UI);
      await page.keyboard.press("Escape");
    },
  },
  {
    card: "Translate Braze Campaigns & Canvas",
    name: "Translate Braze campaigns and Canvas",
    skill: "translate-braze-campaigns",
    output: "importBrazeCampaigns",
    connect: async ({ owner, project }) => {
      const message = { name: "Variant 1", source: { title: TITLE }, locales: { "fr-FR": {} } };
      await loadBrazeAccount(await connectBraze(owner, project), {
        campaigns: [
          { id: "launch", name: "Launch", draft: true, messages: { v1: message } },
          { id: "sale", name: "Sale", draft: true, messages: { v1: message } },
        ],
        canvases: [],
      });
    },
    tool: formMessages.syncBrazeCampaignsTitle,
    choose: (page) =>
      chooseInList(page, uiText(connectorSettingsMessages.brazeCampaigns), "Launch"),
  },
  {
    card: "Translate Iterable Templates & Snippets",
    name: "Translate Iterable templates and snippets",
    skill: "translate-iterable-templates",
    output: "importIterableTemplates",
    connect: async ({ owner, project }) => {
      const template = (id: number, name: string) => ({
        id,
        medium: "Email" as const,
        name,
        editorType: "WYSIWYG",
        settings: { fromName: "Harbour Ferries", fromEmail: "hello@harbour-ferries.test" },
        content: { en: { subject: TITLE, preheaderText: "", html: EMAIL_HTML, plainText: "" } },
      });
      await loadIterableProject(await connectIterable(owner, project.organizationId), {
        locales: ["en", "fr-FR"],
        templates: [template(7001, "Ferry welcome"), template(7002, "Old news")],
      });
    },
    tool: formMessages.syncIterableTitle,
    choose: (page) =>
      chooseInList(page, uiText(connectorSettingsMessages.iterableTemplates), "Ferry welcome"),
  },
  {
    card: "Translate Customer.io Campaigns, Broadcasts, Newsletters & Transactional",
    name: "Translate Customer.io campaigns, broadcasts, newsletters, and transactional",
    skill: "translate-customer-io-campaigns",
    output: "importCustomerIoCampaigns",
    connect: ({ owner, project }) =>
      connectCustomerIo(project, owner, {
        campaigns: [
          {
            id: "1",
            name: "Ferry welcome",
            messages: [
              {
                id: "11",
                name: "Email 1",
                type: "email",
                subject: TITLE,
                preheader_text: "",
                body: EMAIL_HTML,
                languages: { "fr-FR": { subject: TITLE, preheader_text: "", body: EMAIL_HTML } },
              },
            ],
          },
        ],
      }),
  },
  {
    card: "Translate Loops Emails",
    name: "Translate Loops emails",
    skill: "translate-loops-emails",
    output: "importLoopsEmails",
    connect: async ({ owner }) =>
      loadLoopsTeam(await connectWithToken(owner, LOOPS_PIPES_SLUG), {
        campaigns: [
          {
            id: "100",
            name: "Ferry welcome",
            subject: TITLE,
            previewText: "Your ticket is inside",
            fromName: "Harbour Ferries",
            fromEmail: "crew",
            lmx: "<Paragraph>Book now.</Paragraph>",
          },
        ],
      }),
  },
  {
    card: "Translate Mailchimp content",
    name: "Translate Mailchimp content",
    skill: "translate-mailchimp-content",
    output: "importMailchimpContent",
    connect: async ({ owner }) => {
      const campaign = (id: string, title: string) => ({
        id,
        title,
        subject: TITLE,
        preview: "Your ticket is inside",
        fromName: "Harbour Ferries",
        html: EMAIL_HTML,
      });
      await loadMailchimpAccount(await connectWithToken(owner, MAILCHIMP_PIPES_SLUG), {
        campaigns: [campaign("ferry1", "Ferry welcome"), campaign("old", "Old news")],
        templates: [],
      });
    },
    tool: formMessages.syncMailchimpTitle,
    choose: (page) => checkbox(page, "Ferry welcome").click(UI),
  },
];

async function provision(locales?: { sourceLocale: string }): Promise<Setup> {
  const page = getE2ePage();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Ready-made E2E", locales);
  return { page, owner, project };
}

/** The saved French for the title of what was imported. */
async function expectTitleTranslated(project: NativeProjectFixture) {
  await vi.waitFor(async () => {
    expect((await readTranslationsBySource(project.projectId))[TITLE]?.text).toBe(FRENCH_TITLE);
  }, BACKGROUND_WORK);
}

describe("ready-made automations that translate content", () => {
  useE2eBrowser();

  // @journey flow.automation.template > flow.automation.templates
  it.each(TEMPLATES)(
    "$card: imports the chosen content every day and has it translated",
    async ({ card, name, skill, output, imported = 1, connect, tool, choose }) => {
      const setup = await provision({ sourceLocale: "en" });
      const { page, project } = setup;
      await connect(setup);
      await startFromTemplate(page, project, { card, name });
      if (choose && tool) {
        await changeToolSettings(page, uiText(tool), () => choose(page));
      }
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        name,
        status: "active",
        projectId: project.projectId,
        skillIds: [skill],
        triggerConfig: { mode: "scheduled", schedule: { cadence: "daily" } },
        toolConfig: {
          createNativeTmsJob: { enabled: true, useProjectTargetLocales: true },
          assignTranslateWithAgent: { enabled: true },
        },
      });

      await formButton(page, uiText(detailMessages.runNow)).click();
      const run = await waitForAutomationRuns(id, 1);
      expect(run, JSON.stringify(run)).toMatchObject({
        status: "succeeded",
        error: null,
        output: { [output]: { imported, failed: 0, jobsCreated: imported } },
      });
      await expectTitleTranslated(project);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.template > flow.automation.templates
  it(
    "Translate on source upload: translates a file that someone uploads",
    async () => {
      const { page, project } = await provision();
      const name = "Translate on source upload";
      await startFromTemplate(page, project, { card: name, name });
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        name,
        skillIds: ["translate-uploaded-source"],
        triggerConfig: { mode: "source_upload" },
      });

      const file = `harbour-${randomUUID().slice(0, 8)}.json`;
      await uploadFileInBrowser(page, project, {
        name: file,
        mimeType: "application/json",
        content: JSON.stringify({ title: TITLE }),
      });
      const run = await waitForAutomationRuns(id, 1);
      expect(run, JSON.stringify(run)).toMatchObject({
        status: "succeeded",
        triggerSource: "source_upload",
        input: { sourcePath: file },
      });
      const { jobId } = run.output.createNativeTmsJob as { jobId: string };
      expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded" });
      await expectTitleTranslated(project);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.template > flow.automation.templates
  it(
    "Translate Contentful article: leaves a translated draft when an entry is published",
    async () => {
      const { page, project } = await provision();
      const space = await createContentfulSpace([
        { id: "harbour", fields: { title: { "en-US": TITLE } } },
      ]);
      const connectionId = await connectContentful(page, project.organizationSlug, space);
      const name = "Translate Contentful article";
      await startFromTemplate(page, project, { card: name, name });
      await chooseToolValue(page, uiText(toolsMessages.connection), "Help articles");
      // The form has already picked the languages of the project.
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        name,
        skillIds: ["translate-contentful-entries"],
        triggerConfig: { mode: "contentful" },
        toolConfig: {
          contentful: { connectionId, targetLocales: ["fr-FR"], runQa: true, writeDrafts: true },
        },
      });

      expect(await publishEntry(space, "harbour")).toMatchObject([{ body: { dispatched: 1 } }]);
      const run = await waitForAutomationRuns(id, 1);
      expect(run, JSON.stringify(run)).toMatchObject({
        status: "succeeded",
        triggerSource: "contentful",
      });
      expect(await readEntryIn(space, "harbour", "fr-FR")).toEqual({ title: FRENCH_TITLE });
    },
    TEST_TIMEOUT_MS,
  );
});
