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

const { envMock, sandboxMocks } = vi.hoisted(() => {
  const create = vi.fn();
  const output = vi.fn();
  const runCommand = vi.fn();
  const get = vi.fn();
  const update = vi.fn();

  return {
    envMock: {
      OPENAI_API_KEY: "test-openai-api-key" as string | undefined,
      AI_GATEWAY_API_KEY: undefined as string | undefined,
      AI_GATEWAY_BASE_URL: undefined as string | undefined,
      FILE_STORAGE_PROVIDER: "vercel_blob",
      FILE_STORAGE_ACCESS: "private",
    },
    sandboxMocks: { create, get, output, runCommand, update },
  };
});

vi.mock("@/lib/env", () => ({
  env: envMock,
}));

vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    create: sandboxMocks.create,
    get: sandboxMocks.get,
  },
  StreamError: class StreamError extends Error {
    code: string;
    sessionId: string;
    constructor(code: string, message: string, sessionId: string) {
      super(message);
      this.name = "StreamError";
      this.code = code;
      this.sessionId = sessionId;
    }
  },
}));

import {
  buildCrowdinFileSandboxConfig,
  buildCrowdinTranslationPath,
  buildMultiLocaleTempConfig,
  buildTempConfig,
  createTranslationSandbox,
  extractSandboxEntries,
  getOutputFilenamePattern,
  getSandboxTranslationEnv,
  isSandboxDisconnectError,
  isSandboxStreamClosedError,
  isSandboxTimeoutError,
  isSandboxTransientNetworkError,
  SandboxCommandTimeoutError,
  readTranslatedFile,
  runSandboxCommand,
  sandboxFileBucketName,
  sandboxI18nConfigPath,
  updateTranslationSandboxTimeout,
  userFacingFailureReason,
} from "@/lib/translation/sandbox";
import { StreamError } from "@vercel/sandbox";

describe("sandbox command runner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // createConfiguredVercelSandbox calls sandbox.runCommand directly (blocking).
    sandboxMocks.runCommand.mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
  });

  it("creates translation sandboxes with the managed Node 26 image", async () => {
    sandboxMocks.create.mockResolvedValueOnce({
      name: "sandbox_123",
      runCommand: sandboxMocks.runCommand,
    });

    await expect(createTranslationSandbox()).resolves.toEqual({ sandboxId: "sandbox_123" });

    expect(sandboxMocks.create).toHaveBeenCalledWith({
      image: "vercel/sandbox/node:26",
      timeout: 600_000,
      snapshotExpiration: 24 * 60 * 60 * 1000,
      keepLastSnapshots: { count: 3, deleteEvicted: true, expiration: 24 * 60 * 60 * 1000 },
    });
    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "sh",
      args: ["-c", expect.stringContaining("apt-get update && apt-get install -y ripgrep")],
      sudo: true,
    });
    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "sh",
      args: ["-c", expect.stringContaining("install_hyperlocalise_from_github_release")],
      sudo: true,
    });
  });

  it("updates the running sandbox timeout", async () => {
    sandboxMocks.get.mockResolvedValueOnce({ update: sandboxMocks.update });
    sandboxMocks.update.mockResolvedValueOnce(undefined);

    await updateTranslationSandboxTimeout("sandbox_123", 1_320_000);

    expect(sandboxMocks.get).toHaveBeenCalledWith({ name: "sandbox_123" });
    expect(sandboxMocks.update).toHaveBeenCalledWith({ timeout: 1_320_000 });
  });

  it("captures combined output by default", async () => {
    const wait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    sandboxMocks.output.mockResolvedValueOnce("stdout and stderr");
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get.mockResolvedValueOnce({
      runCommand: sandboxMocks.runCommand,
    });

    await expect(runSandboxCommand("sandbox_123", "echo", ["hello"])).resolves.toEqual({
      exitCode: 0,
      output: "stdout and stderr",
    });

    expect(sandboxMocks.output).toHaveBeenCalledWith("both");
  });

  it("can capture stdout only for machine-readable command output", async () => {
    const wait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    sandboxMocks.output.mockResolvedValueOnce('{"hello":"world"}');
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get.mockResolvedValueOnce({
      runCommand: sandboxMocks.runCommand,
    });

    await expect(
      runSandboxCommand("sandbox_123", "bash", ["-c", "hl entries source.json"], {
        output: "stdout",
      }),
    ).resolves.toEqual({
      exitCode: 0,
      output: '{"hello":"world"}',
    });

    expect(sandboxMocks.output).toHaveBeenCalledWith("stdout");
  });

  it("detects sandbox stream closed errors", () => {
    expect(
      isSandboxStreamClosedError(
        new StreamError(
          "sandbox_stream_closed",
          "Sandbox stream was closed and is not accepting commands.",
          "session_1",
        ),
      ),
    ).toBe(true);
    expect(
      isSandboxStreamClosedError(
        new Error("Sandbox stream was closed and is not accepting commands."),
      ),
    ).toBe(true);
    expect(isSandboxStreamClosedError(new Error("translation failed"))).toBe(false);
  });

  it("detects undici terminated network disconnects", () => {
    const terminated = new TypeError("terminated");
    (terminated as Error & { cause?: Error }).cause = Object.assign(new Error("read ECONNRESET"), {
      code: "ECONNRESET",
    });

    expect(isSandboxTransientNetworkError(terminated)).toBe(true);
    expect(isSandboxDisconnectError(terminated)).toBe(true);
    expect(isSandboxStreamClosedError(terminated)).toBe(false);
  });

  it("runs commands detached and waits for completion", async () => {
    const wait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    sandboxMocks.output.mockResolvedValueOnce("stdout and stderr");
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get.mockResolvedValueOnce({
      runCommand: sandboxMocks.runCommand,
    });

    await expect(runSandboxCommand("sandbox_123", "echo", ["hello"])).resolves.toEqual({
      exitCode: 0,
      output: "stdout and stderr",
    });

    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "echo",
      args: ["hello"],
      env: undefined,
      detached: true,
    });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(sandboxMocks.output).toHaveBeenCalledWith("both");
  });

  it("kills and classifies commands that exceed their deadline", async () => {
    const wait = vi.fn().mockResolvedValue({
      exitCode: 137,
      output: sandboxMocks.output,
    });
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_timeout",
      wait,
    });
    sandboxMocks.get.mockResolvedValueOnce({
      runCommand: sandboxMocks.runCommand,
    });

    await expect(
      runSandboxCommand("sandbox_123", "bash", ["-lc", "hl run"], { timeoutMs: 270_000 }),
    ).rejects.toThrow("sandbox_timeout: bash exceeded 270000ms");

    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "bash",
      args: ["-lc", "hl run"],
      env: undefined,
      detached: true,
      signal: expect.any(AbortSignal),
      timeoutMs: 270_000,
    });
    expect(wait).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
  });

  it("retries wait when the wait connection drops with TypeError terminated", async () => {
    const wait = vi.fn().mockRejectedValueOnce(new TypeError("terminated")).mockResolvedValueOnce({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    sandboxMocks.output.mockResolvedValueOnce("recovered");
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get.mockResolvedValueOnce({
      runCommand: sandboxMocks.runCommand,
    });

    await expect(runSandboxCommand("sandbox_123", "echo", ["hello"])).resolves.toEqual({
      exitCode: 0,
      output: "recovered",
    });

    expect(wait).toHaveBeenCalledTimes(2);
    expect(sandboxMocks.runCommand).toHaveBeenCalledTimes(1);
  });

  it("reconnects to the detached command before stop/resume when the stream closes", async () => {
    const stop = vi.fn().mockResolvedValue(undefined);
    const wait = vi
      .fn()
      .mockRejectedValueOnce(
        new StreamError(
          "sandbox_stream_closed",
          "Sandbox stream was closed and is not accepting commands.",
          "session_1",
        ),
      )
      .mockResolvedValueOnce({
        exitCode: 0,
        output: sandboxMocks.output,
      });
    const getCommand = vi.fn().mockResolvedValue({ wait });
    sandboxMocks.output.mockResolvedValueOnce("recovered");
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      })
      .mockResolvedValueOnce({
        getCommand,
      });

    await expect(runSandboxCommand("sandbox_123", "echo", ["hello"])).resolves.toEqual({
      exitCode: 0,
      output: "recovered",
    });

    expect(stop).not.toHaveBeenCalled();
    expect(sandboxMocks.get).not.toHaveBeenCalledWith(
      expect.objectContaining({ resume: expect.anything() }),
    );
    expect(sandboxMocks.runCommand).toHaveBeenCalledTimes(1);
    expect(getCommand).toHaveBeenCalledWith("cmd_1");
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("recovers the sandbox session when reconnect wait fails after stream close", async () => {
    const stop = vi.fn().mockResolvedValue(undefined);
    const wait = vi
      .fn()
      .mockRejectedValueOnce(
        new StreamError(
          "sandbox_stream_closed",
          "Sandbox stream was closed and is not accepting commands.",
          "session_1",
        ),
      )
      .mockRejectedValueOnce(new Error("command not found"))
      .mockResolvedValueOnce({
        exitCode: 0,
        output: sandboxMocks.output,
      });
    const getCommand = vi.fn().mockResolvedValue({ wait });
    sandboxMocks.output.mockResolvedValueOnce("recovered");
    sandboxMocks.runCommand.mockResolvedValueOnce({
      cmdId: "cmd_1",
      wait,
    });
    sandboxMocks.get
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      })
      .mockResolvedValueOnce({
        getCommand,
      })
      .mockResolvedValueOnce({
        stop,
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        getCommand,
      });

    await expect(runSandboxCommand("sandbox_123", "echo", ["hello"])).resolves.toEqual({
      exitCode: 0,
      output: "recovered",
    });

    expect(stop).toHaveBeenCalledTimes(1);
    expect(sandboxMocks.get).toHaveBeenCalledWith({ name: "sandbox_123", resume: false });
    expect(sandboxMocks.get).toHaveBeenCalledWith({ name: "sandbox_123", resume: true });
    expect(sandboxMocks.runCommand).toHaveBeenCalledTimes(1);
    expect(getCommand).toHaveBeenCalledWith("cmd_1");
    expect(wait).toHaveBeenCalledTimes(3);
  });

  it("retries read without stop/resume when the read connection drops", async () => {
    const stop = vi.fn().mockResolvedValue(undefined);
    const readFileToBuffer = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("terminated"))
      .mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
    sandboxMocks.get
      .mockResolvedValueOnce({ readFileToBuffer })
      .mockResolvedValueOnce({ readFileToBuffer });

    await expect(readTranslatedFile("sandbox_123", "source-de-DE.md")).resolves.toEqual(
      Buffer.from([1, 2, 3]),
    );

    expect(readFileToBuffer).toHaveBeenCalledTimes(2);
    expect(stop).not.toHaveBeenCalled();
    expect(sandboxMocks.get).not.toHaveBeenCalledWith(
      expect.objectContaining({ resume: expect.anything() }),
    );
  });

  it("extracts hl entries via file redirect so Vietnamese UTF-8 is preserved", async () => {
    const vietnamese = "Tìm hiểu thêm về{0}";
    const entriesJson = `${JSON.stringify({ i02F07: vietnamese }, null, 2)}\n`;
    const wait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    const cleanupWait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    const readFileToBuffer = vi.fn().mockResolvedValue(Buffer.from(entriesJson, "utf8"));
    sandboxMocks.output.mockResolvedValue("");
    sandboxMocks.runCommand
      .mockResolvedValueOnce({
        cmdId: "cmd_entries",
        wait,
      })
      .mockResolvedValueOnce({
        cmdId: "cmd_cleanup",
        wait: cleanupWait,
      });
    sandboxMocks.get
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      })
      .mockResolvedValueOnce({ readFileToBuffer })
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      });

    await expect(extractSandboxEntries("sandbox_123", "lang/vi-VN.json")).resolves.toEqual({
      ok: true,
      entries: { i02F07: vietnamese },
    });

    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "bash",
      args: [
        "-lc",
        expect.stringMatching(
          /^hl entries 'lang\/vi-VN\.json' > '\/tmp\/hl-entries-[0-9a-f-]+\.json'$/,
        ),
      ],
      // Parsing needs no model credentials, so ingest works without an LLM key.
      env: undefined,
      detached: true,
    });
    expect(readFileToBuffer).toHaveBeenCalledWith({
      path: expect.stringMatching(/^\/tmp\/hl-entries-[0-9a-f-]+\.json$/),
    });
    expect(sandboxMocks.runCommand).toHaveBeenCalledWith({
      cmd: "rm",
      args: ["-f", expect.stringMatching(/^\/tmp\/hl-entries-[0-9a-f-]+\.json$/)],
      env: undefined,
      detached: true,
    });
  });

  it("passes the workbook source locale to hl entries", async () => {
    const wait = vi.fn().mockResolvedValue({ exitCode: 0, output: sandboxMocks.output });
    const readFileToBuffer = vi.fn().mockResolvedValue(Buffer.from('{"home.title":"Accueil"}'));
    sandboxMocks.output.mockResolvedValue("");
    sandboxMocks.runCommand
      .mockResolvedValueOnce({ cmdId: "cmd_entries", wait })
      .mockResolvedValueOnce({ cmdId: "cmd_cleanup", wait });
    sandboxMocks.get
      .mockResolvedValueOnce({ runCommand: sandboxMocks.runCommand })
      .mockResolvedValueOnce({ readFileToBuffer })
      .mockResolvedValueOnce({ runCommand: sandboxMocks.runCommand });

    await expect(
      extractSandboxEntries("sandbox_123", "strings.xlsx", {
        sourceLocale: "en-US",
        locale: "fr-FR",
      }),
    ).resolves.toEqual({ ok: true, entries: { "home.title": "Accueil" } });

    expect(sandboxMocks.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        cmd: "bash",
        args: [
          "-lc",
          expect.stringMatching(
            /^hl entries 'strings\.xlsx' --source-locale 'en-US' --locale 'fr-FR' > '\/tmp\/hl-entries-[0-9a-f-]+\.json'$/,
          ),
        ],
      }),
    );
  });

  it("passes the file's import filters to hl entries", async () => {
    const wait = vi.fn().mockResolvedValue({ exitCode: 0, output: sandboxMocks.output });
    const readFileToBuffer = vi.fn().mockResolvedValue(Buffer.from('{"a.content":"Hi"}'));
    sandboxMocks.output.mockResolvedValue("");
    sandboxMocks.runCommand
      .mockResolvedValueOnce({ cmdId: "cmd_entries", wait })
      .mockResolvedValueOnce({ cmdId: "cmd_cleanup", wait });
    sandboxMocks.get
      .mockResolvedValueOnce({ runCommand: sandboxMocks.runCommand })
      .mockResolvedValueOnce({ readFileToBuffer })
      .mockResolvedValueOnce({ runCommand: sandboxMocks.runCommand });

    await extractSandboxEntries("sandbox_123", "records.json", {
      importSettingsPath: ".hl-import-settings.json",
    });

    expect(sandboxMocks.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        args: [
          "-lc",
          expect.stringMatching(
            /^hl entries 'records\.json' --import-settings '\.hl-import-settings\.json' > '\/tmp\/hl-entries-[0-9a-f-]+\.json'$/,
          ),
        ],
      }),
    );
  });

  it("returns exitCode and output when hl entries fails", async () => {
    const wait = vi.fn().mockResolvedValue({
      exitCode: 1,
      output: sandboxMocks.output,
    });
    const cleanupWait = vi.fn().mockResolvedValue({
      exitCode: 0,
      output: sandboxMocks.output,
    });
    sandboxMocks.output.mockResolvedValue("markdown AST parity mismatch");
    sandboxMocks.runCommand
      .mockResolvedValueOnce({
        cmdId: "cmd_entries",
        wait,
      })
      .mockResolvedValueOnce({
        cmdId: "cmd_cleanup",
        wait: cleanupWait,
      });
    sandboxMocks.get
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      })
      .mockResolvedValueOnce({
        runCommand: sandboxMocks.runCommand,
      });

    await expect(extractSandboxEntries("sandbox_123", "lang/vi-VN.json")).resolves.toEqual({
      ok: false,
      exitCode: 1,
      output: "markdown AST parity mismatch",
    });
  });

  it("documents that splitting UTF-8 bytes across chunks yields U+FFFD", () => {
    // Sandbox NDJSON log capture can deliver multi-byte UTF-8 across chunk
    // boundaries. Decoding each chunk independently replaces orphaned bytes
    // with U+FFFD — the CAT symptom for "về" → "v���".
    const eWithCircumflexGrave = Buffer.from("ề", "utf8"); // E1 BB 81
    expect(eWithCircumflexGrave).toEqual(Buffer.from([0xe1, 0xbb, 0x81]));

    const decoder = new TextDecoder("utf-8");
    const corrupted =
      decoder.decode(eWithCircumflexGrave.subarray(0, 1)) +
      decoder.decode(eWithCircumflexGrave.subarray(1));
    expect(corrupted).toBe("\uFFFD\uFFFD\uFFFD");
  });
});

describe("sandbox translation temporary config", () => {
  it("colocates reserved i18n config with sandbox files under a file bucket", () => {
    expect(sandboxI18nConfigPath).toBe(".hl-sandbox-i18n.yml");
    expect(sandboxFileBucketName).toBe("file");

    const config = buildTempConfig("source.md", "source-de-DE.md", "en-US", "de-DE", null);
    expect(config).toContain("  file:");
    expect(config).not.toContain("  email:");
    expect(config).toContain("provider: openai");
    expect(config).toContain("model: gpt-6-luna");
    expect(config).toContain('from: "source.md"');
    expect(config).toContain('to: "source-de-DE.md"');
  });

  it("augments file translation system prompt with project context, job context, and glossary", () => {
    const config = buildTempConfig(
      "source.json",
      "target.json",
      "en-US",
      "fr-FR",
      "Keep it formal.",
      {
        projectName: "Marketing Site",
        projectTranslationContext: "Use concise product-marketing copy.",
        jobContext: "Homepage launch banner.",
        glossaryTerms: [
          {
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            targetLocale: "fr-FR",
            description: "Approved product term.",
          },
        ],
      },
    );

    expect(config).toContain("system_prompt:");
    expect(config).toContain("  file:");
    expect(config).toContain("Project: Marketing Site");
    expect(config).toContain("Project translation context: Use concise product-marketing copy.");
    expect(config).toContain(
      "String description (guidance only; do not translate or use as the translation): Homepage launch banner.",
    );
    expect(config).toContain(
      "Never translate them, never repeat them, and never use them as the translation value.",
    );
    expect(config).toContain("User style instructions: Keep it formal.");
    expect(config).toContain("workspace -> espace de travail (fr-FR)");
    expect(config).toContain("Approved product term.");
  });

  it("keeps context optional for email-style sandbox translations", () => {
    const config = buildTempConfig("source.json", "target.json", "en-US", "fr-FR", null);

    expect(config).toContain("system_prompt:");
    expect(config).toContain("  file:");
    expect(config).not.toContain("Project translation context:");
    expect(config).not.toContain("Glossary terms:");
  });

  it("builds multi-locale configs with {{target}} output patterns", () => {
    expect(getOutputFilenamePattern("messages.json")).toBe("messages-{{target}}.json");

    const config = buildMultiLocaleTempConfig(
      "messages.json",
      "messages-{{target}}.json",
      "en-US",
      ["fr-FR", "de-DE"],
      null,
      {
        glossaryTerms: [
          {
            sourceTerm: "workspace",
            targetTerm: "espace de travail",
            targetLocale: "fr-FR",
          },
          {
            sourceTerm: "workspace",
            targetTerm: "Arbeitsbereich",
            targetLocale: "de-DE",
          },
        ],
      },
    );

    expect(config).toContain('- "fr-FR"');
    expect(config).toContain('- "de-DE"');
    expect(config).toContain('to: "messages-{{target}}.json"');
    expect(config).toContain("workspace -> espace de travail (fr-FR)");
    expect(config).toContain("workspace -> Arbeitsbereich (de-DE)");
  });

  it("builds multi-file multi-locale configs in one bucket", async () => {
    const { buildMultiFileMultiLocaleTempConfig } = await import("@/lib/translation/sandbox");
    const config = buildMultiFileMultiLocaleTempConfig(
      [
        { from: "work_a_messages.json", to: "work_a_messages-{{target}}.json" },
        { from: "work_b_labels.json", to: "work_b_labels-{{target}}.json" },
      ],
      "en-US",
      ["fr-FR"],
      null,
    );

    expect(config).toContain('from: "work_a_messages.json"');
    expect(config).toContain('to: "work_a_messages-{{target}}.json"');
    expect(config).toContain('from: "work_b_labels.json"');
    expect(config).toContain('to: "work_b_labels-{{target}}.json"');
    expect(config).toContain('- "fr-FR"');
    expect(config).not.toContain("import_settings");
  });

  it("names a file mapping's import filters", async () => {
    const { buildMultiLocaleTempConfig } = await import("@/lib/translation/sandbox");
    const config = buildMultiLocaleTempConfig(
      "records.json",
      "records-{{target}}.json",
      "en-US",
      ["fr-FR"],
      null,
      null,
      null,
      ".hl-import-settings.json",
    );

    expect(config).toContain(
      [
        '      - from: "records.json"',
        '        to: "records-{{target}}.json"',
        '        import_settings: ".hl-import-settings.json"',
      ].join("\n"),
    );
  });

  it("writes the organization BYOK profile when a credential is provided", () => {
    const byok = {
      provider: "gemini" as const,
      apiKey: "gem-org",
      model: "gemini-3.5-flash",
    };
    const config = buildTempConfig(
      "source.json",
      "target.json",
      "en-US",
      "fr-FR",
      null,
      null,
      byok,
    );

    expect(config).toContain("provider: gemini");
    expect(config).toContain("model: gemini-3.5-flash");
    expect(getSandboxTranslationEnv(byok)).toEqual({
      GEMINI_API_KEY: "gem-org",
    });
  });

  it("writes an ai_gateway profile and passes the Gateway key when that env var is set", () => {
    const previousKey = envMock.AI_GATEWAY_API_KEY;
    const previousBaseUrl = envMock.AI_GATEWAY_BASE_URL;
    envMock.AI_GATEWAY_API_KEY = "vck_test_key";
    envMock.AI_GATEWAY_BASE_URL = "https://ai-gateway.example.test/v1";
    try {
      const config = buildTempConfig("source.json", "target.json", "en-US", "fr-FR", null);

      expect(config).toContain("provider: ai_gateway");
      expect(config).toContain("model: openai/gpt-6-luna");
      expect(getSandboxTranslationEnv()).toEqual({
        OPENAI_API_KEY: "test-openai-api-key",
        AI_GATEWAY_API_KEY: "vck_test_key",
        AI_GATEWAY_BASE_URL: "https://ai-gateway.example.test/v1",
      });
    } finally {
      envMock.AI_GATEWAY_API_KEY = previousKey;
      envMock.AI_GATEWAY_BASE_URL = previousBaseUrl;
    }
  });
});

describe("crowdin sandbox file config", () => {
  it("maps source and translation paths for hl crowdin download commands", () => {
    expect(buildCrowdinTranslationPath("messages.json")).toBe("messages-%locale%.json");

    const config = buildCrowdinFileSandboxConfig({
      sourceFilename: "messages.json",
      includeBaseUrl: false,
    });
    expect(config).toContain("source: messages.json");
    expect(config).toContain("translation: messages-%locale%.json");
  });
});

describe("sandbox translation failure reasons", () => {
  it("maps command deadlines to a resumable timeout message", () => {
    expect(userFacingFailureReason(new SandboxCommandTimeoutError("bash", 270_000))).toBe(
      "the translation took too long to finish. Try the job again.",
    );
  });

  it("detects sandbox timeouts by class or code, not message text", () => {
    expect(isSandboxTimeoutError(new SandboxCommandTimeoutError("bash", 270_000))).toBe(true);
    expect(
      isSandboxTimeoutError(
        Object.assign(new Error("command exceeded deadline"), { code: "sandbox_timeout" }),
      ),
    ).toBe(true);
    expect(isSandboxTimeoutError(new Error("sandbox_timeout: bash exceeded 270000ms"))).toBe(false);
  });

  it("preserves glossary validation diagnostics for persisted job failures", () => {
    const diagnostics = {
      targetLocale: "fr-FR",
      failedTermCount: 1,
      failures: [
        {
          sourceTerm: "workspace",
          targetTerm: "espace de travail",
          forbidden: false,
          reason: "missing_preferred_term",
        },
      ],
    };
    const message = `glossary validation failed: ${JSON.stringify(diagnostics)}`;

    expect(userFacingFailureReason(new Error(message))).toBe(message);
  });

  it("does not claim supported formats are unsupported", () => {
    expect(
      userFacingFailureReason(new Error("translation failed for fr-FR: exitCode=1 kind=unknown"), {
        fileFormat: "markdown",
      }),
    ).toBe("translating the markdown file failed. This is usually temporary — try again.");

    expect(
      userFacingFailureReason(
        new Error("translation failed for fr-FR: exitCode=1 kind=markdown_ast_parity_mismatch"),
        {
          fileFormat: "markdown",
        },
      ),
    ).toBe(
      "markdown translation finished but the output structure no longer matched the source. Try again, or simplify complex markdown in the source file.",
    );

    expect(
      userFacingFailureReason(new Error("translation failed for fr-FR: boom"), {
        sourceExtension: ".md",
      }),
    ).toBe("translating the markdown file failed. This is usually temporary — try again.");
  });

  it("maps extract-entry parser failures to parse errors", () => {
    expect(
      userFacingFailureReason(
        new Error("failed to extract entries: exitCode=1 kind=parser_failed"),
        {
          fileFormat: "markdown",
        },
      ),
    ).toBe("the markdown file couldn't be parsed for translation.");

    expect(
      userFacingFailureReason(
        new Error("failed to extract entries: exitCode=1 kind=missing_file_extension"),
        {
          sourceExtension: ".md",
        },
      ),
    ).toBe("the markdown file couldn't be parsed for translation.");
  });

  it("maps sandbox stream closed errors to a temporary disconnect message", () => {
    expect(
      userFacingFailureReason(
        new StreamError(
          "sandbox_stream_closed",
          "Sandbox stream was closed and is not accepting commands.",
          "session_1",
        ),
      ),
    ).toBe(
      "the translation environment disconnected mid-run. This is usually temporary — try again.",
    );

    expect(userFacingFailureReason(new TypeError("terminated"))).toBe(
      "the translation environment disconnected mid-run. This is usually temporary — try again.",
    );
  });
});
