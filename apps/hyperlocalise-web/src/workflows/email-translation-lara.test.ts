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
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vite-plus/test";

const run = vi.hoisted(() => ({
  configs: [] as string[],
  entry: {} as object,
  exitCode: 0,
  unsupported: [] as string[],
  commands: [] as string[],
  credential: null as object | null,
  output: "",
}));
const steps = vi.hoisted(() => ({
  markEmailTranslationJobRunning: vi.fn(),
  markEmailTranslationJobSucceeded: vi.fn(),
  markEmailTranslationJobFailed: vi.fn(),
}));

vi.mock("workflow", () => ({ getWorkflowMetadata: vi.fn(() => ({ workflowRunId: "run_1" })) }));
vi.mock("./steps/translation-job", () => steps);
vi.mock("@/lib/env", () => ({ env: { RESEND_API_KEY: "re_test" } }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: vi.fn(async () => ({ error: null })) };
  },
}));
vi.mock("@/lib/vercel-sandbox-config", () => ({
  createConfiguredVercelSandbox: vi.fn(async () => ({ name: "sandbox_1" })),
  disposeVercelSandbox: vi.fn(),
}));
vi.mock("@vercel/sandbox", () => ({
  Sandbox: {
    get: vi.fn(async () => ({
      writeFiles: vi.fn(async (files: { content: string | Buffer }[]) => {
        run.configs.push(...files.map(({ content }) => String(content)));
      }),
      readFileToBuffer: vi.fn(async () => Buffer.from('{"hi":"Bonjour"}')),
      runCommand: vi.fn(async ({ args }: { args: string[] }) => {
        run.commands.push(args.join(" "));
        const translating = args.join(" ").includes("hl run");
        return {
          exitCode: translating ? run.exitCode : 0,
          output: async () => (translating ? run.output : ""),
        };
      }),
    })),
  },
}));
vi.mock("@/lib/translation/sandbox", () => ({
  sandboxI18nConfigPath: "i18n.yml",
  prepareSandbox: vi.fn(),
  readSandboxCliTokenUsage: vi.fn(),
  extractSandboxEntries: vi.fn(async () => ({ ok: true, entries: { hi: "Hi there" } })),
  readTranslatedFile: vi.fn(async () =>
    Buffer.from(
      JSON.stringify({
        schemaVersion: 1,
        files: [{ source: "app.json", target: "app-fr.json", locale: "fr", entries: [run.entry] }],
      }),
    ),
  ),
}));
const assertAiSwitchedOnForJob = vi.hoisted(() => vi.fn(async (_jobId: string) => {}));
vi.mock("@/lib/ai/ai-policy", () => ({ assertAiSwitchedOnForJob }));
vi.mock("@/lib/translation/sandbox-byok", () => ({
  loadSandboxByokCredentialForJob: vi.fn(async () => run.credential),
}));
vi.mock("@/lib/translation/lara-file-translation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/lara-file-translation")>()),
  unsupportedEngineLocales: vi.fn(async () => run.unsupported),
}));

import { OwnKeyEngineClient } from "@/lib/providers/machine-translation/own-key-engine-client";
import { MachineTranslationError } from "@/lib/providers/machine-translation/machine-translation-error";
import type { EmailAgentTask } from "@/lib/workflow/types";

import { emailTranslationWorkflow } from "./email-translation";

const task: EmailAgentTask = {
  kind: "translate",
  jobId: "job_1",
  requestId: "req_1",
  senderEmail: "sender@example.com",
  subject: "Translate",
  originalMessageId: "msg_1",
  inboundEmailAddress: "agent@example.com",
  inputs: {
    attachments: [
      { id: "att_1", filename: "app.json", downloadUrl: "https://example.com/app.json" },
    ] as unknown as EmailAgentTask["inputs"]["attachments"],
  },
  parameters: { translate: { sourceLocale: null, targetLocale: "fr", instructions: null } },
  replyPolicy: { type: "threaded_email" },
};

describe("an emailed file on Lara", () => {
  let detectLanguage: MockInstance<OwnKeyEngineClient["detectLanguage"]>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("LARA_ACCESS_KEY_ID", "lara-id");
    vi.stubEnv("LARA_ACCESS_KEY_SECRET", "lara-secret");
    Object.assign(run, {
      entry: { key: "hi", status: "translated", value: "Bonjour" },
      exitCode: 0,
      unsupported: [],
      credential: { managed: true, provider: "lara", engineId: "lara" },
      output: "",
      commands: [],
      configs: [],
    });
    detectLanguage = vi.spyOn(OwnKeyEngineClient.prototype, "detectLanguage");
    detectLanguage.mockResolvedValue("pt");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("reports the source characters and no tokens", async () => {
    await emailTranslationWorkflow(task);

    expect(steps.markEmailTranslationJobSucceeded).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ laraCharacters: { lara: { fr: 8 } }, tokenUsage: null }),
    );
  });

  it("sends no text to an engine when AI was switched off after the email came in", async () => {
    run.credential = { managed: false, provider: "deepl", apiKey: "deepl-key" };
    const message = "AI is switched off for this workspace.";
    assertAiSwitchedOnForJob.mockRejectedValueOnce(new Error(message));

    await expect(emailTranslationWorkflow(task)).rejects.toThrow(message);

    expect(assertAiSwitchedOnForJob).toHaveBeenCalledExactlyOnceWith("job_1");
    expect(detectLanguage).not.toHaveBeenCalled();
    expect(steps.markEmailTranslationJobFailed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ reason: message }),
    );
  });

  it("says why Lara did not translate it", async () => {
    run.entry = { key: "hi", status: "failed", error: { code: "x", reason: "model_rate_limited" } };
    run.exitCode = 1;

    await expect(emailTranslationWorkflow(task)).rejects.toThrow();

    expect(steps.markEmailTranslationJobFailed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        reason:
          "the AI provider was too busy and kept refusing requests. Try again in a few minutes.",
      }),
    );
  });

  it("counts nothing for DeepL, which bills the workspace", async () => {
    run.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };

    await emailTranslationWorkflow(task);

    const [[succeeded]] = steps.markEmailTranslationJobSucceeded.mock.calls;
    expect(succeeded.laraCharacters ?? null).toBeNull();
    expect(succeeded.tokenUsage).toBeNull();
  });

  it("asks DeepL for the language of a file whose email does not name it", async () => {
    run.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };

    await emailTranslationWorkflow(task);

    expect(detectLanguage).toHaveBeenCalledExactlyOnceWith("Hi there");
    expect(run.configs.join("\n")).toContain('source: "pt"');
  });

  it("does not ask when the email names the language, or for Lara, which finds it out", async () => {
    await emailTranslationWorkflow(task);
    expect(run.configs.join("\n")).toContain('source: "auto"');

    run.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };
    await emailTranslationWorkflow({
      ...task,
      parameters: { translate: { ...task.parameters.translate, sourceLocale: "de" } },
    });
    expect(run.configs.join("\n")).toContain('source: "de"');
    expect(detectLanguage).not.toHaveBeenCalled();
  });

  it("says so when DeepL refuses the key as it is asked for the language", async () => {
    run.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };
    detectLanguage.mockRejectedValue(new MachineTranslationError("mt_auth_failed", "refused"));

    await expect(emailTranslationWorkflow(task)).rejects.toThrow(
      "refused this workspace's API key",
    );
    expect(run.commands.some((command) => command.includes("hl run"))).toBe(false);
  });

  it("says that DeepL refused the workspace's key", async () => {
    run.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };
    run.entry = { key: "hi", status: "failed", error: { code: "x" } };
    run.exitCode = 1;
    run.output =
      'mt batch translation failed for profile "deepl" (en -> fr): mt_auth_failed: DeepL rejected the key';

    await expect(emailTranslationWorkflow(task)).rejects.toThrow();

    const [[failed]] = steps.markEmailTranslationJobFailed.mock.calls;
    expect(failed.reason).toContain("API key");
  });

  it("does not send a language Lara does not support", async () => {
    run.unsupported = ["fr"];

    await expect(emailTranslationWorkflow(task)).rejects.toThrow("doesn't support some of the");

    expect(run.commands.some((command) => command.includes("hl run"))).toBe(false);
  });
});
