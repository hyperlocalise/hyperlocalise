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
 * HL-2043: forms and blog posts from HubSpot. An automation imports them as files, and people push the
 * approved translations back from the editor as forms and unpublished posts in other languages.
 * HubSpot is docker/hubspot-mock-e2e, at its real address. Emails are in hubspot-emails.e2e.ts.
 */
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { hubspotPushUiMessages as pushMessages } from "@/lib/hubspot/hubspot-push-ui.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { formButton, waitForAutomationRuns } from "../helpers/automation-fixture";
import {
  approveAllTranslations,
  editorRow,
  readTranslations,
  SAVED,
  saveDraft,
} from "../helpers/content-editor-fixture";
import {
  deleteHubspotForm,
  editHubspotForm,
  editHubspotPost,
  type HubspotForm,
  hubspotFormTexts,
  type HubspotPost,
  hubspotPostTexts,
  hubspotSections,
  loadHubspotContent,
  readHubspotForms,
  readHubspotPosts,
} from "../helpers/hubspot-content-fixture";
import {
  type HubspotSettings,
  seedHubspotAutomation,
  setHubspotMode,
} from "../helpers/hubspot-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  connectWithToken,
  openEmail,
  readTranslationsBySource,
  runServiceAutomation,
  writeApprovedTranslations,
} from "../helpers/marketing-email-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const FORM = "form-booking";
const FORM_NAME = "Crossing request";
const FORM_FR = "Crossing request [fr-FR]";
const pushForm = { sourcePaths: ["hubspot/forms/form-booking/crossing-request.json"] };

const nameField = {
  name: "firstname",
  fieldType: "single_line_text",
  label: "First name",
  placeholder: "As on your passport",
};
const vehicleField = {
  name: "vehicle",
  fieldType: "dropdown",
  label: "Vehicle",
  options: [
    { value: "none", label: "On foot" },
    // HubSpot allows any text as the value of an option.
    { value: "up to 3.5 t", label: "Camper van" },
  ],
};
const bookingForm = (change: Partial<HubspotForm> = {}): HubspotForm => ({
  id: FORM,
  name: FORM_NAME,
  displayOptions: { submitButtonText: "Request a crossing" },
  configuration: {
    language: "en",
    embedType: "V3",
    postSubmitAction: { type: "thank_you", value: "We will write to you soon." },
  },
  fieldGroups: [
    {
      groupType: "default_group",
      richTextType: "text",
      richText: "<p>Tell us about your trip</p>",
      fields: [nameField, vehicleField],
    },
  ],
  ...change,
});

/** What the project holds: each source text, with its translation. */
const FORM_FRENCH = {
  "First name": "Prénom",
  "As on your passport": "Comme sur votre passeport",
  Vehicle: "Véhicule",
  "On foot": "À pied",
  "Camper van": "Camping-car",
  "Request a crossing": "Demander une traversée",
  "We will write to you soon.": "Nous vous écrirons bientôt.",
  "<p>Tell us about your trip</p>": "<p>Parlez-nous de votre voyage</p>",
};
const FRENCH_FORM_TEXTS = {
  submit: "Demander une traversée",
  thanks: "Nous vous écrirons bientôt.",
  headings: ["<p>Parlez-nous de votre voyage</p>"],
  labels: { firstname: "Prénom", vehicle: "Véhicule" },
  options: { none: "À pied", "up to 3.5 t": "Camping-car" },
};

const POST = "500";
const POST_PATH = "hubspot/blog-posts/500/post.html";
const pushPost = { sourcePaths: ["hubspot/blog-posts/500"] };
const BLOGS = [
  { id: "1", language: "en" },
  { id: "2", language: "fr", translatedFromId: "1" },
];
const ENGLISH_POST = {
  name: "Winter timetable",
  htmlTitle: "Winter timetable of the ferry",
  metaDescription: "When the ferry sails in winter.",
  postBody: "<p>The first ferry sails at nine.</p>",
};
const blogPost = (change: Partial<HubspotPost> = {}): HubspotPost => ({
  id: POST,
  language: "en",
  slug: "blog/winter-timetable",
  contentGroupId: "1",
  isPublished: true,
  ...ENGLISH_POST,
  layoutSections: hubspotSections({ banner: "<p>Book early.</p>" }),
  ...change,
});
const POST_FRENCH = {
  [ENGLISH_POST.name]: "Horaires d'hiver",
  [ENGLISH_POST.htmlTitle]: "Horaires d'hiver du ferry",
  [ENGLISH_POST.metaDescription]: "Quand le ferry part en hiver.",
  "The first ferry sails at nine.": "Le premier ferry part à neuf heures.",
  "Book early.": "Réservez tôt.",
};
const FRENCH_POST_TEXTS = {
  htmlTitle: "Horaires d'hiver du ferry",
  metaDescription: "Quand le ferry part en hiver.",
  postBody: "<p>Le premier ferry part à neuf heures.</p>",
  banner: "<p>Réservez tôt.</p>",
};
/** The French post as a marketer made it in HubSpot. */
const frenchPost = (change: Partial<HubspotPost> = {}): HubspotPost =>
  blogPost({
    id: "501",
    language: "fr-fr",
    contentGroupId: "2",
    translatedFromId: POST,
    name: "Horaires d'hiver",
    htmlTitle: FRENCH_POST_TEXTS.htmlTitle,
    metaDescription: FRENCH_POST_TEXTS.metaDescription,
    postBody: FRENCH_POST_TEXTS.postBody,
    layoutSections: hubspotSections({ banner: FRENCH_POST_TEXTS.banner }),
    ...change,
  });

const approved = (texts: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(texts).map(([source, text]) => [source, { text, status: "approved" }]),
  );

/** A project with an automation that imports the form and the post with the owner's connection. */
async function provisionHubspot(
  page: Page,
  content: { posts?: HubspotPost[]; forms?: HubspotForm[] },
  { targetLocales, ...settings }: HubspotSettings & { targetLocales?: string[] } = {},
) {
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "HubSpot content E2E", {
    sourceLocale: "en",
    targetLocales,
  });
  const token = await connectWithToken(owner, HUBSPOT_PIPES_SLUG);
  await loadHubspotContent(token, { ...content, blogs: BLOGS });
  const automationId = await seedHubspotAutomation(project, owner, {
    formIds: content.forms ? [FORM] : [],
    blogPostIds: content.posts ? [POST] : [],
    ...settings,
  });
  const run = (pushed?: { sourcePaths: string[] }) =>
    runServiceAutomation(page, project, automationId, pushed);
  const imported = await run();
  expect(imported.output, JSON.stringify(imported)).toMatchObject({
    importHubspotContent: { imported: 1, failed: 0 },
  });
  return { project, token, automationId, run };
}

const pushedOutput = (pushHubspotContent: object) => ({
  status: "succeeded",
  output: { pushHubspotContent: { failedLocales: 0, ...pushHubspotContent } },
});

describe("HubSpot forms and blog posts", () => {
  useE2eBrowser();

  // @journey connect.hubspot.form > connect.hubspot.form.publish
  it(
    "imports a form, and pushes its approved translation as a form of its own",
    async () => {
      const page = getE2ePage();
      const { project, token, automationId } = await provisionHubspot(page, {
        forms: [bookingForm()],
      });
      const before = await readHubspotForms(token);
      await openEmail(page, project, pushForm.sourcePaths[0]!);
      for (const [source, text] of Object.entries(FORM_FRENCH)) {
        // A row also shows its key, and the key of an option has the name of its field.
        const row = editorRow(page, source).filter({
          has: page.getByText(source, { exact: true }),
        });
        await saveDraft(page, row, text);
      }
      const count = Object.keys(FORM_FRENCH).length;
      await vi.waitFor(async () => {
        expect(Object.keys(await readTranslations(project.projectId))).toHaveLength(count);
      }, SAVED);
      await approveAllTranslations(page, project.projectId, count);
      await formButton(page, uiText(pushMessages.pushButton)).click();
      await page
        .getByRole("dialog", { name: uiText(pushMessages.selectItemsTitle) })
        .getByRole("button", { name: uiText(pushMessages.pushSelectedItems, { count: 1 }) })
        .click({ timeout: UI_TIMEOUT_MS });
      const pushed = await waitForAutomationRuns(automationId, 2);
      expect(pushed, JSON.stringify(pushed)).toMatchObject(
        pushedOutput({ pushedLocales: 1, warnings: [] }),
      );

      const { [FORM_FR]: copy, ...rest } = await readHubspotForms(token);
      expect(rest).toEqual(before);
      expect(copy!.configuration).toMatchObject({ language: "fr", embedType: "V3" });
      expect(hubspotFormTexts(copy!)).toEqual(FRENCH_FORM_TEXTS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.form > connect.hubspot.form.again
  it(
    "keeps the text of a form on its own fields when the form gets another part",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(page, { forms: [bookingForm()] });
      await writeApprovedTranslations(project, "fr-FR", FORM_FRENCH);
      expect(await run(pushForm)).toMatchObject(pushedOutput({ pushedLocales: 1 }));
      expect(await run(pushForm)).toMatchObject(pushedOutput({ pushedLocales: 0 }));
      const first = (await readHubspotForms(token))[FORM_FR]!;

      // A marketer adds a part at the top.
      const news = {
        groupType: "default_group",
        richTextType: "text",
        richText: "<p>New this winter</p>",
        fields: [{ name: "email", fieldType: "email", label: "Email address" }],
      };
      await editHubspotForm(token, FORM, {
        fieldGroups: [news, ...bookingForm().fieldGroups!],
      });
      expect((await run()).output).toMatchObject({
        importHubspotContent: { imported: 1, failed: 0 },
      });
      await writeApprovedTranslations(project, "fr-FR", {
        "Email address": "Adresse e-mail",
        "<p>New this winter</p>": "<p>Nouveau cet hiver</p>",
        "<p>Tell us about your trip</p>": FORM_FRENCH["<p>Tell us about your trip</p>"],
        Vehicle: "Votre véhicule",
      });
      // The form in French has no place for the new part, and the run says so.
      const pushed = await run(pushForm);
      expect(pushed, JSON.stringify(pushed)).toMatchObject(
        pushedOutput({ pushedLocales: 1, warnings: [expect.stringContaining("lacks")] }),
      );
      const labels = { firstname: "Prénom", vehicle: "Votre véhicule" };
      const updated = (await readHubspotForms(token))[FORM_FR]!;
      expect(updated.id).toBe(first.id);
      expect(hubspotFormTexts(updated)).toEqual({ ...FRENCH_FORM_TEXTS, labels });

      // Without the old form, the next push makes a complete one.
      await deleteHubspotForm(token, first.id);
      expect(await run(pushForm)).toMatchObject(pushedOutput({ pushedLocales: 1, warnings: [] }));
      expect(hubspotFormTexts((await readHubspotForms(token))[FORM_FR]!)).toEqual({
        ...FRENCH_FORM_TEXTS,
        headings: ["<p>Nouveau cet hiver</p>", ...FRENCH_FORM_TEXTS.headings],
        labels: { ...labels, email: "Adresse e-mail" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.form > connect.hubspot.form.existing
  it(
    "takes over the translations of a form in French, also when its parts are in another order",
    async () => {
      const page = getE2ePage();
      const [group] = bookingForm().fieldGroups!;
      const french = bookingForm({
        id: "form-french",
        name: FORM_FR,
        displayOptions: { submitButtonText: FRENCH_FORM_TEXTS.submit },
        configuration: { language: "fr", embedType: "V3" },
        fieldGroups: [
          { ...group, richText: "<p>Promotion d'hiver</p>", fields: [] },
          { ...group, fields: [{ ...nameField, label: "Prénom", placeholder: "" }] },
        ],
      });
      const { project } = await provisionHubspot(page, { forms: [bookingForm(), french] });
      // The heading of another part is not the translation of this one.
      expect(await readTranslationsBySource(project.projectId)).toEqual(
        approved({ "First name": "Prénom", "Request a crossing": FRENCH_FORM_TEXTS.submit }),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.post > connect.hubspot.post.publish
  it(
    "pushes a translated blog post as an unpublished one, and names a language that the blog lacks",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(
        page,
        { posts: [blogPost()] },
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      const before = await readHubspotPosts(token);
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 0 }));
      expect(await readHubspotPosts(token)).toEqual(before);

      for (const locale of ["fr-FR", "de-DE"]) {
        await writeApprovedTranslations(project, locale, POST_FRENCH);
      }
      const pushed = await run(pushPost);
      expect(pushed, JSON.stringify(pushed)).toMatchObject(
        pushedOutput({ pushedLocales: 1, warnings: [expect.stringContaining("de-DE")] }),
      );
      const [source, copy, ...rest] = await readHubspotPosts(token);
      expect(rest).toEqual([]);
      expect(source).toEqual(before[0]);
      expect(copy).toMatchObject({
        name: "Horaires d'hiver",
        language: "fr-fr",
        contentGroupId: "2",
        translatedFromId: POST,
        isPublished: false,
      });
      expect(hubspotPostTexts(copy!)).toEqual(FRENCH_POST_TEXTS);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.post > connect.hubspot.post.teammate
  it(
    "updates its own blog post, and leaves it alone after a teammate changed it",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(
        page,
        { posts: [blogPost()] },
        { overwriteWhenRemoteNewer: false },
      );
      await writeApprovedTranslations(project, "fr-FR", POST_FRENCH);
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 1 }));
      await writeApprovedTranslations(project, "fr-FR", { "Book early.": "Réservez vite." });
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 1, warnings: [] }));
      const texts = { ...FRENCH_POST_TEXTS, banner: "<p>Réservez vite.</p>" };
      const copy = (await readHubspotPosts(token))[1]!;
      expect(hubspotPostTexts(copy)).toEqual(texts);

      await editHubspotPost(token, copy.id, { metaDescription: "Tous les départs." });
      await writeApprovedTranslations(project, "fr-FR", { "Book early.": "Pensez à réserver." });
      const pushed = await run(pushPost);
      expect(pushed, JSON.stringify(pushed)).toMatchObject(
        pushedOutput({
          pushedLocales: 0,
          warnings: [expect.stringContaining("[fr-FR]: left as it is")],
        }),
      );
      expect(hubspotPostTexts((await readHubspotPosts(token))[1]!)).toEqual({
        ...texts,
        metaDescription: "Tous les départs.",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.post > connect.hubspot.post.existing
  it(
    "takes over a published French post, and does not bring back its old text after a push",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(
        page,
        { posts: [blogPost(), frenchPost()] },
        { existingTranslationPolicy: "overwrite_all" },
      );
      expect(await readTranslationsBySource(project.projectId)).toEqual(approved(POST_FRENCH));

      // The new text is shorter, and waits in HubSpot to be published.
      const shorter = { "The first ferry sails at nine.": "Départ à 9 h." };
      await writeApprovedTranslations(project, "fr-FR", shorter);
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 1 }));
      const [, published] = await readHubspotPosts(token);
      expect(published!.postBody).toBe(FRENCH_POST_TEXTS.postBody);
      expect(hubspotPostTexts(published!).postBody).toBe("<p>Départ à 9 h.</p>");
      await run();
      const texts = approved({ ...POST_FRENCH, ...shorter });
      expect(await readTranslationsBySource(project.projectId)).toEqual(texts);
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 0 }));

      // A marketer publishes other text there, which is news.
      await editHubspotPost(token, published!.id, { metaDescription: "Les départs." });
      await run();
      expect(await readTranslationsBySource(project.projectId)).toEqual({
        ...texts,
        ...approved({ [ENGLISH_POST.metaDescription]: "Les départs." }),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.hubspot.post > connect.hubspot.post.again
  it(
    "finishes a blog post whose push failed half way, and says when it lacks a new section",
    async () => {
      const page = getE2ePage();
      const { project, token, run } = await provisionHubspot(page, { posts: [blogPost()] });
      await writeApprovedTranslations(project, "fr-FR", POST_FRENCH);
      // The post is made, and then its text fails. A call is tried three times.
      await setHubspotMode(token, "failing", { after: 1, times: 3 });
      expect(await run(pushPost)).toMatchObject({
        output: { pushHubspotContent: { pushedLocales: 0, failedLocales: 1 } },
      });
      expect(await readHubspotPosts(token)).toHaveLength(2);
      expect(await run(pushPost)).toMatchObject(pushedOutput({ pushedLocales: 1, warnings: [] }));
      const posts = await readHubspotPosts(token);
      expect(posts).toHaveLength(2);
      expect(hubspotPostTexts(posts[1]!)).toEqual(FRENCH_POST_TEXTS);

      await editHubspotPost(token, POST, {
        layoutSections: hubspotSections({
          banner: "<p>Book early.</p>",
          footer: "<p>See you on board.</p>",
        }),
      });
      await run();
      await writeApprovedTranslations(project, "fr-FR", {
        "See you on board.": "À bientôt à bord.",
        [ENGLISH_POST.metaDescription]: "Les départs en hiver.",
      });
      const pushed = await run(pushPost);
      expect(pushed, JSON.stringify(pushed)).toMatchObject(
        pushedOutput({ pushedLocales: 1, warnings: [expect.stringContaining("lacks 1 ")] }),
      );
      expect(hubspotPostTexts((await readHubspotPosts(token))[1]!)).toEqual({
        ...FRENCH_POST_TEXTS,
        metaDescription: "Les départs en hiver.",
      });
      expect(await readTranslationsBySource(project.projectId)).toMatchObject(
        approved({ "Book early.": "Réservez tôt." }),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
