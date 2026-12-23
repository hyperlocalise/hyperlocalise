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

import { defaultModelByProvider } from "./catalog";
import {
  defaultChoice,
  modelChoiceSchema,
  readPreferences,
  validChoiceOr,
} from "./model-preferences";

const lara = { source: "managed", provider: "lara", id: "lara" } as const;

describe("machine translation choice", () => {
  it("accepts managed Lara and nothing else about it", () => {
    expect(modelChoiceSchema.parse(lara)).toEqual(lara);
    expect(modelChoiceSchema.safeParse({ ...lara, source: "byok" }).success).toBe(false);
    expect(modelChoiceSchema.safeParse({ ...lara, id: "gpt-6-luna" }).success).toBe(false);
    expect(modelChoiceSchema.safeParse({ ...lara, provider: "openai" }).success).toBe(false);
  });

  it("is read back for translation only", () => {
    expect(
      readPreferences({ translation: lara, ask: lara, coding: lara, proofreading: lara }),
    ).toEqual({
      translation: lara,
      ask: defaultChoice,
      coding: defaultChoice,
      proofreading: defaultChoice,
    });
  });
});

describe("readPreferences", () => {
  it("keeps choices that still validate", () => {
    const own = { source: "byok", provider: "anthropic", id: "claude-sonnet-5" } as const;
    expect(
      readPreferences({ translation: own, ask: defaultChoice, coding: own, proofreading: own }),
    ).toEqual({ translation: own, ask: defaultChoice, coding: own, proofreading: own });
  });

  it("replaces only the capability whose model no longer validates", () => {
    const own = { source: "byok", provider: "anthropic", id: "claude-sonnet-5" } as const;
    const preferences = readPreferences({
      translation: { source: "managed", provider: "openai", id: "retired" },
      ask: own,
      coding: own,
      proofreading: own,
    });
    expect(preferences).toEqual({
      translation: defaultChoice,
      ask: own,
      coding: own,
      proofreading: own,
    });
  });

  it("keeps a workspace key when its model left the catalogue", () => {
    expect(validChoiceOr({ source: "byok", provider: "openai", id: "retired" })).toEqual({
      source: "byok",
      provider: "openai",
      id: defaultModelByProvider.openai,
    });
    expect(validChoiceOr({ source: "byok", provider: "acme", id: "x" })).toEqual(defaultChoice);
  });

  it("fills capabilities that are missing or malformed", () => {
    expect(readPreferences(null)).toEqual({
      translation: defaultChoice,
      ask: defaultChoice,
      coding: defaultChoice,
      proofreading: defaultChoice,
    });
    expect(readPreferences({ ask: "nope" }).ask).toEqual(defaultChoice);
  });
});
