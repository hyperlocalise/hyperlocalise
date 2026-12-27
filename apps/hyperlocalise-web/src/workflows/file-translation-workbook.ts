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
import { z } from "zod";

import type { CliImportSettings } from "@/lib/projects/files/import-settings-cli";
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";

const hlOutputSchema = z.record(z.string(), z.object({ defaultMessage: z.string() }));

/**
 * The released CLI does not read page headers and footers. It translates a JSON copy of the
 * workbook's strings, and the workbook is written from its output afterwards.
 */
export function workbookHlSourceFilename(workbookFilename: string): string {
  return workbookFilename.replace(/(?:\.xlsx)?$/i, ".json");
}

/** A FormatJS file, which keeps each string's comment and length limit as context for the model. */
export function workbookHlSourceContent(entries: HlEntriesPayload): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(entries).map(([key, entry]) => {
        if (typeof entry === "string") return [key, { defaultMessage: entry }];
        const description = [
          entry.context?.trim(),
          entry.maxLength ? `Maximum length: ${entry.maxLength} characters.` : null,
        ]
          .filter(Boolean)
          .join("\n");
        return [key, { defaultMessage: entry.text, ...(description ? { description } : {}) }];
      }),
    ),
  );
}

export function parseWorkbookHlOutputValues(content: Buffer): Record<string, string> {
  const messages = hlOutputSchema.parse(JSON.parse(content.toString("utf8")) as unknown);
  return Object.fromEntries(
    Object.entries(messages).map(([key, { defaultMessage }]) => [key, defaultMessage]),
  );
}

/** Reads a workbook's strings with its page headers and footers. */
export async function readWorkbookWithHeadersFootersStep(input: {
  content: Buffer;
  sourceLocale: string | null;
  targetLocale?: string;
  importSettings: CliImportSettings;
}): Promise<HlEntriesPayload> {
  "use step";
  const { readWorkbookWithHeadersFooters } =
    await import("@/lib/projects/files/excel-headers-footers");
  return readWorkbookWithHeadersFooters(input);
}

/** Writes one language's `hl run` JSON output into a copy of the workbook. */
export async function renderWorkbookTranslationStep(input: {
  sandboxId: string;
  valuesFilename: string;
  template: Buffer;
  /** Strings without a translation. The output holds their source text. */
  untranslatedKeys: string[];
  sourceLocale: string;
  targetLocale: string;
  importSettings: CliImportSettings;
}): Promise<Buffer> {
  "use step";
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  const { applyXlsxTranslations } = await import("@/lib/translation/xlsx/xlsx-writer");
  const values = parseWorkbookHlOutputValues(
    await readTranslatedFile(input.sandboxId, input.valuesFilename),
  );
  for (const key of input.untranslatedKeys) delete values[key];
  const workbook = await applyXlsxTranslations({
    template: input.template,
    values,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    importOptions: input.importSettings.excel,
  });
  if (!workbook.ok) {
    throw new Error(`failed to write the translated workbook: ${workbook.error.code}`);
  }
  return workbook.value;
}
