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

import { initialPreferences } from "@/lib/providers/shared/model-preferences";

import {
  EVAL_START_MODELS,
  evalEngineGroups,
  evalModelGroups,
  fileTranslationChoice,
  modelInUse,
} from "./eval-models";

const intl = {
  formatMessage: ({ id }: { id?: string }) => id ?? "",
} as unknown as Parameters<typeof evalModelGroups>[0];
type Settings = Parameters<typeof fileTranslationChoice>[1];
const noKeys: Settings = {
  connections: [],
  machineTranslationEngines: [],
  engineConnections: [],
};
const anthropicKey: Settings = { ...noKeys, connections: [{ provider: "anthropic" }] };

describe("the models of an eval", () => {
  it("lists the models that file translation includes first, and each model once", () => {
    const [included, ...others] = evalModelGroups(intl, noKeys);
    const keys = included!.models.map(({ key }) => key);
    expect(keys).toContain(EVAL_START_MODELS.baseline);
    expect(keys).toContain("anthropic/claude-sonnet-4.6");
    const all = [included!, ...others].flatMap(({ models }) => models.map(({ key }) => key));
    expect(new Set(all).size).toBe(all.length);
  });

  it("says which companies need a key", () => {
    const noteOf = (settings: Settings, company: string) =>
      evalModelGroups(intl, settings).find(({ key }) => key === company)?.note;
    expect(noteOf(noKeys, "anthropic")).not.toBe(noteOf(anthropicKey, "anthropic"));
    expect(noteOf(noKeys, "openai")).toBe(noteOf(anthropicKey, "openai"));
  });

  it("can be saved for files when they are included or run on the workspace's key", () => {
    expect(fileTranslationChoice("anthropic/claude-sonnet-4.6", noKeys)?.choice).toEqual({
      source: "managed",
      provider: "anthropic",
      id: "claude-sonnet-4-6",
    });
    expect(fileTranslationChoice("anthropic/claude-opus-4.8", noKeys)).toEqual({
      choice: null,
      provider: "anthropic",
    });
    expect(fileTranslationChoice("anthropic/claude-opus-4.8", anthropicKey)?.choice).toEqual({
      source: "byok",
      provider: "anthropic",
      id: "claude-opus-4-8",
    });
    expect(fileTranslationChoice("other/model", anthropicKey)).toBeUndefined();
  });

  it("lists the engines the workspace can use, and saves them for files", () => {
    const engines: Settings = {
      ...noKeys,
      machineTranslationEngines: [{ provider: "lara", id: "lara" }],
      engineConnections: [{ provider: "google_translate" }],
    };
    expect(evalEngineGroups(intl, noKeys)).toEqual([]);
    expect(evalEngineGroups(intl, engines)[0]?.models.map(({ key }) => key)).toEqual([
      "lara/lara",
      "google_translate/google-translate",
    ]);
    expect(fileTranslationChoice("lara/lara", engines)?.choice).toEqual({
      source: "managed",
      provider: "lara",
      id: "lara",
    });
    expect(fileTranslationChoice("lara/lara", noKeys)).toBeUndefined();
    expect(fileTranslationChoice("deepl/deepl", engines)).toEqual({
      choice: null,
      provider: "deepl",
    });
  });

  it("finds the model or engine in use", () => {
    const preferences = {
      ...initialPreferences(),
      translationByLocale: {
        de: { source: "byok" as const, provider: "deepl" as const, id: "deepl" as const },
      },
    };
    expect(modelInUse(preferences, "fr-FR")).toBe(EVAL_START_MODELS.baseline);
    expect(modelInUse(preferences, "de-DE")).toBe("deepl/deepl");
  });
});
