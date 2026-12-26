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
import { createHash } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { err, ok } from "@/lib/primitives/result/results";

import { resolveAggregatedContentfulWebhookProcessingStatus } from "./events";
import { localizeContentfulAssetForLocale } from "./image-localization";
import {
  buildContentfulPriorLocaleWrites,
  classifyContentfulExistingTranslation,
  contentfulQaFindingsContainError,
  countUntranslatedCharacters,
  createLocalizedAssetCache,
  ensureLocalizedAssets,
  resolveContentfulExecutionTargetLocales,
  translateTextUnit,
} from "./automation-executor";
import { MachineTranslationStringError } from "@/lib/translation/machine-translation-string-engine";

import type { ContentfulManagementClient } from "./client";
import type { ContentfulTranslatableUnit } from "./types";

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

const mocks = vi.hoisted(() => {
  const runItemValues: Array<Record<string, unknown>> = [];
  const loggerWarn = vi.fn();
  return {
    loggerWarn,
    runItemValues,
    insert: vi.fn(() => ({
      values: vi.fn(async (value: Record<string, unknown>) => {
        runItemValues.push(value);
      }),
    })),
    assembleStringTranslationContextSnapshot: vi.fn(),
    trackStringTranslationTokenUsage: vi.fn(),
  };
});

vi.mock("@/lib/billing/agent-runtime-usage", () => ({
  trackStringTranslationTokenUsage: mocks.trackStringTranslationTokenUsage,
}));

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return {
    createLogger: vi.fn(() => createTestLogger({ warn: mocks.loggerWarn })),
    serializeErrorForLog: vi.fn((error: Error) => ({ error })),
  };
});

vi.mock("@/lib/database/client", () => ({
  db: {
    insert: mocks.insert,
  },
  schema: {
    contentfulTranslationRunItems: {},
  },
}));

vi.mock("@/lib/translation/context", () => ({
  assembleStringTranslationContextSnapshot: mocks.assembleStringTranslationContextSnapshot,
}));

vi.mock("./image-localization", () => ({
  localizeContentfulAssetForLocale: vi.fn(),
}));

describe("contentful automation executor", () => {
  beforeEach(() => {
    mocks.runItemValues.length = 0;
    mocks.loggerWarn.mockClear();
    mocks.insert.mockClear();
    mocks.assembleStringTranslationContextSnapshot.mockReset();
    mocks.trackStringTranslationTokenUsage.mockReset();
    vi.mocked(localizeContentfulAssetForLocale).mockReset();
  });

  it("records the tokens of a text field translation", async () => {
    mocks.assembleStringTranslationContextSnapshot.mockResolvedValue({
      ok: true,
      snapshot: { glossaryTerms: [], translationMemoryMatches: [] },
    });
    const tokenUsage = {
      inputTokens: 400,
      outputTokens: 30,
      totalTokens: 430,
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway" as const,
    };

    await translateTextUnit({
      organizationId: "org-1",
      projectId: "project-1",
      projectName: "Website",
      projectTranslationContext: "",
      runId: "run-1",
      unit: {
        kind: "text",
        externalStringId: "entry-1:title",
        key: "entry-1.title",
        fieldId: "title",
        fieldName: "Title",
        sourceLocale: "en-US",
        sourceValue: "Hello",
        sourceText: "Hello",
        existingTranslations: [],
        contentfulValueKind: "string",
      },
      targetLocales: ["fr-FR"],
      translateStringJob: async () => ({
        translations: [{ locale: "fr-FR", text: "Bonjour" }],
        tokenUsage,
      }),
      runQa: false,
      client: {} as ContentfulManagementClient,
      localizedAssetCache: createLocalizedAssetCache(),
    });

    expect(mocks.trackStringTranslationTokenUsage).toHaveBeenCalledWith({
      organizationId: "org-1",
      source: "contentful_field_translation",
      projectId: "project-1",
      tokenUsage,
    });
  });

  it("aggregates webhook event status only after all sibling runs finish", () => {
    expect(resolveAggregatedContentfulWebhookProcessingStatus([])).toBeNull();
    expect(resolveAggregatedContentfulWebhookProcessingStatus(["running"])).toBeNull();
    expect(resolveAggregatedContentfulWebhookProcessingStatus(["succeeded", "running"])).toBeNull();
    expect(
      resolveAggregatedContentfulWebhookProcessingStatus(["succeeded", "succeeded_with_warnings"]),
    ).toBe("succeeded");
    expect(resolveAggregatedContentfulWebhookProcessingStatus(["succeeded", "failed"])).toBe(
      "failed",
    );
  });

  it("uses the translation run target locales", () => {
    expect(
      resolveContentfulExecutionTargetLocales({
        runTargetLocales: ["fr-FR"],
      }),
    ).toEqual(["fr-FR"]);

    expect(
      resolveContentfulExecutionTargetLocales({
        runTargetLocales: [],
      }),
    ).toEqual([]);
  });

  it("detects QA errors separately from warnings", () => {
    expect(
      contentfulQaFindingsContainError([
        { severity: "warning", checkType: "markdown_link" },
        { severity: "info", checkType: "style" },
      ]),
    ).toBe(false);

    expect(
      contentfulQaFindingsContainError([
        { severity: "warning", checkType: "markdown_link" },
        { severity: "error", checkType: "placeholder_mismatch" },
      ]),
    ).toBe(true);
  });

  it("shares in-flight localized asset creation across concurrent callers", async () => {
    vi.mocked(localizeContentfulAssetForLocale).mockImplementation(async (input) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return ok({
        sourceAssetId: input.assetId,
        localizedAssetId: "asset-localized",
        fileName: "hero-fr-fr.png",
      });
    });

    const cache = createLocalizedAssetCache();
    const client = {} as ContentfulManagementClient;
    const [first, second] = await Promise.all([
      ensureLocalizedAssets({
        client,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        fieldName: "Hero image",
        assetIds: ["asset-source"],
        cache,
      }),
      ensureLocalizedAssets({
        client,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        fieldName: "Hero image",
        assetIds: ["asset-source"],
        cache,
      }),
    ]);

    expect(localizeContentfulAssetForLocale).toHaveBeenCalledTimes(1);
    expect(first.get("asset-source")).toBe("asset-localized");
    expect(second.get("asset-source")).toBe("asset-localized");
  });

  it("writes translated rich-text locales with source assets when embedded asset localization fails", async () => {
    mocks.assembleStringTranslationContextSnapshot.mockResolvedValue({
      ok: true,
      snapshot: {
        glossaryTerms: [],
        translationMemoryMatches: [],
      },
    });
    vi.mocked(localizeContentfulAssetForLocale).mockImplementation(async (input) => {
      if (input.targetLocale === "de-DE") {
        return err({
          code: "contentful_request_failed",
          status: 404,
          message: "The resource could not be found",
          operation: "upload_asset_file",
          contentfulErrorId: "NotFound",
        });
      }
      return ok({
        sourceAssetId: input.assetId,
        localizedAssetId: "asset-fr-fr",
        fileName: "hero-fr-fr.png",
      });
    });

    const sourceValue = {
      nodeType: "document",
      data: {},
      content: [
        {
          nodeType: "paragraph",
          data: {},
          content: [{ nodeType: "text", value: "Hero copy", marks: [], data: {} }],
        },
        {
          nodeType: "embedded-asset-block",
          data: {
            target: {
              sys: {
                type: "Link",
                linkType: "Asset",
                id: "asset-source",
              },
            },
          },
          content: [],
        },
      ],
    };
    const unit: ContentfulTranslatableUnit = {
      kind: "text",
      externalStringId: "entry-1:body",
      key: "entry-1.body",
      fieldId: "body",
      fieldName: "Body",
      sourceLocale: "en-US",
      sourceValue,
      sourceText: "Hero copy",
      existingTranslations: [],
      contentfulValueKind: "rich_text",
      embeddedAssetIds: ["asset-source"],
    };

    const result = await translateTextUnit({
      organizationId: "org-1",
      projectId: "project-1",
      projectName: "Website",
      projectTranslationContext: "",
      runId: "run-1",
      unit,
      targetLocales: ["fr-FR", "de-DE"],
      translateStringJob: async () => ({
        translations: [
          { locale: "fr-FR", text: "Texte hero" },
          { locale: "de-DE", text: "Hero-Text" },
        ],
      }),
      runQa: true,
      client: {} as ContentfulManagementClient,
      localizedAssetCache: createLocalizedAssetCache(),
      logContext: {
        contentfulTranslationRunId: "run-1",
        workspaceAutomationRunId: "automation-run-1",
        organizationId: "org-1",
        runId: "run-1",
        fieldId: "body",
        fieldKind: "text",
      },
    });

    expect(mocks.assembleStringTranslationContextSnapshot).toHaveBeenCalledWith(
      "project-1",
      expect.objectContaining({
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
      }),
      undefined,
      { organizationId: "org-1" },
    );
    expect(result.translations).toHaveLength(2);
    expect(result.translations[0]).toMatchObject({
      fieldId: "body",
      locale: "fr-FR",
    });
    expect(result.translations[0]?.value).toMatchObject({
      content: expect.arrayContaining([
        expect.objectContaining({
          data: expect.objectContaining({
            target: expect.objectContaining({
              sys: expect.objectContaining({ id: "asset-fr-fr" }),
            }),
          }),
        }),
      ]),
    });
    expect(result.translations[1]).toMatchObject({
      fieldId: "body",
      locale: "de-DE",
    });
    expect(result.translations[1]?.value).toMatchObject({
      content: expect.arrayContaining([
        expect.objectContaining({
          data: expect.objectContaining({
            target: expect.objectContaining({
              sys: expect.objectContaining({ id: "asset-source" }),
            }),
          }),
        }),
      ]),
    });
    expect(mocks.runItemValues).toMatchObject([
      {
        runId: "run-1",
        fieldId: "body",
        locale: "fr-FR",
        status: "translated",
        translationPreview: "Texte hero",
      },
      {
        runId: "run-1",
        fieldId: "body",
        locale: "de-DE",
        status: "translated_partial",
        translationPreview: "Hero-Text",
      },
    ]);
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "embedded_asset_localization_failed",
        locale: "de-DE",
        contentfulStatus: 404,
        contentfulOperation: "upload_asset_file",
        contentfulErrorId: "NotFound",
      }),
      "contentful automation preserved embedded asset references after localization failed",
    );
  });

  it("fails a rich-text locale whose translation does not match the text nodes", async () => {
    mocks.assembleStringTranslationContextSnapshot.mockResolvedValue({
      ok: true,
      snapshot: { glossaryTerms: [], translationMemoryMatches: [] },
    });
    const sourceValue = {
      nodeType: "document",
      data: {},
      content: [
        {
          nodeType: "paragraph",
          data: {},
          content: [{ nodeType: "text", value: "First.", marks: [], data: {} }],
        },
        {
          nodeType: "paragraph",
          data: {},
          content: [{ nodeType: "text", value: "Second.", marks: [], data: {} }],
        },
      ],
    };

    const result = await translateTextUnit({
      organizationId: "org-1",
      projectId: "project-1",
      projectName: "Website",
      projectTranslationContext: "",
      runId: "run-1",
      unit: {
        kind: "text",
        externalStringId: "entry-1:body",
        key: "entry-1.body",
        fieldId: "body",
        fieldName: "Body",
        sourceLocale: "en-US",
        sourceValue,
        sourceText: JSON.stringify(["First.", "Second."]),
        existingTranslations: [],
        contentfulValueKind: "rich_text",
      },
      targetLocales: ["fr-FR", "de-DE"],
      translateStringJob: async () => ({
        translations: [
          { locale: "fr-FR", text: JSON.stringify(["Premier."]) },
          { locale: "de-DE", text: JSON.stringify(["Erstens.", "Zweitens."]) },
        ],
      }),
      runQa: false,
      client: {} as ContentfulManagementClient,
      localizedAssetCache: createLocalizedAssetCache(),
    });

    expect(result.failed).toBe(1);
    expect(result.translations.map((translation) => translation.locale)).toEqual(["de-DE"]);
    expect(mocks.runItemValues).toMatchObject([
      {
        locale: "fr-FR",
        status: "failed",
        translatedValueHash: null,
        error: {
          code: "contentful_rich_text_segment_mismatch",
          expectedSegments: 2,
          receivedSegments: 1,
        },
      },
      {
        locale: "de-DE",
        status: "translated",
        translatedValueHash: sha256(JSON.stringify(["Erstens.", "Zweitens."])),
      },
    ]);
  });

  it.each([
    ["some languages fail", true],
    ["every language fails", false],
  ])("records Lara's failures by language when %s", async (_name, frenchWorks) => {
    mocks.assembleStringTranslationContextSnapshot.mockResolvedValue({
      ok: true,
      snapshot: { glossaryTerms: [], translationMemoryMatches: [] },
    });
    const failures = [{ locale: "de-DE", cause: "model_rate_limited" as const }];

    const result = await translateTextUnit({
      organizationId: "org-1",
      projectId: "project-1",
      projectName: "Website",
      projectTranslationContext: "",
      runId: "run-1",
      unit: {
        kind: "text",
        externalStringId: "entry-1:title",
        key: "entry-1.title",
        fieldId: "title",
        fieldName: "Title",
        sourceLocale: "en-US",
        sourceValue: "Hello",
        sourceText: "Hello",
        existingTranslations: [],
        contentfulValueKind: "string",
      },
      targetLocales: frenchWorks ? ["fr-FR", "de-DE"] : ["de-DE"],
      translateStringJob: async () => {
        if (!frenchWorks) throw new MachineTranslationStringError(failures);
        return { translations: [{ locale: "fr-FR", text: "Bonjour" }], failures };
      },
      runQa: false,
      client: {} as ContentfulManagementClient,
      localizedAssetCache: createLocalizedAssetCache(),
    });

    expect(result.failed).toBe(1);
    expect(result.translations.map(({ locale }) => locale)).toEqual(frenchWorks ? ["fr-FR"] : []);
    expect(mocks.runItemValues).toContainEqual(
      expect.objectContaining({
        locale: "de-DE",
        status: "failed",
        error: expect.objectContaining({ code: "model_rate_limited" }),
      }),
    );
  });

  it("re-translates stale locales and counts them as refreshed", async () => {
    mocks.assembleStringTranslationContextSnapshot.mockResolvedValue({
      ok: true,
      snapshot: { glossaryTerms: [], translationMemoryMatches: [] },
    });
    let requestedLocales: string[] = [];

    const result = await translateTextUnit({
      organizationId: "org-1",
      projectId: "project-1",
      projectName: "Website",
      projectTranslationContext: "",
      runId: "run-1",
      unit: {
        kind: "text",
        externalStringId: "entry-1:title",
        key: "entry-1.title",
        fieldId: "title",
        fieldName: "Title",
        sourceLocale: "en-US",
        sourceValue: "Hello again",
        sourceText: "Hello again",
        existingTranslations: [{ locale: "de-DE", text: "Hallo", value: "Hallo" }],
        contentfulValueKind: "string",
        staleLocales: ["fr-FR"],
      },
      targetLocales: ["fr-FR", "de-DE"],
      translateStringJob: async ({ jobInput }) => {
        requestedLocales = jobInput.targetLocales;
        return { translations: [{ locale: "fr-FR", text: "Re-bonjour" }] };
      },
      runQa: false,
      client: {} as ContentfulManagementClient,
      localizedAssetCache: createLocalizedAssetCache(),
    });

    expect(requestedLocales).toEqual(["fr-FR"]);
    expect(result.refreshed).toBe(1);
    expect(result.translations).toEqual([
      { fieldId: "title", locale: "fr-FR", value: "Re-bonjour" },
    ]);
    expect(mocks.runItemValues).toMatchObject([
      {
        locale: "fr-FR",
        status: "translated",
        sourceHash: sha256("Hello again"),
        translatedValueHash: sha256("Re-bonjour"),
      },
    ]);
  });

  it("keeps the latest write per field and locale and ignores rows without hashes", () => {
    const writes = buildContentfulPriorLocaleWrites([
      { fieldId: "title", locale: "fr-FR", sourceHash: "new", translatedValueHash: "v2" },
      { fieldId: "title", locale: "fr-FR", sourceHash: "old", translatedValueHash: "v1" },
      { fieldId: "title", locale: "de-DE", sourceHash: "old", translatedValueHash: null },
    ]);

    expect([...writes.values()]).toEqual([{ sourceHash: "new", translatedValueHash: "v2" }]);
  });

  it("refreshes only locales that still hold our last write for an older source", () => {
    const priorWrites = buildContentfulPriorLocaleWrites([
      {
        fieldId: "title",
        locale: "fr-FR",
        sourceHash: sha256("Hello"),
        translatedValueHash: sha256("Bonjour"),
      },
    ]);
    const classify = (sourceText: string, existingText: string, locale = "fr-FR") =>
      classifyContentfulExistingTranslation({
        priorWrites,
        fieldId: "title",
        locale,
        sourceText,
        existingText,
      });

    expect(classify("Hello", "Bonjour")).toBe("current");
    expect(classify("Hello again", "Bonjour")).toBe("stale");
    expect(classify("Hello again", "Bonjour, édité à la main")).toBe("stale_edited");
    expect(classify("Hello again", "Hallo", "de-DE")).toBe("not_ours");
  });
});

describe("countUntranslatedCharacters", () => {
  it("counts a text field once for each language it has no translation in", () => {
    const unit = {
      kind: "text" as const,
      externalStringId: "entry-1:title",
      key: "entry-1.title",
      fieldId: "title",
      fieldName: "Title",
      sourceLocale: "en-US",
      sourceValue: "Hello",
      sourceText: "Hello",
      contentfulValueKind: "string" as const,
    };

    expect(
      countUntranslatedCharacters(
        [
          { ...unit, existingTranslations: [] },
          {
            ...unit,
            existingTranslations: [{ locale: "de-DE", text: "Hallo", value: "Hallo" }],
          },
        ],
        ["fr-FR", "de-DE"],
      ),
    ).toBe(15);
  });
});
