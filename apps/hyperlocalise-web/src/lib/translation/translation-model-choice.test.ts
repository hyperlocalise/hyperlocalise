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

import {
  groupLocalesByPreference,
  parseTranslationModelChoice,
  parseTranslationModelGroups,
  readTranslationModelChoice,
  translationModelGroupsMetadata,
  translationModelGroupsSource,
  translationModelMetadata,
  translationModelSource,
  withoutCallerTranslationModel,
  withoutTranslationModelMetadata,
} from "./translation-model-choice";

describe("translation model choice", () => {
  it.each(["managed", "byok"] as const)("preserves a pinned %s route", (source) => {
    const choice = { source, provider: "openai", id: "gpt-6-luna" } as const;
    expect(readTranslationModelChoice(translationModelMetadata(choice))).toEqual(choice);
  });

  it("preserves a pinned Lara choice, which Hyperlocalise pays for", () => {
    const choice = { source: "managed", provider: "lara", id: "lara" } as const;
    expect(readTranslationModelChoice(translationModelMetadata(choice))).toEqual(choice);
    expect(translationModelSource(choice)).toBe("managed");
  });

  it("rejects invalid pinned choices instead of changing billing source", () => {
    expect(() =>
      readTranslationModelChoice({
        modelSource: "managed",
        modelProvider: "openai",
        modelId: "unknown",
      }),
    ).toThrow("invalid_translation_model");
  });

  it("carries a model through job metadata", () => {
    const metadata = {
      workflowStepKey: "run-1:translate",
      ...translationModelMetadata({ provider: "anthropic", id: "claude-sonnet-5" }),
    };

    expect(readTranslationModelChoice(metadata)).toEqual({
      provider: "anthropic",
      id: "claude-sonnet-5",
    });
  });

  it("uses the workspace default for no choice, or one the catalogue does not list", () => {
    expect(readTranslationModelChoice(undefined)).toBeNull();
    expect(readTranslationModelChoice({ workflowStepKey: "x" })).toBeNull();
    expect(readTranslationModelChoice({ modelProvider: "anthropic", modelId: "nope" })).toBeNull();
    expect(readTranslationModelChoice({ modelProvider: "acme", modelId: "x" })).toBeNull();
  });

  it("reports a pinned model that no longer validates without throwing", () => {
    const parsed = parseTranslationModelChoice({
      modelSource: "byok",
      modelProvider: "openai",
      modelId: "retired",
    });
    expect(parsed.ok).toBe(false);
  });

  it("names who pays for a pinned model", () => {
    expect(translationModelSource(null)).toBeUndefined();
    expect(translationModelSource({ provider: "openai", id: "gpt-6-luna" })).toBe("byok");
    expect(
      translationModelSource({ source: "managed", provider: "openai", id: "gpt-6-luna" }),
    ).toBe("managed");
  });

  it("removes pinned-model keys from caller metadata and keeps the rest", () => {
    expect(
      withoutTranslationModelMetadata({
        title: "Launch",
        modelSource: "managed",
        modelProvider: "openai",
        modelId: "unknown",
      }),
    ).toEqual({ title: "Launch" });
    const untouched = { title: "Launch" };
    expect(withoutTranslationModelMetadata(untouched)).toBe(untouched);
    expect(withoutTranslationModelMetadata(undefined)).toBeUndefined();

    const input = { sourceLocale: "en-US", metadata: { modelId: "x" } };
    expect(withoutCallerTranslationModel(input)).toEqual({ sourceLocale: "en-US", metadata: {} });
    const plain: { sourceLocale: string; metadata?: Record<string, string> } = {
      sourceLocale: "en-US",
    };
    expect(withoutCallerTranslationModel(plain)).toBe(plain);
  });
});

describe("models of a job's languages", () => {
  const luna = { source: "managed", provider: "openai", id: "gpt-6-luna" } as const;
  const claude = { source: "byok", provider: "anthropic", id: "claude-sonnet-4-6" } as const;
  const preferences = { translation: luna, translationByLocale: { ja: claude, fr: claude } };

  it("pins them and reads them back, with the languages of each", () => {
    const groups = groupLocalesByPreference(preferences, ["de-DE", "ja-JP", "es-ES", "fr-CA"]);
    expect(groups).toEqual([
      { model: luna, locales: ["de-DE", "es-ES"] },
      { model: claude, locales: ["ja-JP", "fr-CA"] },
    ]);
    const metadata = translationModelGroupsMetadata(groups, luna);
    expect(parseTranslationModelGroups(metadata, ["de-DE", "ja-JP", "es-ES", "fr-CA"])).toEqual({
      ok: true,
      value: groups,
    });
    // A retry names some of the languages.
    expect(parseTranslationModelGroups(metadata, ["ja-JP"])).toEqual({
      ok: true,
      value: [{ model: claude, locales: ["ja-JP"] }],
    });
    // A reader that knows one model per job finds the workspace's.
    expect(readTranslationModelChoice(metadata)).toEqual(luna);
  });

  it("pins one model as before when the languages share it", () => {
    const groups = groupLocalesByPreference(preferences, ["ja-JP", "fr-FR"]);
    expect(translationModelGroupsMetadata(groups, luna)).toEqual(translationModelMetadata(claude));
  });

  it("refuses a list that no longer validates", () => {
    for (const languageModels of [
      "not json",
      "[]",
      JSON.stringify([{ model: { ...luna, id: "retired" }, locales: ["ja-JP"] }]),
    ]) {
      const metadata = { ...translationModelMetadata(luna), languageModels };
      expect(parseTranslationModelGroups(metadata, ["ja-JP"])).toEqual({
        ok: false,
        error: { code: "invalid_translation_model" },
      });
    }
  });

  it("is paid by us as soon as one language is", () => {
    const own = { model: claude, locales: ["ja-JP"] };
    expect(translationModelGroupsSource([own])).toBe("byok");
    expect(translationModelGroupsSource([own, { model: luna, locales: ["de-DE"] }])).toBe(
      "managed",
    );
    expect(translationModelGroupsSource([{ model: null, locales: ["de-DE"] }])).toBeUndefined();
  });
});
