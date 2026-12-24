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
import { getInstallationOctokit } from "@/lib/agents/github/app";
import { createLogger } from "@/lib/log";

import { parseGithubRepositoryFullName } from "./github-pull-request-merge-base";
import { parseI18nConfigText } from "./github-repository-automation-i18n-config";
import {
  extractI18nBucketFilePatternsFromConfigJson,
  pathMatchesPattern,
} from "./github-repository-automation-localisation-paths";

const logger = createLogger("github-pull-request-translation-files");

const I18N_CONFIG_PATH = "i18n.yml";
/** Formats that hold nothing but translations or subtitles. */
const TRANSLATION_FILE =
  /\.(po|pot|xlf|xliff|strings|stringsdict|xcstrings|arb|resx|ftl|properties|srt|vtt)$/i;
const TRANSLATION_CONFIG = /^(i18n\.(ya?ml|jsonc?)|crowdin\.ya?ml|\.?phrase\.ya?ml)$/i;
/** A folder or a part of a file's name that says it holds translations, such as `locales`. */
const TRANSLATION_WORD =
  /^(i18n|l10n|intl|locales?|lang|langs|languages?|translations?|messages|strings|locali[sz]ation)$/i;
/** `fr`, `pt-BR`, `zh_Hans`, and Android's `values-pt-rBR`. */
const LOCALE_NAME = /^(?:values-)?([a-z]{2})(?:[-_](?:r?[A-Z]{2}|[A-Z][a-z]{3}))?$/;
const LANGUAGE_NAMES = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** Whether a name is a language's, and not another word of two letters, such as `ui`. */
function isLocaleName(name: string): boolean {
  const language = LOCALE_NAME.exec(name)?.[1];
  return language !== undefined && LANGUAGE_NAMES.of(language) !== undefined;
}

/** Whether a file's path says that it holds texts to translate, or how they are translated. */
export function looksLikeTranslationFile(path: string): boolean {
  const segments = path.replaceAll("\\", "/").split("/");
  const name = segments.pop() ?? "";
  if (TRANSLATION_FILE.test(name) || TRANSLATION_CONFIG.test(name)) {
    return true;
  }
  // Without the extension: `ts` is also a language.
  const stem = name.includes(".") ? name.split(".").slice(0, -1) : [name];
  return [...segments, ...stem].some((part) => TRANSLATION_WORD.test(part) || isLocaleName(part));
}

/**
 * Whether a pull request changes a translation file: one that `i18n.yml` lists, or whose path looks
 * like one. True when GitHub cannot say, so that a review is not lost.
 */
export async function pullRequestTouchesTranslationFiles(input: {
  githubInstallationId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
  headSha: string;
}): Promise<boolean> {
  const repository = parseGithubRepositoryFullName(input.repositoryFullName);
  if (!repository) {
    return true;
  }
  try {
    const octokit = await getInstallationOctokit(input.githubInstallationId);
    const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
      ...repository,
      pull_number: input.pullRequestNumber,
      per_page: 100,
    });
    const paths = files.flatMap((file) =>
      file.previous_filename ? [file.filename, file.previous_filename] : [file.filename],
    );
    if (paths.some(looksLikeTranslationFile)) {
      return true;
    }
    const patterns = await readConfiguredPatterns(octokit, repository, input.headSha);
    return paths.some((path) => patterns.some((pattern) => pathMatchesPattern(path, pattern)));
  } catch (error) {
    logger.warn(
      {
        githubInstallationId: input.githubInstallationId,
        pullRequestNumber: input.pullRequestNumber,
        error: error instanceof Error ? error.message : String(error),
      },
      "failed to read which files a pull request changes",
    );
    return true;
  }
}

/** The files that the repository's `i18n.yml` lists. */
async function readConfiguredPatterns(
  octokit: Awaited<ReturnType<typeof getInstallationOctokit>>,
  repository: { owner: string; repo: string },
  ref: string,
): Promise<string[]> {
  let file;
  try {
    ({ data: file } = await octokit.rest.repos.getContent({
      ...repository,
      path: I18N_CONFIG_PATH,
      ref,
    }));
  } catch (error) {
    if (error instanceof Error && "status" in error && error.status === 404) {
      return [];
    }
    throw error;
  }
  if (Array.isArray(file) || file.type !== "file") {
    return [];
  }
  const config = parseI18nConfigText(
    Buffer.from(file.content, "base64").toString("utf8"),
    I18N_CONFIG_PATH,
  );
  if (!config) {
    return [];
  }
  const { sourcePatterns, targetPatterns } = extractI18nBucketFilePatternsFromConfigJson(config);
  return [...sourcePatterns, ...targetPatterns];
}
