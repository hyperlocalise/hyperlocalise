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

const nameListSchema = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

const htmlTagNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z][\w-]*$/, "Use an HTML tag name");

const excelColumnIndexSchema = z.number().int().min(0).max(255);

const excelTargetLocaleSchema = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .regex(/^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8})*$/, "Use a locale code");

const htmlMetaNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z][\w:.\- ]*$/, "Use a meta name or property");

export const htmlImportSettingsSchema = z.object({
  excludedElements: z.array(htmlTagNameSchema).max(20).default([]),
  /** Extra `<meta name|property>` values whose content is translated. */
  metaNames: z.array(htmlMetaNameSchema).max(20).default([]),
  icuSubfilter: z.boolean().default(false),
});

export const jsonImportSettingsSchema = z.object({
  keyPaths: nameListSchema(50, 200).default([]),
  excludeKeyPaths: nameListSchema(50, 200).default([]),
  contextFields: nameListSchema(10, 64).default([]),
  characterLimitFields: nameListSchema(10, 64).default([]),
  htmlSubfilter: z.boolean().default(false),
  icuSubfilter: z.boolean().default(false),
});

export const excelColumnSchemeSchema = z.object({
  identifier: excelColumnIndexSchema.nullable().optional(),
  source: excelColumnIndexSchema.nullable().optional(),
  context: excelColumnIndexSchema.nullable().optional(),
  maxLength: excelColumnIndexSchema.nullable().optional(),
  /** Column each target locale's translations are written to, for example `{ fr: 3 }`. */
  targets: z.record(excelTargetLocaleSchema, excelColumnIndexSchema).optional(),
});

export const excelImportSettingsSchema = z.object({
  firstLineContainsHeader: z.boolean().nullable().optional(),
  columns: excelColumnSchemeSchema.default({}),
});

export const repositorySourceFileImportSettingsSchema = z.object({
  html: htmlImportSettingsSchema.default({
    excludedElements: [],
    metaNames: [],
    icuSubfilter: false,
  }),
  json: jsonImportSettingsSchema.default({
    keyPaths: [],
    excludeKeyPaths: [],
    contextFields: [],
    characterLimitFields: [],
    htmlSubfilter: false,
    icuSubfilter: false,
  }),
  excel: excelImportSettingsSchema.default({ columns: {} }),
});

export type RepositorySourceFileImportSettings = z.infer<
  typeof repositorySourceFileImportSettingsSchema
>;
export type HtmlImportSettings = z.infer<typeof htmlImportSettingsSchema>;
export type JsonImportSettings = z.infer<typeof jsonImportSettingsSchema>;
export type ExcelImportSettings = z.infer<typeof excelImportSettingsSchema>;

export function defaultRepositorySourceFileImportSettings(): RepositorySourceFileImportSettings {
  return repositorySourceFileImportSettingsSchema.parse({});
}

export function normalizeImportSettings(
  raw: RepositorySourceFileImportSettings | null | undefined,
): RepositorySourceFileImportSettings {
  const parsed = repositorySourceFileImportSettingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : defaultRepositorySourceFileImportSettings();
}

export function jsonImportSettingsAreActive(settings: JsonImportSettings): boolean {
  return (
    settings.keyPaths.length > 0 ||
    settings.excludeKeyPaths.length > 0 ||
    settings.contextFields.length > 0 ||
    settings.characterLimitFields.length > 0 ||
    settings.htmlSubfilter ||
    settings.icuSubfilter
  );
}

export function htmlImportSettingsAreActive(settings: HtmlImportSettings): boolean {
  return (
    settings.excludedElements.length > 0 || settings.metaNames.length > 0 || settings.icuSubfilter
  );
}

export function excelImportSettingsAreActive(settings: ExcelImportSettings): boolean {
  const { columns } = settings;
  return (
    settings.firstLineContainsHeader != null ||
    columns.identifier != null ||
    columns.source != null ||
    columns.context != null ||
    columns.maxLength != null ||
    Object.keys(columns.targets ?? {}).length > 0
  );
}

function excelLocaleSlug(locale: string): string {
  return locale
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function excelLocaleBase(slug: string): string {
  return slug.split("-")[0] ?? slug;
}

/**
 * The target locales a workbook read through these settings has no column to write to. With
 * "First row is a header" cleared, a target locale needs a mapped column: there is no header to
 * match and no row to name an appended column in, so the CLI cannot write the workbook. A mapped
 * column for the locale's language counts, as the CLI's matching may take it.
 */
export function excelLocalesWithoutTargetColumn(
  settings: ExcelImportSettings,
  sourceLocale: string,
  targetLocales: readonly string[],
): string[] {
  if (settings.firstLineContainsHeader !== false) {
    return [];
  }
  const mapped = Object.keys(settings.columns.targets ?? {}).map(excelLocaleSlug);
  const source = excelLocaleSlug(sourceLocale);
  return targetLocales.filter((locale) => {
    const want = excelLocaleSlug(locale);
    if (want === source) {
      return false;
    }
    return !mapped.some((tag) => tag === want || excelLocaleBase(tag) === excelLocaleBase(want));
  });
}

export function importSettingsAreActive(settings: RepositorySourceFileImportSettings): boolean {
  return (
    htmlImportSettingsAreActive(settings.html) ||
    jsonImportSettingsAreActive(settings.json) ||
    excelImportSettingsAreActive(settings.excel)
  );
}

export function sourcePathImportKind(sourcePath: string): "html" | "json" | "excel" | null {
  const ext = sourcePath.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "html" || ext === "htm") {
    return "html";
  }
  if (ext === "json" || ext === "jsonc") {
    return "json";
  }
  if (ext === "xlsx" || ext === "xls") {
    return "excel";
  }
  return null;
}
