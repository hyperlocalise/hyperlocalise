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

import type { ExcelImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import type { XlsxEntry } from "@/lib/translation/xlsx/xlsx-workbook";

/**
 * An Excel file whose import settings map its columns by position is read the way the editor
 * reads it, and `hl` translates a FormatJS copy keyed like the project's strings: only the
 * source column is sent, with the context and length limit as the translator note. The
 * translated workbook is then written from that copy's output.
 */

const XLSX_EXTENSION = /\.xlsx?$/i;

const formatJsOutputSchema = z.record(
  z.string(),
  z.union([z.string(), z.object({ defaultMessage: z.string() }).loose()]),
);

/** Column mapping of a file whose settings name a source column, or null. */
export function xlsxColumnMappingImportSettings(
  settings: ExcelImportSettings | null | undefined,
): ExcelImportSettings | null {
  return settings?.columns.source != null ? settings : null;
}

export function xlsxHlSourceFilename(xlsxFilename: string): string {
  return XLSX_EXTENSION.test(xlsxFilename)
    ? xlsxFilename.replace(XLSX_EXTENSION, ".json")
    : `${xlsxFilename}.json`;
}

function translatorNote(entry: Pick<XlsxEntry, "comment" | "maxLength">): string {
  const notes: string[] = [];
  if (entry.comment.trim()) {
    notes.push(entry.comment.trim());
  }
  if (entry.maxLength > 0) {
    notes.push(`Maximum length: ${entry.maxLength} characters.`);
  }
  return notes.join("\n");
}

/** Returns a string because the workflow body has no `Buffer` global; steps encode it. */
export function xlsxHlSourceContent(
  entries: ReadonlyArray<Pick<XlsxEntry, "key" | "text" | "comment" | "maxLength">>,
): string {
  const catalog: Record<string, { defaultMessage: string; description?: string }> = {};
  for (const entry of entries) {
    const description = translatorNote(entry);
    catalog[entry.key] = description
      ? { defaultMessage: entry.text, description }
      : { defaultMessage: entry.text };
  }
  return JSON.stringify(catalog);
}

export function parseXlsxHlOutputValues(content: Buffer): Record<string, string> {
  const parsed = formatJsOutputSchema.parse(JSON.parse(content.toString("utf8")) as unknown);
  return Object.fromEntries(
    Object.entries(parsed).map(([key, value]) => [
      key,
      typeof value === "string" ? value : value.defaultMessage,
    ]),
  );
}

export type XlsxColumnMappingSource = {
  importSettings: ExcelImportSettings;
  sourceEntries: Record<string, string>;
  hlSourceContent: string;
};

/**
 * Reads a workbook with the file's saved column mapping, as ingest does. Null when the file
 * has no mapping or the mapping reads no string (ingest then keeps the default reading).
 */
export async function readXlsxColumnMappingSourceStep(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName?: string | null;
  content: Buffer;
}): Promise<XlsxColumnMappingSource | null> {
  "use step";
  const { getRepositorySourceFileImportSettings } =
    await import("@/lib/projects/files/source-file-import-settings");
  const { loadXlsxWorkbook, readXlsxEntries } =
    await import("@/lib/translation/xlsx/xlsx-workbook");
  const { isErr } = await import("@/lib/primitives/result/results");

  const saved = await getRepositorySourceFileImportSettings({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName: input.branchName,
  });
  const importSettings = xlsxColumnMappingImportSettings(saved?.importSettings.excel);
  if (!importSettings) {
    return null;
  }
  const workbook = await loadXlsxWorkbook(input.content);
  if (isErr(workbook)) {
    return null;
  }
  // Same reading as ingest of a file with import settings (`readOfficeSourceTexts`).
  const entries = readXlsxEntries(workbook.value, null, "", importSettings).filter((entry) =>
    entry.text.trim(),
  );
  if (entries.length === 0) {
    return null;
  }
  return {
    importSettings,
    sourceEntries: Object.fromEntries(entries.map((entry) => [entry.key, entry.text])),
    hlSourceContent: xlsxHlSourceContent(entries),
  };
}

/** Writes the `hl run` FormatJS output for one locale into a copy of the source workbook. */
export async function renderXlsxTranslationStep(input: {
  sandboxId: string;
  valuesFilename: string;
  template: Buffer;
  sourceLocale: string;
  targetLocale: string;
  importSettings: ExcelImportSettings;
}): Promise<Buffer> {
  "use step";
  const { readTranslatedFile } = await import("@/lib/translation/sandbox");
  const { applyXlsxTranslations } = await import("@/lib/translation/xlsx/xlsx-writer");
  const { isErr } = await import("@/lib/primitives/result/results");
  const { FileTranslationWorkflowError } = await import("@/workflows/file-translation-partial");

  const values = parseXlsxHlOutputValues(
    await readTranslatedFile(input.sandboxId, input.valuesFilename),
  );
  const written = await applyXlsxTranslations({
    template: input.template,
    values,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    importOptions: input.importSettings,
  });
  if (isErr(written)) {
    throw new FileTranslationWorkflowError(
      "output_assembly_failed",
      "the translated Excel workbook could not be written",
    );
  }
  return written.value;
}
