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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const getManagedLaraClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/providers/lara/managed-lara-client", () => ({ getManagedLaraClient }));

const engine = vi.hoisted(() => ({ languages: vi.fn(), keepsVariants: vi.fn(() => false) }));
vi.mock("@/lib/providers/machine-translation/own-key-engine-client", () => ({
  OwnKeyEngineClient: class {
    languages = engine.languages;
  },
}));
vi.mock("./sandbox-cli-version", () => ({ sandboxCliKeepsEngineVariants: engine.keepsVariants }));

import { laraRunCharacters, unsupportedEngineLocales } from "./lara-file-translation";

const lara = { managed: true, provider: "lara", engineId: "lara" } as const;

describe("unsupportedEngineLocales on Lara", () => {
  beforeEach(() => {
    getManagedLaraClient.mockReturnValue({ languages: async () => ["en-US", "fr-FR", "zh-TW"] });
  });

  it("names the target languages missing from Lara's list", async () => {
    await expect(unsupportedEngineLocales(lara, "en", ["fr", "zh-Hant", "xh"])).resolves.toEqual([
      "xh",
    ]);
    await expect(unsupportedEngineLocales(lara, null, ["fr"])).resolves.toEqual([]);
  });

  it("names all of them when Lara does not know the source language", async () => {
    await expect(unsupportedEngineLocales(lara, "xh", ["fr"])).resolves.toEqual(["fr"]);
  });

  it("leaves the decision to Lara when the list can't be read", async () => {
    getManagedLaraClient.mockReturnValue({
      languages: async () => {
        throw new Error("unavailable");
      },
    });
    await expect(unsupportedEngineLocales(lara, "en", ["xh"])).resolves.toEqual([]);
  });
});

describe("unsupportedEngineLocales on the workspace's key", () => {
  const google = { managed: false, provider: "google_translate", apiKey: "key" } as const;
  const deepl = { managed: false, provider: "deepl", apiKey: "key" } as const;

  beforeEach(() => {
    engine.keepsVariants.mockReturnValue(true);
  });

  it("names the languages the engine does not list", async () => {
    engine.languages.mockResolvedValue({ sources: ["EN"], targets: ["FR", "PT-BR", "PT-PT"] });
    await expect(
      unsupportedEngineLocales(deepl, "en-US", ["fr-FR", "pt", "pt-PT", "xh-ZA"]),
    ).resolves.toEqual(["xh-ZA"]);
    await expect(unsupportedEngineLocales(deepl, "xh", ["fr"])).resolves.toEqual(["fr"]);
  });

  it("leaves the decision to the engine when the list can't be read", async () => {
    engine.languages.mockRejectedValue(new Error("unavailable"));
    await expect(unsupportedEngineLocales(google, "en", ["xh"])).resolves.toEqual([]);
  });

  it("leaves out the languages an older CLI writes in another variant", async () => {
    engine.keepsVariants.mockReturnValue(false);
    engine.languages.mockRejectedValue(new Error("unavailable"));
    await expect(
      unsupportedEngineLocales(google, "en", ["pt-PT", "pt-BR", "fr-CA", "zh-TW"]),
    ).resolves.toEqual(["pt-PT", "fr-CA"]);
    await expect(
      unsupportedEngineLocales(deepl, "en", ["pt-PT", "zh-TW", "zh-Hant", "zh-CN"]),
    ).resolves.toEqual(["zh-TW"]);
  });
});

describe("laraRunCharacters", () => {
  it("counts the source text of each language's translated strings in code points", () => {
    expect(
      laraRunCharacters(
        "lara-think-low",
        { translatedKeysByLocale: { fr: ["hi", "wave"], de: ["hi"], ja: [] } },
        { hi: "Hi {name}", wave: "👋" },
      ),
    ).toEqual({ "lara-think-low": { fr: 10, de: 9 } });
  });
});
