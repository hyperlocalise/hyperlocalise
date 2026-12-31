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
import { describe, expect, it } from "vite-plus/test";

import { cliImportSettings } from "./import-settings-cli";
import {
  defaultRepositorySourceFileImportSettings,
  excelImportSettingsAreActive,
  excelLocalesWithoutTargetColumn,
  importSettingsAreActive,
  normalizeImportSettings,
  readsOfficeAltText,
  repositorySourceFileImportSettingsSchema,
  sourcePathImportKind,
  type ExcelImportSettings,
} from "./source-file-import-settings-schema";

describe("repositorySourceFileImportSettingsSchema", () => {
  it("fills empty objects with defaults", () => {
    expect(repositorySourceFileImportSettingsSchema.parse({})).toEqual(
      defaultRepositorySourceFileImportSettings(),
    );
  });

  it("accepts HTML skip tags and ICU sub-filter", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      html: { excludedElements: [" nav ", "footer"], icuSubfilter: true },
    });
    expect(parsed.html).toEqual({
      excludedElements: ["nav", "footer"],
      excludedAttributes: [],
      metaNames: [],
      icuSubfilter: true,
    });
  });

  it("accepts HTML excluded attributes", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      html: { excludedAttributes: [" alt ", "aria-label"] },
    });
    expect(parsed.html.excludedAttributes).toEqual(["alt", "aria-label"]);
  });

  it("rejects invalid HTML tag names", () => {
    const result = repositorySourceFileImportSettingsSchema.safeParse({
      html: { excludedElements: ["<script>"] },
    });
    expect(result.success).toBe(false);
  });

  it("accepts JSON key paths, sibling metadata fields, and sub-filters", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      json: {
        keyPaths: ["messages.*", "*.text"],
        excludeKeyPaths: ["debug.**"],
        contextFields: ["description"],
        characterLimitFields: ["maxLength"],
        htmlSubfilter: true,
        icuSubfilter: true,
      },
    });
    expect(parsed.json.keyPaths).toEqual(["messages.*", "*.text"]);
    expect(parsed.json.contextFields).toEqual(["description"]);
    expect(parsed.json.characterLimitFields).toEqual(["maxLength"]);
    expect(parsed.json.htmlSubfilter).toBe(true);
    expect(parsed.json.icuSubfilter).toBe(true);
  });

  it("accepts 0-based Excel columns including headerless sheets", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      excel: {
        firstLineContainsHeader: false,
        columns: { identifier: 0, source: 1, context: 2, maxLength: 3 },
      },
    });
    expect(parsed.excel).toEqual({
      firstLineContainsHeader: false,
      columns: { identifier: 0, source: 1, context: 2, maxLength: 3 },
    });
  });

  it("accepts a target column for each locale", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      excel: {
        firstLineContainsHeader: false,
        columns: { source: 1, targets: { fr: 2, "pt-BR": 3, zh_Hant: 4 } },
      },
    });
    expect(parsed.excel.columns.targets).toEqual({ fr: 2, "pt-BR": 3, zh_Hant: 4 });
  });

  it("leaves Excel targets out when none are set", () => {
    const parsed = repositorySourceFileImportSettingsSchema.parse({
      excel: { columns: { source: 1 } },
    });
    expect(parsed.excel.columns).not.toHaveProperty("targets");
  });

  it("rejects target columns out of range or keyed by something other than a locale", () => {
    for (const targets of [
      { fr: -1 },
      { fr: 256 },
      { fr: 1.5 },
      { "not a locale": 2 },
      { "": 2 },
    ]) {
      expect(
        repositorySourceFileImportSettingsSchema.safeParse({ excel: { columns: { targets } } })
          .success,
      ).toBe(false);
    }
  });

  it("rejects negative Excel column indexes", () => {
    const result = repositorySourceFileImportSettingsSchema.safeParse({
      excel: { columns: { source: -1 } },
    });
    expect(result.success).toBe(false);
  });
});

describe("normalizeImportSettings", () => {
  it("returns defaults for invalid input", () => {
    expect(normalizeImportSettings(null)).toEqual(defaultRepositorySourceFileImportSettings());
    expect(normalizeImportSettings({ html: { excludedElements: ["<bad>"] } } as never)).toEqual(
      defaultRepositorySourceFileImportSettings(),
    );
  });
});

describe("importSettingsAreActive", () => {
  it("is false for defaults and true once any filter is set", () => {
    expect(importSettingsAreActive(defaultRepositorySourceFileImportSettings())).toBe(false);
    expect(
      importSettingsAreActive({
        ...defaultRepositorySourceFileImportSettings(),
        json: {
          ...defaultRepositorySourceFileImportSettings().json,
          keyPaths: ["*.text"],
        },
      }),
    ).toBe(true);
  });
});

describe("excelImportSettingsAreActive", () => {
  it("is true when only target columns are set", () => {
    const defaults = defaultRepositorySourceFileImportSettings();
    expect(excelImportSettingsAreActive(defaults.excel)).toBe(false);
    expect(excelImportSettingsAreActive({ columns: { targets: {} } })).toBe(false);
    expect(excelImportSettingsAreActive({ columns: { targets: { fr: 2 } } })).toBe(true);
    expect(
      importSettingsAreActive({ ...defaults, excel: { columns: { targets: { fr: 2 } } } }),
    ).toBe(true);
  });
});

describe("office import settings", () => {
  const defaults = defaultRepositorySourceFileImportSettings();
  const settings = { ...defaults, office: { altText: true } };

  it("are active only when picture descriptions are translated", () => {
    expect(importSettingsAreActive({ ...defaults, office: {} })).toBe(false);
    expect(importSettingsAreActive(settings)).toBe(true);
    expect(cliImportSettings("guide.docx", defaults)).toBeNull();
    expect(cliImportSettings("guide.docx", settings)).toEqual(settings);
    expect(cliImportSettings("prices.xlsx", settings)).toBeNull();
  });

  it("apply to Word and PowerPoint files", () => {
    expect(readsOfficeAltText("a/Guide.DOCX", settings)).toBe(true);
    expect(readsOfficeAltText("a/deck.pptx", settings)).toBe(true);
    expect(readsOfficeAltText("a/prices.xlsx", settings)).toBe(false);
    expect(readsOfficeAltText("a/guide.docx", defaults)).toBe(false);
    expect(readsOfficeAltText("a/guide.docx", null)).toBe(false);
  });
});

describe("sourcePathImportKind", () => {
  it("classifies html, json, excel, and office paths", () => {
    expect(sourcePathImportKind("guide.docx")).toBe("office");
    expect(sourcePathImportKind("deck.PPTX")).toBe("office");
    expect(sourcePathImportKind("pages/home.html")).toBe("html");
    expect(sourcePathImportKind("locales/en.json")).toBe("json");
    expect(sourcePathImportKind("copy/strings.xlsx")).toBe("excel");
    expect(sourcePathImportKind("messages.po")).toBeNull();
  });
});

describe("excelLocalesWithoutTargetColumn", () => {
  const settings = (excel: Partial<ExcelImportSettings>): ExcelImportSettings => ({
    columns: {},
    ...excel,
  });

  it("needs nothing while the first row is a header", () => {
    expect(
      excelLocalesWithoutTargetColumn(settings({ columns: { source: 0 } }), "en", ["fr"]),
    ).toEqual([]);
    expect(
      excelLocalesWithoutTargetColumn(
        settings({ firstLineContainsHeader: true, columns: { source: 0 } }),
        "en",
        ["fr"],
      ),
    ).toEqual([]);
  });

  it("lists target locales with no mapped column on a headerless sheet", () => {
    expect(
      excelLocalesWithoutTargetColumn(
        settings({ firstLineContainsHeader: false, columns: { source: 0, targets: { fr: 2 } } }),
        "en-US",
        ["en-US", "fr-FR", "fr_CA", "de-DE"],
      ),
    ).toEqual(["de-DE"]);
  });

  it("does not count a sibling region's column, as go-svc and the CLI don't", () => {
    expect(
      excelLocalesWithoutTargetColumn(
        settings({
          firstLineContainsHeader: false,
          columns: { source: 0, targets: { "pt-BR": 5 } },
        }),
        "en-US",
        ["pt-PT", "pt-BR", "pt"],
      ),
    ).toEqual(["pt-PT"]);
  });

  it("matches region-based Chinese tags to script columns", () => {
    expect(
      excelLocalesWithoutTargetColumn(
        settings({
          firstLineContainsHeader: false,
          columns: { source: 0, targets: { "zh-Hans": 2, "zh-TW": 3 } },
        }),
        "en-US",
        ["zh-CN", "zh-Hant", "zh-HK", "ja-JP"],
      ),
    ).toEqual(["ja-JP"]);
  });
});
