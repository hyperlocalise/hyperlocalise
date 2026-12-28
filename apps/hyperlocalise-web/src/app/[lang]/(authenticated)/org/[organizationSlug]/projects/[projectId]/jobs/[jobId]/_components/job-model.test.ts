"use client";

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

import { readJobLanguageModels, readJobModel } from "./job-model";

const LARA = { provider: "lara", model: "lara", credentialSource: "gateway" };

describe("readJobModel", () => {
  it("reads a pinned Lara job, before it has run", () => {
    const metadata = { modelSource: "managed", modelProvider: "lara", modelId: "lara" };
    expect(readJobModel({ inputPayload: { metadata } })).toEqual({
      source: "managed",
      provider: "lara",
      id: "lara",
    });
  });

  it("names Lara for a job that ran on it without a pin", () => {
    expect(readJobModel({ inputPayload: {}, generationModel: LARA })).toEqual({
      source: "managed",
      provider: "lara",
      id: "lara",
    });
  });

  it("keeps the pinned model over what the job recorded", () => {
    const metadata = {
      modelSource: "byok",
      modelProvider: "anthropic",
      modelId: "claude-sonnet-4-6",
    };
    expect(readJobModel({ inputPayload: { metadata }, generationModel: LARA })?.provider).toBe(
      "anthropic",
    );
  });

  it("shows nothing for an unpinned LLM job or an engine it does not know", () => {
    const llm = { provider: "openai", model: "gpt-6-astra", credentialSource: "gateway" };
    const unknown = { provider: "newengine", model: "x", credentialSource: "gateway" };
    expect(readJobModel({ inputPayload: null, generationModel: llm })).toBeNull();
    expect(readJobModel({ inputPayload: null, generationModel: unknown })).toBeNull();
    expect(readJobModel({ inputPayload: null, generationModel: null })).toBeNull();
  });
});

describe("readJobLanguageModels", () => {
  const luna = { source: "managed", provider: "openai", id: "gpt-6-luna" };
  const claude = { source: "managed", provider: "anthropic", id: "claude-sonnet-4-6" };
  const pin = { modelSource: "managed", modelProvider: "openai", modelId: "gpt-6-luna" };

  it("reads each model with its languages", () => {
    const languageModels = [
      { model: luna, locales: ["fr-FR", "de-DE"] },
      { model: claude, locales: ["ja-JP"] },
    ];
    const inputPayload = {
      targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      metadata: { ...pin, languageModels: JSON.stringify(languageModels) },
    };
    expect(readJobLanguageModels({ inputPayload })).toEqual(languageModels);
  });

  it("is empty for a job on one model, or one it cannot read", () => {
    expect(readJobLanguageModels({ inputPayload: { metadata: pin } })).toEqual([]);
    expect(
      readJobLanguageModels({ inputPayload: { metadata: { ...pin, languageModels: "[]" } } }),
    ).toEqual([]);
    expect(readJobLanguageModels({ inputPayload: null })).toEqual([]);
  });
});
