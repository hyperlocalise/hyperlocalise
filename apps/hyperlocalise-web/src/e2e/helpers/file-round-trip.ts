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
 * Uploads a file of one format on the Files page, checks the strings its import wrote, saves
 * approved translations and checks the files the Files page downloads.
 *
 * The formats in `docs/platform/file-formats.mdx` are covered by:
 *
 * - `file-format-apps.e2e.ts`: files of mobile, web and desktop apps.
 * - `file-format-exchange.e2e.ts`: exchange catalogs, tables and workbooks.
 * - `file-format-documents.e2e.ts`: subtitles, documentation, plain text and PDF.
 * - `file-translation-pipeline.e2e.ts`: `.json`, `.yaml` and `.strings`.
 * - `content-editor-document-views.e2e.ts`: `.html`, `.md`, `.docx` and `.pptx`.
 * - `file-encodings.e2e.ts`: files in UTF-16 or ISO-8859-1, with a byte order mark or with Windows
 *   line endings.
 *
 * Images and video have no round trip here. They have no strings: a model makes the translated file,
 * and the stack's AI mock refuses images and video.
 *
 * Other extensions of a format, such as `.xlif` or `.htm`, are read and written by the same code, so
 * one of them is enough.
 */
import { expect, vi } from "vite-plus/test";

import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import { seedTranslations } from "./content-editor-fixture";
import { readFileStrings } from "./file-settings";
import { provisionNativeProjectFixture } from "./issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  pickUploadFileInBrowser,
  uploadPickedFile,
} from "./project-files";
import { BACKGROUND_WORK } from "./public-api";

export const FRENCH = "fr-FR";
export const POLISH = "pl-PL";

export const ROUND_TRIP_TIMEOUT_MS = 240_000;

export type RoundTripDownload = {
  /** Approved translations by string key. A string left out must keep its source text. */
  translations: Record<string, string>;
  filename: string;
  check: (content: Buffer) => void | Promise<void>;
};

export type RoundTripCase = {
  name: string;
  filename: string;
  content: string | Buffer;
  /** The source text of every string the import must write, by key. */
  strings: Record<string, string>;
  /** What to translate and download, by language. */
  downloads: Record<string, RoundTripDownload>;
};

export async function checkRoundTrip({ filename, content, strings, downloads }: RoundTripCase) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Round trip E2E", {
    targetLocales: Object.keys(downloads),
  });
  await pickUploadFileInBrowser(page, project, {
    name: filename,
    mimeType: "application/octet-stream",
    content,
  });
  await uploadPickedFile(page, filename);

  await vi.waitFor(async () => {
    const saved = await readFileStrings(project.projectId, filename);
    expect(
      Object.fromEntries(Object.entries(saved).map(([key, { sourceText }]) => [key, sourceText])),
    ).toEqual(strings);
  }, BACKGROUND_WORK);

  for (const [locale, { translations }] of Object.entries(downloads)) {
    await seedTranslations(
      project,
      locale,
      Object.fromEntries(
        Object.entries(translations).map(([key, text]) => [key, { text, status: "approved" }]),
      ),
    );
  }

  for (const [locale, expected] of Object.entries(downloads)) {
    const download = await downloadApprovedTranslations(page, filename, locale);
    expect(download.filename).toBe(expected.filename);
    await expected.check(download.content);
  }
}

/**
 * The source file with each of these texts replaced once. A download that equals it kept its
 * comments, order, layout and untranslated strings.
 */
export function rewrite(source: string, replacements: ReadonlyArray<readonly [string, string]>) {
  return replacements.reduce((text, [from, to]) => {
    const parts = text.split(from);
    if (parts.length !== 2) {
      throw new Error(`The file holds "${from}" ${parts.length - 1} times, not once`);
    }
    return parts.join(to);
  }, source);
}

/** A CSV or TSV file, with quotes only around the cells that need them. */
export function delimitedText(rows: readonly (readonly string[])[], separator: string) {
  return rows
    .map((row) =>
      row
        .map((cell) => (/[",\t\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell))
        .join(separator),
    )
    .join("\n")
    .concat("\n");
}

/** Fails unless the browser's XML parser accepts the text. */
async function expectWellFormedXml(text: string) {
  const error = await getE2ePage().evaluate(
    (xml) =>
      new DOMParser().parseFromString(xml, "application/xml").querySelector("parsererror")
        ?.textContent ?? null,
    text,
  );
  expect(error).toBeNull();
}

/** Checks that the download is exactly this text. */
export const textCheck = (expected: string) => (content: Buffer) =>
  expect(content.toString("utf8")).toBe(expected);

/** Checks that the download is exactly this text, and that an XML parser accepts it. */
export const xmlCheck = (expected: string) => async (content: Buffer) => {
  textCheck(expected)(content);
  await expectWellFormedXml(expected);
};
