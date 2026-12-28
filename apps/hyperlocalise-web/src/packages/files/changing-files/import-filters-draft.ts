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

import type { z } from "zod";

import {
  htmlImportSettingsSchema,
  jsonImportSettingsSchema,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

/** Lists of names, one per line. */
export const HTML_LISTS = ["excludedElements", "excludedAttributes", "metaNames"] as const;
export const JSON_LISTS = [
  "keyPaths",
  "excludeKeyPaths",
  "contextFields",
  "characterLimitFields",
] as const;
export const EXCEL_COLUMNS = ["identifier", "source", "context", "maxLength"] as const;

export type NameList = (typeof HTML_LISTS)[number] | (typeof JSON_LISTS)[number];
export type ExcelColumn = (typeof EXCEL_COLUMNS)[number];

/** The import filters as people type them, so that no line or letter is lost before it is valid. */
export type ImportSettingsDraft = {
  lists: Record<NameList, string>;
  /** Letters, as a spreadsheet shows them. Empty finds the column by itself. */
  columns: Record<ExcelColumn, string>;
  targets: { locale: string; column: string }[];
  firstLineContainsHeader: boolean | null | undefined;
  /** The text at the top and bottom of each printed page of an Excel file. */
  headersFooters: boolean;
  /** Names of the sheets to leave out, also of sheets the file does not have now. */
  skippedSheets: readonly string[];
  /** Whether somebody changed them since they were loaded. */
  sheetsEdited: boolean;
  /** The descriptions of pictures in a Word or PowerPoint file. */
  altText: boolean;
  htmlIcu: boolean;
  jsonHtml: boolean;
  jsonIcu: boolean;
};

/** What is wrong with a list or a column. */
export type ImportSettingsProblem =
  | { kind: "tooMany"; limit: number }
  | { kind: "tooLong"; name: string; limit: number }
  | { kind: "notAName"; name: string }
  | { kind: "notAColumn" }
  | { kind: "columnMissing"; locale: string }
  | { kind: "noSheet" };

export type ImportSettingsProblems = Partial<
  Record<NameList | ExcelColumn | "targets" | "sheets", ImportSettingsProblem>
>;

const LAST_COLUMN = 255;

/** 0 is A, 25 is Z and 26 is AA. */
export function columnLetters(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnLetters(Math.floor(index / 26) - 1) + letter;
}

/** The position of a column from its letters, or null when a file can't have it. */
export function columnIndex(letters: string): number | null {
  const text = letters.trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(text)) return null;
  const index = text.split("").reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  return index <= LAST_COLUMN ? index : null;
}

function names(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function importSettingsDraft(
  settings: RepositorySourceFileImportSettings,
): ImportSettingsDraft {
  const { html, json, excel } = settings;
  const letters = (index: number | null | undefined) => (index == null ? "" : columnLetters(index));
  return {
    lists: {
      excludedElements: html.excludedElements.join("\n"),
      excludedAttributes: html.excludedAttributes.join("\n"),
      metaNames: html.metaNames.join("\n"),
      keyPaths: json.keyPaths.join("\n"),
      excludeKeyPaths: json.excludeKeyPaths.join("\n"),
      contextFields: json.contextFields.join("\n"),
      characterLimitFields: json.characterLimitFields.join("\n"),
    },
    columns: {
      identifier: letters(excel.columns.identifier),
      source: letters(excel.columns.source),
      context: letters(excel.columns.context),
      maxLength: letters(excel.columns.maxLength),
    },
    targets: Object.entries(excel.columns.targets ?? {}).map(([locale, index]) => ({
      locale,
      column: columnLetters(index),
    })),
    firstLineContainsHeader: excel.firstLineContainsHeader,
    headersFooters: excel.headersFooters ?? false,
    skippedSheets: excel.skippedSheets ?? [],
    sheetsEdited: false,
    altText: settings.office?.altText ?? false,
    htmlIcu: html.icuSubfilter,
    jsonHtml: json.htmlSubfilter,
    jsonIcu: json.icuSubfilter,
  };
}

/**
 * The sheets among `names` that are left out. A saved list that names all of them leaves none out,
 * as when the file is read: the sheets it was for may be gone from a new version of the file.
 */
export function skippedSheetsOf(
  draft: ImportSettingsDraft,
  names: readonly string[],
): ReadonlySet<string> {
  const skipped = names.filter((name) => draft.skippedSheets.includes(name));
  return new Set(!draft.sheetsEdited && skipped.length === names.length ? [] : skipped);
}

export function allSheetsAreSkipped(draft: ImportSettingsDraft, names: readonly string[]): boolean {
  return names.length > 0 && skippedSheetsOf(draft, names).size === names.length;
}

/** Translates one sheet, or leaves it out. Names that the file does not have now stay as saved. */
export function chooseSheet(
  draft: ImportSettingsDraft,
  names: readonly string[],
  name: string,
  translated: boolean,
): ImportSettingsDraft {
  const skipped = new Set([
    ...draft.skippedSheets.filter((sheet) => !names.includes(sheet)),
    ...skippedSheetsOf(draft, names),
  ]);
  if (translated) skipped.delete(name);
  else skipped.add(name);
  return { ...draft, skippedSheets: [...skipped], sheetsEdited: true };
}

/** Translates every sheet, or none until people tick the ones they want. */
export function chooseAllSheets(
  draft: ImportSettingsDraft,
  names: readonly string[],
  translated: boolean,
): ImportSettingsDraft {
  return { ...draft, skippedSheets: translated ? [] : [...names], sheetsEdited: true };
}

function listProblem(schema: z.ZodType, list: string[]): ImportSettingsProblem | null {
  const issue = schema.safeParse(list).error?.issues[0];
  if (!issue) return null;
  const name = typeof issue.path[0] === "number" ? list[issue.path[0]] : undefined;
  if (issue.code === "too_big") {
    const limit = Number(issue.maximum);
    return name === undefined ? { kind: "tooMany", limit } : { kind: "tooLong", name, limit };
  }
  return { kind: "notAName", name: name ?? "" };
}

/**
 * The settings to save, with what people have to put right first for a file of this `kind`.
 * `sheets` names the sheets of an Excel file, when they are known.
 */
export function readImportSettingsDraft(
  draft: ImportSettingsDraft,
  kind: "html" | "json" | "excel" | "office",
  sheets: readonly string[] = [],
): { settings: RepositorySourceFileImportSettings; problems: ImportSettingsProblems } {
  const problems: ImportSettingsProblems = {};
  const list = (field: NameList) => names(draft.lists[field]);
  const column = (field: ExcelColumn) => {
    const index = columnIndex(draft.columns[field]);
    if (kind === "excel" && index === null && draft.columns[field].trim()) {
      problems[field] = { kind: "notAColumn" };
    }
    return index;
  };

  const settings: RepositorySourceFileImportSettings = {
    html: {
      excludedElements: list("excludedElements"),
      excludedAttributes: list("excludedAttributes"),
      metaNames: list("metaNames"),
      icuSubfilter: draft.htmlIcu,
    },
    json: {
      keyPaths: list("keyPaths"),
      excludeKeyPaths: list("excludeKeyPaths"),
      contextFields: list("contextFields"),
      characterLimitFields: list("characterLimitFields"),
      htmlSubfilter: draft.jsonHtml,
      icuSubfilter: draft.jsonIcu,
    },
    excel: {
      firstLineContainsHeader: draft.firstLineContainsHeader,
      columns: {
        identifier: column("identifier"),
        source: column("source"),
        context: column("context"),
        maxLength: column("maxLength"),
      },
      ...(draft.headersFooters ? { headersFooters: true } : {}),
      ...(draft.skippedSheets.length > 0 ? { skippedSheets: [...draft.skippedSheets] } : {}),
    },
    ...(draft.altText ? { office: { altText: true } } : {}),
  };

  const targets: Record<string, number> = {};
  for (const target of draft.targets) {
    const index = columnIndex(target.column);
    if (index !== null) targets[target.locale] = index;
    else problems.targets ??= { kind: "columnMissing", locale: target.locale };
  }
  if (draft.targets.length > 0) settings.excel.columns.targets = targets;

  if (kind === "excel" && allSheetsAreSkipped(draft, sheets)) problems.sheets = { kind: "noSheet" };

  if (kind === "html") {
    for (const field of HTML_LISTS) {
      const problem = listProblem(htmlImportSettingsSchema.shape[field], settings.html[field]);
      if (problem) problems[field] = problem;
    }
  }
  if (kind === "json") {
    for (const field of JSON_LISTS) {
      const problem = listProblem(jsonImportSettingsSchema.shape[field], settings.json[field]);
      if (problem) problems[field] = problem;
    }
  }
  return { settings, problems };
}
