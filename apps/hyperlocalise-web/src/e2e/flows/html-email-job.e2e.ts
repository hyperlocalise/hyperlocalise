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
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileImportSettingsDialogMessages as importMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-import-settings-dialog.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { htmlDocument } from "../helpers/document-fixture";
import {
  openFileSetting,
  readFileSettings,
  readFileStrings,
  readVisibleSourceTexts,
  saveFileSetting,
} from "../helpers/file-settings";
import { EMAIL_PREHEADER, EMAIL_SUBJECT, HTML_EMAIL } from "../helpers/html-email-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  downloadTranslations,
  openFilesPage,
  translateFileAndWait,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** An upload, a job that may start another, and a download. */
const TEST_TIMEOUT_MS = 420_000;
const FRENCH = "fr-FR";
/** What the AI mock puts before each translation. */
const TRANSLATED = `[${FRENCH}] `;
const EMAIL_FILE = "weekend-edit.html";

/** The email's strings, in the order of the page. `‹0›` stands for its first inline tag. */
const EMAIL_STRINGS = [
  EMAIL_SUBJECT,
  "The weekend edit",
  "MOCK_AI_KEEP_Norrvale",
  "Pack less, see more",
  "Hello ${first_name}, your next trip starts here \u{1F392}",
  "Read our ‹0›‹1›packing guide‹2›‹3› before you leave.",
  "Every bag is waterproof",
  "Small bag",
  "24.50",
  "Free delivery on orders ≥ 60 EUR",
  "3",
  "${voucher}",
  "<%expiry%>",
  "‹0›Shop the bags‹1›",
  "You get this email because you signed up in our shop.‹0›‹1›Unsubscribe‹2›",
];
/** The strings that stay as they are: a name, numbers and tokens that the shop fills in. */
const UNCHANGED = ["MOCK_AI_KEEP_Norrvale", "24.50", "3", "${voucher}", "<%expiry%>"];

const translated = (source: string) =>
  UNCHANGED.includes(source) ? source : `${TRANSLATED}${source}`;

/** A string with its hidden inline-tag tokens written as `‹0›`, `‹1›` and so on. */
const withNumberedTags = (text: string) => text.replace(/\x1eHLHTPH_[0-9A-F]+_(\d+)\x1f/g, "‹$1›");

const htmlFile = (name: string, content: string) => ({ name, mimeType: "text/html", content });

/** Signs in as a new admin and uploads an HTML file, which must import as these strings. */
async function uploadHtml(name: string, content: string, strings: readonly string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "HTML email E2E");
  await uploadFileInBrowser(page, project, htmlFile(name, content));
  await waitForStrings(project.projectId, name, strings);
  return { page, project };
}

/** Waits until the file's strings are these, in the order of the page. */
async function waitForStrings(projectId: string, sourcePath: string, strings: readonly string[]) {
  await vi.waitFor(async () => {
    expect((await readVisibleSourceTexts(projectId, sourcePath)).map(withNumberedTags)).toEqual(
      strings,
    );
  }, BACKGROUND_WORK);
}

/** The file's strings with their French translations, in the order of the page. */
async function readFrench(projectId: string, sourcePath: string) {
  return Object.values(await readFileStrings(projectId, sourcePath, FRENCH))
    .filter(({ isHidden }) => !isHidden)
    .map(({ sourceText, text, status }) => ({
      source: withNumberedTags(sourceText),
      text: text === null ? null : withNumberedTags(text),
      status,
    }));
}

async function downloadFrench(
  { page, project }: Awaited<ReturnType<typeof uploadHtml>>,
  sourcePath: string,
) {
  await openFilesPage(page, project, sourcePath);
  const { content } = await downloadTranslations(page, sourcePath, FRENCH);
  return content.toString("utf8");
}

/**
 * The page with its translations taken out: the source again, unless something else changed. The
 * translated page names its own language, which is meant to change.
 */
const withoutTranslations = (html: string) =>
  html.replaceAll(TRANSLATED, "").replace(`<html lang="${FRENCH}"`, '<html lang="en-US"');

describe("translating an HTML email with a job", () => {
  useE2eBrowser();

  // @journey files.format.html
  it(
    "translates every text and leaves the markup, links, tokens and layout as they were",
    async () => {
      const email = await uploadHtml(EMAIL_FILE, HTML_EMAIL, EMAIL_STRINGS);
      const { projectId } = email.project;

      const jobs = await translateFileAndWait(email.page, email.project, EMAIL_FILE);

      // A name that comes back unchanged and cells without words do not fail the job. The AI mock
      // would put the language in front of a token: cells with only tokens never reach it.
      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      expect(await readFrench(projectId, EMAIL_FILE)).toEqual(
        EMAIL_STRINGS.map((source) => ({
          source,
          text: translated(source),
          status: "needs_review",
        })),
      );

      const output = await downloadFrench(email, EMAIL_FILE);
      expect(withoutTranslations(output)).toBe(HTML_EMAIL);
      expect(output).toContain(`<html lang="${FRENCH}"`);
      for (const html of [
        `<meta name="email subject" content="${TRANSLATED}${EMAIL_SUBJECT}">`,
        `<title>${TRANSLATED}The weekend edit</title>`,
        'alt="MOCK_AI_KEEP_Norrvale"',
        `>${TRANSLATED}Hello \${first_name}, your next trip starts here \u{1F392}</p>`,
        `<p>${TRANSLATED}Read our <a href="https://shop.example.com/guide?utm_source=mail&amp;id=\${guide_id}"`,
        "<b>packing guide</b></a> before you leave.</p>",
        // On a line of its own in the cell, as in the source.
        `<td style="padding:16px 32px">\n        ${TRANSLATED}Every bag is waterproof\n      </td>`,
        `<td>${TRANSLATED}Free delivery on orders ≥ 60 EUR</td>`,
        '<td align="right">24.50</td>',
        '<td align="center">—</td>',
        "<td>${voucher}</td>",
        '<td colspan="2"><%expiry%></td>',
        '<a href="<%link%>" target="_blank"',
      ]) {
        expect(output).toContain(html);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.filters.html
  it(
    "translates the meta tags named in the import filters, and the subject once",
    async () => {
      const email = await uploadHtml(EMAIL_FILE, HTML_EMAIL, EMAIL_STRINGS);
      const { projectId } = email.project;

      const dialog = await openFileSetting(email.page, email.project, EMAIL_FILE, "importFilters");
      await dialog
        .getByRole("textbox", { name: uiText(importMessages.htmlMetaNamesLabel), exact: true })
        .fill("email subject\npreheader");
      await saveFileSetting(dialog, "importFilters");
      expect((await readFileSettings(projectId, EMAIL_FILE)).importSettings.html).toMatchObject({
        metaNames: ["email subject", "preheader"],
      });
      // The subject was a string without the filter; naming it does not add it again.
      const strings = [EMAIL_SUBJECT, EMAIL_PREHEADER, ...EMAIL_STRINGS.slice(1)];
      await waitForStrings(projectId, EMAIL_FILE, strings);

      const jobs = await translateFileAndWait(email.page, email.project, EMAIL_FILE);

      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      expect((await readFrench(projectId, EMAIL_FILE)).map(({ text }) => text)).toEqual(
        strings.map(translated),
      );
      const output = await downloadFrench(email, EMAIL_FILE);
      expect(output).toContain(
        `<meta name="email subject" content="${TRANSLATED}${EMAIL_SUBJECT}">`,
      );
      expect(output).toContain(`<meta name="preheader" content="${TRANSLATED}${EMAIL_PREHEADER}">`);
      expect(withoutTranslations(output)).toBe(HTML_EMAIL);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.file.rules
  it(
    "asks the model again when it drops an inline tag",
    async () => {
      // The AI mock drops the tags of this sentence until `hl` says that they are missing.
      const paragraphs = ["Good to go", "Your bag ships <b>today</b> MOCK_AI_DROP_TAGS_ONCE"];
      const email = await uploadHtml(EMAIL_FILE, htmlDocument(paragraphs), [
        "Good to go",
        "Your bag ships ‹0›today‹1› MOCK_AI_DROP_TAGS_ONCE",
      ]);

      const jobs = await translateFileAndWait(email.page, email.project, EMAIL_FILE);

      expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
      expect(
        (await readFrench(email.project.projectId, EMAIL_FILE)).map(({ text }) => text),
      ).toEqual([
        `${TRANSLATED}Good to go`,
        `${TRANSLATED}Your bag ships ‹0›today‹1› MOCK_AI_DROP_TAGS_ONCE`,
      ]);
      expect(await downloadFrench(email, EMAIL_FILE)).toBe(
        htmlDocument(
          paragraphs.map((paragraph) => `${TRANSLATED}${paragraph}`),
          FRENCH,
        ),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey translate.file.rules
  it(
    "leaves a sentence in the source language when the model keeps dropping its tag",
    async () => {
      const dropped = "Your trip starts <b>soon</b> MOCK_AI_DROP_TAGS";
      const email = await uploadHtml(EMAIL_FILE, htmlDocument(["Good to go", dropped]), [
        "Good to go",
        "Your trip starts ‹0›soon‹1› MOCK_AI_DROP_TAGS",
      ]);

      // How the job ends is not checked here: this is about what it leaves behind.
      await translateFileAndWait(email.page, email.project, EMAIL_FILE);

      expect(await readFrench(email.project.projectId, EMAIL_FILE)).toEqual([
        { source: "Good to go", text: `${TRANSLATED}Good to go`, status: "needs_review" },
        {
          source: "Your trip starts ‹0›soon‹1› MOCK_AI_DROP_TAGS",
          text: null,
          status: null,
        },
      ]);
      expect(await downloadFrench(email, EMAIL_FILE)).toBe(
        htmlDocument([`${TRANSLATED}Good to go`, dropped], FRENCH),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
