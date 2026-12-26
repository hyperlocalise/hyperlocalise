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

import { getTranslatedFileDiagnostics } from "@/lib/translation/diagnostics";

import {
  buildTempConfig,
  getSandboxInputFilename,
  getSandboxOutputFilename,
  getSandboxTranslationEnv,
  userFacingFailureReason,
} from "./email-translation";

function withSandboxLlmEnv(
  values: {
    OPENAI_API_KEY?: string;
    AI_GATEWAY_API_KEY?: string;
    AI_GATEWAY_BASE_URL?: string;
  },
  run: () => void,
) {
  const previous = {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    AI_GATEWAY_BASE_URL: process.env.AI_GATEWAY_BASE_URL,
  };

  for (const key of ["OPENAI_API_KEY", "AI_GATEWAY_API_KEY", "AI_GATEWAY_BASE_URL"] as const) {
    if (values[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = values[key];
    }
  }

  try {
    run();
  } finally {
    for (const key of ["OPENAI_API_KEY", "AI_GATEWAY_API_KEY", "AI_GATEWAY_BASE_URL"] as const) {
      if (previous[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[key];
      }
    }
  }
}

describe("email translation failure reason", () => {
  it("names the provider that refused the workspace's key", () => {
    const output =
      'failure target=/app/fr.json key=welcome reason=translation failed after 1 attempts: translate with provider "anthropic": anthropic generate text: OpenAI API error: 401 Unauthorized: invalid x-api-key';

    expect(userFacingFailureReason(new Error(`translation failed: ${output}`))).toBe(
      "Anthropic refused this workspace's API key. Check or replace the key in AI engine, or pick another model, then run the job again.",
    );
  });
});

describe("email translation workflow filenames", () => {
  it("preserves the attachment extension for sandbox input and output files", () => {
    expect(getSandboxInputFilename("en-US.json")).toBe("en-US.json");
    expect(getSandboxOutputFilename("en-US.json", "vi")).toBe("en-US-vi.json");
  });

  it("keeps extensionless input and output filenames aligned", () => {
    expect(getSandboxInputFilename("README")).toBe("README");
    expect(getSandboxOutputFilename("README", "vi")).toBe("README-vi");
  });

  it("sanitizes unsafe attachment filename characters without dropping the extension", () => {
    expect(getSandboxInputFilename("../en US.json")).toBe(".._en_US.json");
    expect(getSandboxOutputFilename("../en US.json", "vi")).toBe(".._en_US-vi.json");
  });

  it("passes provider credentials to the sandbox translation command", () => {
    withSandboxLlmEnv({ OPENAI_API_KEY: "test-openai-api-key" }, () => {
      expect(getSandboxTranslationEnv()).toEqual({
        OPENAI_API_KEY: "test-openai-api-key",
      });
    });
  });

  it("passes the AI Gateway key to the sandbox when that env var is set", () => {
    withSandboxLlmEnv(
      {
        AI_GATEWAY_API_KEY: "vck_test_key",
        AI_GATEWAY_BASE_URL: "https://ai-gateway.example.test/v1",
      },
      () => {
        expect(getSandboxTranslationEnv()).toEqual({
          AI_GATEWAY_API_KEY: "vck_test_key",
          AI_GATEWAY_BASE_URL: "https://ai-gateway.example.test/v1",
        });
      },
    );
  });
});

describe("email translation temporary config", () => {
  it("translates with Lara, with neither its key nor a prompt in the config", () => {
    const lara = { managed: true, provider: "lara", engineId: "lara" } as const;
    const config = buildTempConfig("source.json", "target.json", null, "fr", "Keep it", lara);

    expect(config).toContain("    type: mt\n    profile: lara");
    expect(config).not.toContain("Keep it");
    expect(config).toContain('source: "auto"');
  });

  it("says that AI is switched off", () => {
    expect(userFacingFailureReason(new Error("AI is switched off for this workspace."))).toBe(
      "AI is switched off for this workspace.",
    );
  });

  it("says that the engine can't run the file", () => {
    expect(userFacingFailureReason(new Error("machine_translation_not_supported"))).toBe(
      "The translation engine can't run this translation. Choose another model.",
    );
  });

  it("includes user style instructions in the system prompt when present", () => {
    const config = buildTempConfig("source.json", "target.json", "en", "fr", "Keep it formal.");

    expect(config).toContain("system_prompt:");
    expect(config).toContain("User style instructions: Keep it formal.");
    expect(config).toContain("user_prompt:");
    expect(config).toContain("{{input}}");
  });

  it("omits the user style instruction line when instructions are absent", () => {
    const config = buildTempConfig("source.json", "target.json", "en", "fr", null);

    expect(config).toContain("system_prompt:");
    expect(config).not.toContain("User style instructions:");
  });

  it("writes an ai_gateway profile when AI_GATEWAY_API_KEY is set", () => {
    withSandboxLlmEnv({ AI_GATEWAY_API_KEY: "vck_test_key" }, () => {
      const config = buildTempConfig("source.json", "target.json", "en", "fr", null);

      expect(config).toContain("provider: ai_gateway");
      expect(config).toContain("model: openai/gpt-6-luna");
    });
  });

  it("writes the organization BYOK profile when a credential is provided", () => {
    withSandboxLlmEnv({ AI_GATEWAY_API_KEY: "vck_test_key" }, () => {
      const byok = {
        provider: "anthropic" as const,
        apiKey: "sk-ant-org",
        model: "claude-sonnet-4-6",
      };

      expect(buildTempConfig("source.json", "target.json", "en", "fr", null, byok)).toContain(
        "provider: anthropic",
      );
      expect(buildTempConfig("source.json", "target.json", "en", "fr", null, byok)).toContain(
        "model: claude-sonnet-4-6",
      );
      expect(getSandboxTranslationEnv(byok)).toEqual({
        ANTHROPIC_API_KEY: "sk-ant-org",
      });
    });
  });
});

describe("translated file diagnostics", () => {
  it("captures byte-level metadata and JSON parse status without logging content", async () => {
    const diagnostics = await getTranslatedFileDiagnostics(
      Buffer.from('{"hello":"Xin chao"}\n'),
      "vi.json",
    );

    expect(diagnostics).toEqual({
      filename: "vi.json",
      byteLength: 21,
      sha256: "c84a10b6c11b42e0e94cf12a7e0fb58fbee9640e8f1ff7b440b88d45a689ab86",
      firstBytesHex: "7b2268656c6c6f223a2258696e206368",
      contentType: "application/json; charset=utf-8",
      isUtf8: true,
      jsonParseOk: true,
      jsonParseError: null,
    });
  });

  it("reports JSON parse failures for invalid JSON output", async () => {
    const diagnostics = await getTranslatedFileDiagnostics(Buffer.from('{"hello":'), "vi.json");

    expect(diagnostics.jsonParseOk).toBe(false);
    expect(diagnostics.jsonParseError).toBeTruthy();
  });

  it("normalizes Uint8Array content before parsing or byte diagnostics", async () => {
    const diagnostics = await getTranslatedFileDiagnostics(
      new Uint8Array(Buffer.from('{\n  "auth.signIn": "Dang nhap"\n}\n')) as Buffer,
      "en-US-vi.json",
    );

    expect(diagnostics.firstBytesHex).toBe("7b0a202022617574682e7369676e496e");
    expect(diagnostics.jsonParseOk).toBe(true);
    expect(diagnostics.jsonParseError).toBeNull();
  });

  it("normalizes JSON-serialized Buffer content before parsing or byte diagnostics", async () => {
    const diagnostics = await getTranslatedFileDiagnostics(
      Buffer.from('{"hello":"Xin chao"}\n').toJSON(),
      "vi.json",
    );

    expect(diagnostics.sha256).toBe(
      "c84a10b6c11b42e0e94cf12a7e0fb58fbee9640e8f1ff7b440b88d45a689ab86",
    );
    expect(diagnostics.jsonParseOk).toBe(true);
  });

  it("does not attempt JSON parsing for extensionless outputs", async () => {
    const diagnostics = await getTranslatedFileDiagnostics(Buffer.from("translated"), "README");

    expect(diagnostics.jsonParseOk).toBeNull();
    expect(diagnostics.jsonParseError).toBeNull();
  });
});
