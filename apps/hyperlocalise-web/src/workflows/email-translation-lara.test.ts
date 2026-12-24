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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const run = vi.hoisted(() => ({
  entry: {} as object,
  exitCode: 0,
  unsupported: [] as string[],
  commands: [] as string[],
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
      writeFiles: vi.fn(),
      readFileToBuffer: vi.fn(async () => Buffer.from('{"hi":"Bonjour"}')),
      runCommand: vi.fn(async ({ args }: { args: string[] }) => {
        run.commands.push(args.join(" "));
        const translating = args.join(" ").includes("hl run");
        return { exitCode: translating ? run.exitCode : 0, output: async () => "" };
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
vi.mock("@/lib/translation/sandbox-byok", () => ({
  loadSandboxByokCredentialForJob: vi.fn(async () => ({
    managed: true,
    provider: "lara",
    engineId: "lara",
  })),
}));
vi.mock("@/lib/translation/lara-file-translation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/lara-file-translation")>()),
  unsupportedLaraLocales: vi.fn(async () => run.unsupported),
}));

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
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("LARA_ACCESS_KEY_ID", "lara-id");
    vi.stubEnv("LARA_ACCESS_KEY_SECRET", "lara-secret");
    Object.assign(run, {
      entry: { key: "hi", status: "translated", value: "Bonjour" },
      exitCode: 0,
      unsupported: [],
      commands: [],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports the source characters and no tokens", async () => {
    await emailTranslationWorkflow(task);

    expect(steps.markEmailTranslationJobSucceeded).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ laraCharacters: { lara: { fr: 8 } }, tokenUsage: null }),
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

  it("does not send a language Lara does not support", async () => {
    run.unsupported = ["fr"];

    await expect(emailTranslationWorkflow(task)).rejects.toThrow("doesn't support some of the");

    expect(run.commands.some((command) => command.includes("hl run"))).toBe(false);
  });
});
