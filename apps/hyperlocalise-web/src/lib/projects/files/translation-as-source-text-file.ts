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
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { applyHtmlIngestTranslations } from "./html-ingest-entries";
import { readIngestSourceTexts, type IngestSourceTextsError } from "./ingest-source-texts";
import { writeJsonSourceText } from "./json-source-text-writer";
import type { RepositorySourceFileImportSettings } from "./source-file-import-settings-schema";
import {
  resolveSandboxSrxCliSpec,
  type RepositorySourceFileSegmentationSettings,
} from "./source-file-segmentation-schema";
import { textTranslationAsSourceFormat } from "./translation-as-source-support";

/** Key suffix of one sentence of a string that SRX segmentation split at ingest. */
const SRX_SPAN_KEY_PATTERN = /#srx\.\d+$/;

export type TextTranslationAsSourceFile = { content: Buffer; contentType: string };

/**
 * Writes `translations` (by key, as the project stores them) into `template`, the file's own
 * upload. Refused when a key is a sentence of a string split by segmentation, since the file has
 * only whole strings, and when the file cannot be read as its format.
 */
export function buildTextTranslationAsSource(input: {
  sourcePath: string;
  template: Buffer;
  translations: Readonly<Record<string, string>>;
}): Result<TextTranslationAsSourceFile, { code: "file_cannot_be_written" }> {
  const cannotWrite = { code: "file_cannot_be_written" } as const;
  const format = textTranslationAsSourceFormat(input.sourcePath);
  if (!format || Object.keys(input.translations).some((key) => SRX_SPAN_KEY_PATTERN.test(key))) {
    return err(cannotWrite);
  }

  if (format === "json") {
    const outcome = writeJsonSourceText(input.template, { ...input.translations });
    if (outcome.kind === "unreadable") {
      return err(cannotWrite);
    }
    return ok({
      content: outcome.kind === "file" ? outcome.content : input.template,
      contentType: "application/json",
    });
  }

  try {
    const html = applyHtmlIngestTranslations(input.template.toString("utf8"), {
      ...input.translations,
    });
    return ok({ content: Buffer.from(html, "utf8"), contentType: "text/html" });
  } catch {
    return err(cannotWrite);
  }
}

/**
 * Each string of a JSON or HTML file, by key, as ingest would store it for a project whose file
 * at that path has `importSettings` and `segmentation`. go-svc reads the file with the parser the
 * sandbox's `hl entries` runs, and the app keys it as ingest does.
 */
export async function readTextSourceTexts(input: {
  sourcePath: string;
  content: Buffer;
  importSettings: RepositorySourceFileImportSettings | null | undefined;
  segmentation: RepositorySourceFileSegmentationSettings;
}): Promise<Result<Record<string, string>, IngestSourceTextsError>> {
  const srx = resolveSandboxSrxCliSpec(input.segmentation);
  return readIngestSourceTexts({
    sourcePath: input.sourcePath,
    content: input.content,
    importSettings: input.importSettings,
    request: srx.customSandboxContent
      ? { srxXml: srx.customSandboxContent }
      : srx.srxFlag
        ? { srx: srx.srxFlag }
        : {},
  });
}
