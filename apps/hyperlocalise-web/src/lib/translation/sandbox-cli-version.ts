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

/** Pinned hyperlocalise CLI release installed into every sandbox. */
export const sandboxHyperlocaliseReleaseVersion = "1.21.0";

/**
 * First CLI release whose `hl entries` and `hl run` read and write `.xlsx`, `.docx`, and
 * `.pptx`. `.xls` reaches the CLI converted to `.xlsx`.
 */
export const hyperlocaliseCliOfficeReleaseVersion = "1.13.4";

/**
 * First CLI release whose HTML parser keeps each block-level sentence as one string, with
 * inline tags as placeholders, and reads the head `<title>` and `<meta name="description">`.
 * Earlier releases split a sentence at every inline tag (`html.p`, `html.p.strong`, `html.p.2`).
 */
export const hyperlocaliseCliHtmlSentenceReleaseVersion = "1.16.0";

/**
 * First CLI release whose HTML parser also reads the email subject (`<meta name="email subject">`,
 * `subject`) and the `og:` / `twitter:` title and description from the head.
 */
export const hyperlocaliseCliHtmlHeadMetaReleaseVersion = "1.17.0";

/**
 * First CLI release that can run file jobs on the managed Lara account: it can ask Lara not to
 * keep the text (`no_trace`), sends the language codes Lara lists and runs Lara Think
 * (`reasoning_effort`). Earlier releases refuse the config.
 */
export const hyperlocaliseCliLaraReleaseVersion = "1.21.0";

/**
 * First CLI release that asks DeepL and Google Translate for the variant a locale names, such as
 * `pt-PT` from Google and `zh-TW` from DeepL.
 */
export const hyperlocaliseCliEngineVariantsReleaseVersion = "1.21.0";

/** First CLI release whose `hl run` shows the model similar translations (`--examples`). */
export const hyperlocaliseCliExamplesReleaseVersion = "1.22.0";

function parseReleaseVersion(version: string): number[] {
  return version
    .trim()
    .replace(/^v/, "")
    .split("-")[0]!
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function isReleaseVersionAtLeast(version: string, minimum: string): boolean {
  const actual = parseReleaseVersion(version);
  const required = parseReleaseVersion(minimum);
  for (let index = 0; index < Math.max(actual.length, required.length); index += 1) {
    const difference = (actual[index] ?? 0) - (required[index] ?? 0);
    if (difference !== 0) {
      return difference > 0;
    }
  }
  return true;
}

/**
 * Whether the sandbox CLI parses Office files into segments. Until the pin reaches
 * {@link hyperlocaliseCliOfficeReleaseVersion}, Office files are read in-process and
 * file translation jobs do not accept them.
 */
export function sandboxCliParsesOffice(
  version: string = sandboxHyperlocaliseReleaseVersion,
): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliOfficeReleaseVersion);
}

/**
 * Whether the sandbox CLI writes HTML sentence keys. The web extractor must emit the same keys
 * as the pinned `hl run`, or collect waits on keys the CLI never writes and the job stalls.
 */
export function sandboxCliFoldsHtmlSentences(
  version: string = sandboxHyperlocaliseReleaseVersion,
): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliHtmlSentenceReleaseVersion);
}

/**
 * Whether the sandbox CLI reads the email subject and social `<meta>` tags. Until it does, the
 * web extractor reads only `<meta name="description">`, so file jobs wait on no key `hl run`
 * never writes.
 */
export function sandboxCliReadsHtmlHeadMeta(
  version: string = sandboxHyperlocaliseReleaseVersion,
): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliHtmlHeadMetaReleaseVersion);
}

/** Whether the sandbox CLI can translate with managed Lara. */
export function sandboxCliRunsLara(version: string = sandboxHyperlocaliseReleaseVersion): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliLaraReleaseVersion);
}

/** Whether `hl run` takes `--examples`. Earlier releases refuse the flag. */
export function sandboxCliTakesExamples(
  version: string = sandboxHyperlocaliseReleaseVersion,
): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliExamplesReleaseVersion);
}

/** Whether DeepL and Google Translate files come back in the variant their locale names. */
export function sandboxCliKeepsEngineVariants(
  version: string = sandboxHyperlocaliseReleaseVersion,
): boolean {
  return isReleaseVersionAtLeast(version, hyperlocaliseCliEngineVariantsReleaseVersion);
}
