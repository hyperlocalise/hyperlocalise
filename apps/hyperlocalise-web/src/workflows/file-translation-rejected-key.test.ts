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

/** What the job runs against: strings per language, and which provider refuses the key. */
const sandbox = vi.hoisted(() => ({
  source: { welcome: "Welcome", bye: "Bye" } as Record<string, string>,
  refusedBy: "openai" as string | null,
  prefilled: {} as Record<string, Record<string, string>>,
  written: {} as Record<string, Record<string, string>>,
  files: {} as Record<string, string>,
  runs: [] as string[][],
  /** `error.reason` of failed strings. Null for a CLI without it, which only prints why. */
  reason: null as string | null,
  extractError: null as string | null,
  crash: null as Error | null,
}));

const steps = vi.hoisted(() => ({
  claimTranslationJobStep: vi.fn(),
  failTranslationJobStep: vi.fn(),
  completeFileTranslationJobStep: vi.fn(),
  getProjectOrganizationStep: vi.fn(async () => "org_1"),
  recordJobEventsStep: vi.fn(),
  ensureAiFeaturesAllowedStep: vi.fn(async () => ({ ok: true })),
  getStoredFileStep: vi.fn(async () => ({
    id: "file_1",
    filename: "app.json",
    contentType: "application/json",
    sha256: "hash",
  })),
  getStoredFileContentStep: vi.fn(async () => Buffer.from(JSON.stringify(sandbox.source))),
  getRepositorySourcePathForStoredFileStep: vi.fn(async () => null),
  resolveFilePretranslationPolicyStep: vi.fn(async () => ({
    memoryThreshold: 100,
    confirmExactMatches: false,
    lockExactMatches: false,
    aiFill: true,
    strictTerminology: false,
  })),
  planFileLocaleMemoryStep: vi.fn(async () => ({ chunks: 1 })),
  prepareFileLocaleMemoryStep: vi.fn(),
  captureFileCompletionsStep: vi.fn(),
  storeOutputFileStep: vi.fn(async ({ filename }: { filename: string }) => ({
    id: `stored_${filename}`,
  })),
}));

const enqueueFollowUp = vi.hoisted(() => vi.fn(async () => ({ jobId: "job_2" })));

vi.mock("workflow", () => ({
  getWorkflowMetadata: vi.fn(() => ({ workflowRunId: "run_1" })),
  getStepMetadata: vi.fn(() => ({ attempt: 1 })),
}));
vi.mock("./steps/translation-job", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./steps/translation-job")>()),
  ...steps,
}));
vi.mock("./steps/file-translation-follow-up", () => ({
  enqueueFileTranslationFollowUpStep: enqueueFollowUp,
}));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/database/client", async () => {
  const project = { id: "proj_1", name: "App", organizationId: "org_1", translationContext: "" };
  const builder = {
    select: () => builder,
    from: () => builder,
    where: () => builder,
    limit: async () => [project],
  };
  return { db: builder, schema: await import("@/lib/database/schema") };
});
vi.mock("@/lib/job-change-events/job-writes", () => ({ updateJobs: vi.fn() }));
vi.mock("@/lib/glossary/query-glossary-terms", () => ({
  FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT: 1,
  listGlossaryTermsForProject: vi.fn(async () => []),
}));
vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceKnowledgeFlag: vi.fn(async () => false),
}));
vi.mock("@/lib/translation/generation-provenance-store", () => ({
  recordJobGenerationProvenance: vi.fn(),
}));
vi.mock("@/lib/translation/diagnostics", () => ({ logTranslatedFileDiagnostics: vi.fn() }));
vi.mock("@/lib/translation/sandbox-byok", () => ({
  loadSandboxByokCredential: vi.fn(async () => ({
    provider: "openai",
    apiKey: "sk-test",
    model: "gpt-6.2-astra",
  })),
}));

/** Answers `hl run` as the CLI does: it reuses prefills, and the rest needs the model. */
function runHl(command: string) {
  const locales = [...command.matchAll(/--locale '([^']+)'/g)].map((match) => match[1]!);
  sandbox.runs.push(locales);
  const failures: string[] = [];
  let translated = 0;
  const files = locales.map((locale) => {
    const written: Record<string, string> = {};
    const entries = Object.entries(sandbox.source).map(([key, text]) => {
      const reused = sandbox.prefilled[locale]?.[key];
      if (reused === undefined && sandbox.refusedBy) {
        failures.push(
          sandbox.reason
            ? "failure"
            : `failure target=/app-${locale}.json key=${key} reason=translation failed after 1 attempts: translate with provider "${sandbox.refusedBy}": ${sandbox.refusedBy} generate text: OpenAI API error: 401 Unauthorized: Incorrect API key provided.`,
        );
        return {
          key,
          status: "failed",
          error: {
            code: "translation_failed",
            ...(sandbox.reason ? { reason: sandbox.reason } : {}),
          },
        };
      }
      if (reused === undefined) translated += 1;
      written[key] = reused ?? `[${locale}] ${text}`;
      return { key, status: reused === undefined ? "translated" : "reused", value: written[key] };
    });
    sandbox.written[`app-${locale}.json`] = written;
    return { source: "app.json", target: `app-${locale}.json`, locale, entries };
  });
  sandbox.files[/--output-entries '([^']+)'/.exec(command)![1]!] = JSON.stringify({
    schemaVersion: 1,
    files,
  });
  sandbox.files[/--output '([^']+)'/.exec(command)![1]!] = JSON.stringify({
    deferredByLimit: 0,
    succeeded: translated,
    failed: failures.length,
  });
  return failures.length === 0
    ? { exitCode: 0, output: "" }
    : {
        exitCode: 1,
        output: [...failures, `Error: run completed with failures: ${failures.length}`].join("\n"),
      };
}

vi.mock("@/lib/translation/sandbox", () => ({
  sandboxI18nConfigPath: "i18n.yml",
  sandboxTranslationCommandTimeoutMs: 1_000,
  createTranslationSandbox: vi.fn(async () => ({ sandboxId: "sandbox_1" })),
  updateTranslationSandboxTimeout: vi.fn(),
  disposeTranslationSandbox: vi.fn(),
  prepareSandbox: vi.fn(),
  buildMultiLocaleTempConfig: vi.fn(() => ""),
  writeTempConfig: vi.fn(),
  getSandboxTranslationEnv: vi.fn(() => ({})),
  isSandboxDisconnectError: vi.fn(() => false),
  recoverTranslationSandboxSession: vi.fn(),
  readSandboxCliTokenUsage: vi.fn(async () => null),
  writeFileToSandbox: vi.fn(async (_id: string, path: string, content: Buffer) => {
    if (path === "/tmp/prefilled-by-locale.json") {
      sandbox.prefilled = JSON.parse(content.toString("utf8"));
    }
  }),
  runSandboxCommand: vi.fn(async (_id: string, _command: string, args: string[]) => {
    if (sandbox.crash) throw sandbox.crash;
    return runHl(args[1]!);
  }),
  readTranslatedFile: vi.fn(async (_id: string, path: string) =>
    Buffer.from(sandbox.files[path] ?? JSON.stringify(sandbox.written[path])),
  ),
  extractSandboxEntries: vi.fn(async (_id: string, path: string) =>
    sandbox.extractError
      ? { ok: false, exitCode: 1, output: sandbox.extractError }
      : { ok: true, entries: sandbox.written[path] ?? sandbox.source },
  ),
}));

import { fileTranslationJobWorkflow } from "./file-translation-job";

const event = { kind: "translation", jobId: "job_1", projectId: "proj_1", type: "file" } as const;
const KEY_REJECTED =
  "OpenAI refused this workspace's API key. Check or replace the key in AI engine, or pick another model, then run the job again.";

/** Fills these languages from the translation memory, so the model is not needed for them. */
function fillFromMemory(prefilledByLocale: Record<string, Record<string, string>>) {
  steps.prepareFileLocaleMemoryStep.mockImplementation(
    async ({ targetLocale }: { targetLocale: string }) => {
      const prefilled = prefilledByLocale[targetLocale] ?? {};
      return {
        prefilled,
        scoresByKey: Object.fromEntries(Object.keys(prefilled).map((key) => [key, 100])),
        matchesByKey: {},
      };
    },
  );
}

describe("a file job whose AI provider refuses the workspace's key", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(sandbox, {
      refusedBy: "openai",
      prefilled: {},
      written: {},
      files: {},
      runs: [],
      reason: null,
      extractError: null,
      crash: null,
    });
    fillFromMemory({});
    steps.claimTranslationJobStep.mockResolvedValue({
      kind: "claimed",
      job: {
        id: "job_1",
        projectId: "proj_1",
        type: "file",
        workflowRunId: "run_1",
        inputPayload: {
          sourceFileId: "file_1",
          fileFormat: "json",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
        },
      },
    });
  });

  it("runs only the languages a retry names", async () => {
    sandbox.refusedBy = null;
    await fileTranslationJobWorkflow({ ...event, targetLocales: ["de-DE"] });

    expect([...new Set(sandbox.runs.flat())]).toEqual(["de-DE"]);
    expect(steps.recordJobEventsStep).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [{ type: "job_started", payload: { targetLocales: ["de-DE"] } }],
      }),
    );
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [expect.objectContaining({ locale: "de-DE" })],
        failedLocales: [],
      }),
    );
  });

  it("names the provider and the key, and does not try again", async () => {
    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow(KEY_REJECTED);

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith({
      jobId: "job_1",
      projectId: "proj_1",
      workflowRunId: "run_1",
      code: "provider_key_rejected",
      message: KEY_REJECTED,
      failedLocales: ["fr-FR", "de-DE"],
      followUpJobId: null,
      failureCounts: { provider_key_rejected: 4 },
    });
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    expect(sandbox.runs).toEqual([["fr-FR", "de-DE"]]);
  });

  it("still delivers a language that needs nothing from the model", async () => {
    fillFromMemory({ "de-DE": { welcome: "Willkommen", bye: "Tschüss" } });

    await fileTranslationJobWorkflow(event);

    expect(steps.failTranslationJobStep).not.toHaveBeenCalled();
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [expect.objectContaining({ locale: "de-DE" })],
        failedLocales: ["fr-FR"],
        followUpJobId: null,
        code: "provider_key_rejected",
        message: KEY_REJECTED,
      }),
    );
    expect(enqueueFollowUp).not.toHaveBeenCalled();
  });

  it("keeps the general reason and the follow-up when the managed gateway refuses", async () => {
    sandbox.refusedBy = "ai_gateway";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        code: "file_translation_failed",
        message: "translating the json file failed. This is usually temporary — try again.",
        followUpJobId: "job_2",
      }),
    );
    expect(enqueueFollowUp).toHaveBeenCalledOnce();
  });

  it("reads the refusal from the CLI's reason, without its output", async () => {
    sandbox.reason = "model_auth_failed";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow(KEY_REJECTED);

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        code: "provider_key_rejected",
        message: KEY_REJECTED,
        failureCounts: { provider_key_rejected: 4 },
      }),
    );
    expect(sandbox.runs).toHaveLength(1);
  });

  it("records why the strings of each language failed", async () => {
    sandbox.reason = "model_rate_limited";
    fillFromMemory({ "de-DE": { welcome: "Willkommen" } });

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    const events = steps.recordJobEventsStep.mock.calls.flatMap(([call]) => call.events);
    expect(events.filter((recorded) => recorded.type === "locale_failed")).toEqual([
      {
        type: "locale_failed",
        locale: "fr-FR",
        payload: { cause: "model_rate_limited", failureCounts: { model_rate_limited: 2 } },
      },
      {
        type: "locale_failed",
        locale: "de-DE",
        payload: { cause: "model_rate_limited", failureCounts: { model_rate_limited: 1 } },
      },
    ]);
    const [[failed]] = steps.failTranslationJobStep.mock.calls;
    expect(failed).toMatchObject({
      code: "file_translation_failed",
      cause: "model_rate_limited",
      failureCounts: { model_rate_limited: 3 },
      message:
        "the AI provider was too busy and kept refusing requests. Try again in a few minutes.",
    });
    expect(failed).not.toHaveProperty("stage");
  });

  it("says that the source file could not be parsed", async () => {
    sandbox.extractError = "translation file parser: SECRET";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    const [[failed]] = steps.failTranslationJobStep.mock.calls;
    expect(failed).toMatchObject({ code: "file_translation_failed", cause: "parse_failed" });
    expect(failed).not.toHaveProperty("stage");
    expect(JSON.stringify(failed)).not.toContain("SECRET");
  });

  it("names the stage of a crash", async () => {
    sandbox.crash = new Error("boom");

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow("boom");

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "file_translation_failed", stage: "translate" }),
    );
  });
});
