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

import { laraRunCharacters, unsupportedLaraLocales } from "./lara-file-translation";

describe("unsupportedLaraLocales", () => {
  beforeEach(() => {
    getManagedLaraClient.mockReturnValue({ languages: async () => ["en-US", "fr-FR", "zh-TW"] });
  });

  it("names the target languages missing from Lara's list", async () => {
    await expect(unsupportedLaraLocales("en", ["fr", "zh-Hant", "xh"])).resolves.toEqual(["xh"]);
    await expect(unsupportedLaraLocales(null, ["fr"])).resolves.toEqual([]);
  });

  it("names all of them when Lara does not know the source language", async () => {
    await expect(unsupportedLaraLocales("xh", ["fr"])).resolves.toEqual(["fr"]);
  });

  it("leaves the decision to Lara when the list can't be read", async () => {
    getManagedLaraClient.mockReturnValue({
      languages: async () => {
        throw new Error("unavailable");
      },
    });
    await expect(unsupportedLaraLocales("en", ["xh"])).resolves.toEqual([]);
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
