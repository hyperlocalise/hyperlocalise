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
  /** Attribute names to skip translating, for example `alt` or `title`. */
  excludedAttributes: z.array(htmlTagNameSchema).max(20).default([]),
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
  /** Also translate the text printed at the top and bottom of each page. */
  headersFooters: z.boolean().optional(),
  /**
   * Names of the sheets to leave out, exactly as in the file: a name can start or end with a
   * space. Sheets added later are translated, because they are not in the list.
   */
  skippedSheets: z.array(z.string().min(1).max(255)).max(1000).optional(),
});

export const officeImportSettingsSchema = z.object({
  /** Also translate the descriptions that screen readers read aloud for pictures and shapes. */
  altText: z.boolean().optional(),
});

export const repositorySourceFileImportSettingsSchema = z.object({
  html: htmlImportSettingsSchema.default({
    excludedElements: [],
    excludedAttributes: [],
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
  /** Word and PowerPoint files. */
  office: officeImportSettingsSchema.optional(),
});

export type RepositorySourceFileImportSettings = z.infer<
  typeof repositorySourceFileImportSettingsSchema
>;
export type HtmlImportSettings = z.infer<typeof htmlImportSettingsSchema>;
export type JsonImportSettings = z.infer<typeof jsonImportSettingsSchema>;
export type ExcelImportSettings = z.infer<typeof excelImportSettingsSchema>;
export type OfficeImportSettings = z.infer<typeof officeImportSettingsSchema>;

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
    settings.excludedElements.length > 0 ||
    settings.excludedAttributes.length > 0 ||
    settings.metaNames.length > 0 ||
    settings.icuSubfilter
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
    Object.keys(columns.targets ?? {}).length > 0 ||
    settings.headersFooters === true ||
    (settings.skippedSheets?.length ?? 0) > 0
  );
}

/**
 * Whether go-svc reads a workbook, not the sandbox: the released CLI does not know the settings
 * for page headers and footers and for skipped sheets. Neither does anything for a legacy `.xls`,
 * which loses its headers when it is converted.
 */
export function readsWorkbookThroughGoSvc(
  sourcePath: string,
  settings: RepositorySourceFileImportSettings | null | undefined,
): boolean {
  const excel = settings?.excel;
  return (
    (excel?.headersFooters === true || (excel?.skippedSheets?.length ?? 0) > 0) &&
    /\.xlsx$/i.test(sourcePath.trim())
  );
}

export function officeImportSettingsAreActive(settings: OfficeImportSettings | undefined): boolean {
  return settings?.altText === true;
}

/**
 * Whether a Word or PowerPoint file's picture descriptions are translated. go-svc then reads the
 * file, not the sandbox, for the same reason as a workbook's page headers and footers.
 */
export function readsOfficeAltText(
  sourcePath: string,
  settings: RepositorySourceFileImportSettings | null | undefined,
): boolean {
  return officeImportSettingsAreActive(settings?.office) && isOfficeDocumentPath(sourcePath);
}

function isOfficeDocumentPath(sourcePath: string): boolean {
  return /\.(?:docx|pptx)$/i.test(sourcePath.trim());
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
 * Region-based Chinese tags folded onto their script tags, as the CLI does, so "zh-CN"
 * matches a "zh-Hans" column. Keep in step with `xlsxLocaleAliases` in
 * internal/i18n/translationfileparser/xlsx_columns.go.
 */
const EXCEL_LOCALE_ALIASES: Readonly<Record<string, string>> = {
  "zh-cn": "zh-hans",
  "zh-sg": "zh-hans",
  "zh-tw": "zh-hant",
  "zh-hk": "zh-hant",
  "zh-mo": "zh-hant",
};

function excelCanonicalLocale(slug: string): string {
  return EXCEL_LOCALE_ALIASES[slug] ?? slug;
}

/**
 * How well a mapped column's locale names the wanted one, as the CLI ranks them
 * (`xlsxLocaleMatchScore` in Go): 3 for the same tag, 2 when the column names only the
 * language, 1 when the column is more specific than the wanted tag, and 0 otherwise. A sibling
 * region (`pt-BR` for `pt-PT`) scores 0: the CLI would not write to it.
 */
function excelLocaleMatchScore(mappedLocale: string, wantLocale: string): number {
  if (!mappedLocale || !wantLocale) return 0;
  if (mappedLocale === wantLocale) return 3;
  if (mappedLocale === excelLocaleBase(wantLocale)) return 2;
  if (excelLocaleBase(mappedLocale) === wantLocale) return 1;
  return 0;
}

/**
 * The target locales a workbook read through these settings has no column to write to. With
 * "First row is a header" cleared, a target locale needs a mapped column: there is no header to
 * match and no row to name an appended column in, so the CLI cannot write the workbook. A mapped
 * column counts only when the CLI's matching would pick it, so this agrees with go-svc's
 * `ExcelImportOptions.LocalesWithoutTargetColumn`.
 */
export function excelLocalesWithoutTargetColumn(
  settings: ExcelImportSettings,
  sourceLocale: string,
  targetLocales: readonly string[],
): string[] {
  if (settings.firstLineContainsHeader !== false) {
    return [];
  }
  const mapped = Object.entries(settings.columns.targets ?? {})
    .filter(([, column]) => column >= 0)
    .map(([tag]) => excelCanonicalLocale(excelLocaleSlug(tag)));
  const source = excelLocaleSlug(sourceLocale);
  return targetLocales.filter((locale) => {
    if (excelLocaleSlug(locale) === source) {
      return false;
    }
    const want = excelCanonicalLocale(excelLocaleSlug(locale));
    return !want || !mapped.some((tag) => excelLocaleMatchScore(tag, want) > 0);
  });
}

export function importSettingsAreActive(settings: RepositorySourceFileImportSettings): boolean {
  return (
    htmlImportSettingsAreActive(settings.html) ||
    jsonImportSettingsAreActive(settings.json) ||
    excelImportSettingsAreActive(settings.excel) ||
    officeImportSettingsAreActive(settings.office)
  );
}

export function sourcePathImportKind(
  sourcePath: string,
): "html" | "json" | "excel" | "office" | null {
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
  if (isOfficeDocumentPath(sourcePath)) {
    return "office";
  }
  return null;
}
