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

import { hyperlocaliseAgentModelId } from "@/lib/agent-runtime/loops/model-id";

import {
  resolveSandboxLlmProfile,
  resolveSandboxTranslationEnv,
  sandboxTranslationConfigLines,
} from "./sandbox-llm";

describe("resolveSandboxTranslationEnv", () => {
  it("routes managed Claude through the gateway and never substitutes OpenAI", () => {
    const model = { managed: true, provider: "anthropic", model: "claude-sonnet-4-6" } as const;
    expect(resolveSandboxLlmProfile({ AI_GATEWAY_API_KEY: "gateway" }, model)).toEqual({
      provider: "ai_gateway",
      model: "anthropic/claude-sonnet-4.6",
    });
    expect(() => resolveSandboxLlmProfile({ OPENAI_API_KEY: "openai" }, model)).toThrow(
      "Managed model requires AI Gateway",
    );
  });
  it("honors a managed OpenAI override without a gateway", () => {
    expect(
      resolveSandboxLlmProfile(
        { OPENAI_API_KEY: "openai" },
        { managed: true, provider: "openai", model: "gpt-6-astra" },
      ),
    ).toEqual({ provider: "openai", model: "gpt-6-astra" });
  });
  it("passes OpenAI when only that key is set", () => {
    expect(resolveSandboxTranslationEnv({ OPENAI_API_KEY: "sk-openai" })).toEqual({
      OPENAI_API_KEY: "sk-openai",
    });
  });

  it("passes the AI Gateway key when that env var is set", () => {
    expect(resolveSandboxTranslationEnv({ AI_GATEWAY_API_KEY: "vck_test" })).toEqual({
      AI_GATEWAY_API_KEY: "vck_test",
    });
  });

  it("passes both keys and an optional Gateway base URL when present", () => {
    expect(
      resolveSandboxTranslationEnv({
        OPENAI_API_KEY: "sk-openai",
        AI_GATEWAY_API_KEY: "vck_test",
        AI_GATEWAY_BASE_URL: "https://ai-gateway.example.test/v1",
      }),
    ).toEqual({
      OPENAI_API_KEY: "sk-openai",
      AI_GATEWAY_API_KEY: "vck_test",
      AI_GATEWAY_BASE_URL: "https://ai-gateway.example.test/v1",
    });
  });

  it("ignores blank Gateway values", () => {
    expect(
      resolveSandboxTranslationEnv({
        OPENAI_API_KEY: "sk-openai",
        AI_GATEWAY_API_KEY: "   ",
        AI_GATEWAY_BASE_URL: "",
      }),
    ).toEqual({
      OPENAI_API_KEY: "sk-openai",
    });
  });

  it("requires OpenAI or AI Gateway credentials", () => {
    expect(() => resolveSandboxTranslationEnv({})).toThrow(
      "OPENAI_API_KEY or AI_GATEWAY_API_KEY is not configured",
    );
  });

  it("passes only the BYOK provider key when an organization credential is present", () => {
    expect(
      resolveSandboxTranslationEnv(
        {
          OPENAI_API_KEY: "sk-platform",
          AI_GATEWAY_API_KEY: "vck_platform",
        },
        {
          provider: "anthropic",
          apiKey: "sk-ant-org",
          model: "claude-sonnet-4-6",
        },
      ),
    ).toEqual({
      ANTHROPIC_API_KEY: "sk-ant-org",
    });
  });
});

describe("resolveSandboxLlmProfile", () => {
  it("uses ai_gateway and the managed Gateway model when the key is set", () => {
    expect(resolveSandboxLlmProfile({ AI_GATEWAY_API_KEY: "vck_test" })).toEqual({
      provider: "ai_gateway",
      model: `openai/${hyperlocaliseAgentModelId}`,
    });
  });

  it("keeps the OpenAI profile when only OPENAI_API_KEY is set", () => {
    expect(resolveSandboxLlmProfile({ OPENAI_API_KEY: "sk-openai" })).toEqual({
      provider: "openai",
      model: hyperlocaliseAgentModelId,
    });
  });

  it("uses the organization BYOK provider and model when a credential is present", () => {
    expect(
      resolveSandboxLlmProfile(
        { AI_GATEWAY_API_KEY: "vck_test" },
        {
          provider: "gemini",
          apiKey: "gem-org",
          model: "gemini-3.5-flash",
        },
      ),
    ).toEqual({
      provider: "gemini",
      model: "gemini-3.5-flash",
    });
  });
});

describe("a sandbox that translates with Lara", () => {
  const lara = { managed: true, provider: "lara", engineId: "lara" } as const;
  const env = {
    AI_GATEWAY_API_KEY: "vck_platform",
    LARA_ACCESS_KEY_ID: "lara-id",
    LARA_ACCESS_KEY_SECRET: "lara-secret",
  };

  it("gets our Lara key and no LLM key", () => {
    expect(resolveSandboxTranslationEnv(env, lara)).toEqual({
      LARA_ACCESS_KEY_ID: "lara-id",
      LARA_ACCESS_KEY_SECRET: "lara-secret",
    });
    expect(() =>
      resolveSandboxTranslationEnv({ ...env, LARA_ACCESS_KEY_SECRET: " " }, lara),
    ).toThrow("LARA_ACCESS_KEY_ID and LARA_ACCESS_KEY_SECRET are not configured");
  });

  it("sends every string to Lara, untraced, with neither the key nor a prompt in the config", () => {
    const config = sandboxTranslationConfigLines(env, lara, {
      system: "the system prompt",
      user: "the user prompt",
    }).join("\n");
    expect(config).toContain("translation:\n  default:\n    type: mt\n    profile: lara");
    expect(config).toContain("provider: lara");
    expect(config).toContain("access_key_id_env: LARA_ACCESS_KEY_ID");
    expect(config).toContain("no_trace: true");
    expect(config).not.toContain("reasoning_effort");
    expect(config).not.toMatch(
      /lara-id|lara-secret|vck_platform|the system prompt|the user prompt/,
    );
  });

  it("asks for Lara Think's effort when the job runs on it", () => {
    const think = { ...lara, engineId: "lara-think-low" } as const;
    const config = sandboxTranslationConfigLines(env, think, { system: "", user: "" });
    expect(config).toContain("      no_trace: true");
    expect(config).toContain("      reasoning_effort: low");
  });
});

describe("a sandbox that translates with the workspace's own engine key", () => {
  const env = { AI_GATEWAY_API_KEY: "vck_platform", LARA_ACCESS_KEY_ID: "lara-id" };
  const prompt = { system: "the system prompt", user: "the user prompt" };

  it("gives DeepL its key and the address of the key's plan", () => {
    const deepl = { managed: false, provider: "deepl", apiKey: "secret:fx" } as const;
    expect(resolveSandboxTranslationEnv(env, deepl)).toEqual({ DEEPL_API_KEY: "secret:fx" });

    const config = sandboxTranslationConfigLines(env, deepl, prompt).join("\n");
    expect(config).toContain("    type: mt\n    profile: deepl");
    expect(config).toContain("      provider: deepl\n      api_key_env: DEEPL_API_KEY");
    expect(config).toContain("base_url: https://api-free.deepl.com");
    expect(config).not.toMatch(/secret|the system prompt|the user prompt/);

    const pro = sandboxTranslationConfigLines(env, { ...deepl, apiKey: "secret" }, prompt);
    expect(pro).toContain("      base_url: https://api.deepl.com");
  });

  it("gives Google Translate its key", () => {
    const google = { managed: false, provider: "google_translate", apiKey: "secret" } as const;
    expect(resolveSandboxTranslationEnv(env, google)).toEqual({
      GOOGLE_TRANSLATE_API_KEY: "secret",
    });
    const config = sandboxTranslationConfigLines(env, google, prompt).join("\n");
    expect(config).toContain("    profile: google_translate");
    expect(config).toContain("      provider: google\n      api_key_env: GOOGLE_TRANSLATE_API_KEY");
    expect(config).not.toContain("secret");
  });
});
