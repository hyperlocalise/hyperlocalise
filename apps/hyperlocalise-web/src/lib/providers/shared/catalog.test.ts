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
  llmProviderContentEditoralog,
  providerModelAcceptsImages,
} from "@/lib/providers/shared/catalog";
import { buildCuratedOpenAiNativeModelsForTest } from "@/lib/providers/shared/vercel-ai-gateway-openai-models";

describe("llmProviderContentEditoralog", () => {
  it("uses OpenAI native model IDs for BYOK validation", () => {
    expect(llmProviderContentEditoralog.openai.models).toEqual(
      buildCuratedOpenAiNativeModelsForTest(),
    );
  });

  it("uses Anthropic native model IDs for BYOK validation", () => {
    expect(llmProviderContentEditoralog.anthropic.models).toEqual([
      "claude-opus-5-5",
      "claude-opus-5",
      "claude-sonnet-5",
      "claude-sonnet-4-6",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "claude-opus-4-6",
      "claude-haiku-4-5",
      "claude-sonnet-4-5",
      "claude-opus-4-5",
    ]);

    expect(llmProviderContentEditoralog.anthropic.models).not.toContain("claude-sonnet-4.6");
  });

  it("uses Gemini native model IDs for BYOK validation", () => {
    expect(llmProviderContentEditoralog.gemini.models).toEqual([
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-4-argon",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.7-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-pro-preview",
      "gemini-3.1-flash-lite",
      "gemini-3-flash",
      "gemini-3-pro-preview",
      "gemini-2.5-pro",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ]);

    expect(llmProviderContentEditoralog.gemini.models).not.toContain("google/gemini-3.8-flash");
  });

  it("sends images only to BYOK models that take them", () => {
    expect(providerModelAcceptsImages("anthropic", "claude-sonnet-4-6")).toBe(true);
    expect(providerModelAcceptsImages("gemini", "gemini-2.5-flash")).toBe(true);
    expect(providerModelAcceptsImages("groq", "llama-3.3-70b-versatile")).toBe(false);
    expect(providerModelAcceptsImages("groq", "llama-3.1-8b-instant")).toBe(false);
    expect(providerModelAcceptsImages("mistral", "mistral-large-latest")).toBe(false);
    // A model outside the catalog is not assumed to take images.
    expect(providerModelAcceptsImages("anthropic", "claude-unknown")).toBe(false);
  });
});
