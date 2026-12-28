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
  credential: null as object | null,
  /** Languages Lara does not list. */
  unsupported: [] as string[],
  /** The only languages the provider refuses the key for. Null for all. */
  refusedLocales: null as string[] | null,
  /** Strings the CLI refuses the answer of, and answers other than the usual one. */
  invalid: [] as string[],
  answers: {} as Record<string, string>,
  /** Every string sent to the model or engine, as `locale:key`. */
  sent: [] as string[],
  /** The source is a FormatJS file, so the outputs are too. */
  writesMessages: false,
}));

const extractWithGoSvc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { extract: extractWithGoSvc } }),
}));
const getImportSettings = vi.hoisted(() => vi.fn());
vi.mock("@/lib/projects/files/source-file-import-settings", () => ({
  getRepositorySourceFileImportSettings: getImportSettings,
}));

const steps = vi.hoisted(() => ({
  claimTranslationJobStep: vi.fn(),
  failTranslationJobStep: vi.fn(),
  completeFileTranslationJobStep: vi.fn(),
  getProjectOrganizationStep: vi.fn(async () => "org_1"),
  recordJobEventsStep: vi.fn(),
  ensureAiFeaturesAllowedStep: vi.fn(async () => ({ ok: true })),
  holdLaraCreditStep: vi.fn(),
  releaseLaraCreditStep: vi.fn(),
  getStoredFileStep: vi.fn(async () => ({
    id: "file_1",
    filename: "app.json",
    contentType: "application/json",
    sha256: "hash",
  })),
  getStoredFileContentStep: vi.fn(async () => Buffer.from(JSON.stringify(sandbox.source))),
  getRepositorySourcePathForStoredFileStep: vi.fn(async (): Promise<string | null> => null),
  loadProjectTranslationsAsPrefilledEntriesStep: vi.fn(),
  persistFileProjectTranslationsStep: vi.fn(),
  applyProjectSourceTextStep: vi.fn(async ({ content }: { content: Buffer }) => content),
  getPlaceholderPatternsForStoredFileStep: vi.fn(async () => []),
  persistFileTranslationMemoryEntriesStep: vi.fn(),
  captureFileAnalysisStep: vi.fn(),
  resolveFilePretranslationPolicyStep: vi.fn(async () => ({
    memoryThreshold: 100,
    confirmExactMatches: false,
    lockExactMatches: false,
    aiFill: true,
    strictTerminology: false,
    memoryExamples: false,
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
  loadSandboxByokCredential: vi.fn(async () => sandbox.credential),
}));
vi.mock("@/lib/translation/lara-file-translation", () => ({
  unsupportedEngineLocales: vi.fn(async () => sandbox.unsupported),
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
      if (
        reused === undefined &&
        sandbox.refusedBy &&
        (sandbox.refusedLocales?.includes(locale) ?? true)
      ) {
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
      if (reused === undefined) sandbox.sent.push(`${locale}:${key}`);
      if (reused === undefined && sandbox.invalid.includes(key)) {
        failures.push("failure");
        written[key] = text;
        return { key, status: "failed", error: { code: "validation_failed" } };
      }
      if (reused === undefined) translated += 1;
      written[key] = reused ?? sandbox.answers[key] ?? `[${locale}] ${text}`;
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
  readTranslatedFile: vi.fn(async (_id: string, path: string) => {
    const written = sandbox.written[path];
    return Buffer.from(
      sandbox.files[path] ??
        JSON.stringify(
          sandbox.writesMessages
            ? Object.fromEntries(
                Object.entries(written ?? {}).map(([key, text]) => [key, { defaultMessage: text }]),
              )
            : written,
        ),
    );
  }),
  extractSandboxEntries: vi.fn(async (_id: string, path: string) =>
    sandbox.extractError
      ? { ok: false, exitCode: 1, output: sandbox.extractError }
      : { ok: true, entries: sandbox.written[path] ?? sandbox.source },
  ),
}));

import { listGlossaryTermsForProject } from "@/lib/glossary/query-glossary-terms";
import { recordJobGenerationProvenance } from "@/lib/translation/generation-provenance-store";

import { readSandboxCliTokenUsage } from "@/lib/translation/sandbox";
import { loadSandboxByokCredential } from "@/lib/translation/sandbox-byok";
import { translationModelGroupsMetadata } from "@/lib/translation/translation-model-choice";

import { defaultRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import type { ExcelImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";
import { readPptxEntries } from "@/lib/translation/ooxml/pptx-deck";
import { loadXlsxWorkbook, readXlsxEntries } from "@/lib/translation/xlsx/xlsx-workbook";
import {
  buildXlsxFixture,
  cellLayoutXlsxFixture,
  withXlsxHeadersFooters,
} from "@/lib/translation/xlsx/xlsx-workbook.fixture";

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
    credential: { provider: "openai", apiKey: "sk-test", model: "gpt-6.2-astra" },
    unsupported: [],
    refusedLocales: null,
    invalid: [],
    answers: {},
    sent: [],
    source: { welcome: "Welcome", bye: "Bye" },
    writesMessages: false,
  });
  fillFromMemory({});
  steps.holdLaraCreditStep.mockResolvedValue({ ok: true, holdId: null });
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

describe("a file job whose AI provider refuses the workspace's key", () => {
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
        message: "translating the json file failed. This is usually temporary. Try again.",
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

describe("a file job on Lara", () => {
  beforeEach(() => {
    sandbox.credential = { managed: true, provider: "lara", engineId: "lara" };
    sandbox.refusedBy = null;
  });

  it("holds credit for the strings each language still needs, and releases it at the end", async () => {
    steps.holdLaraCreditStep.mockResolvedValue({ ok: true, holdId: "hold_1" });
    fillFromMemory({ "de-DE": { welcome: "Willkommen" } });

    await fileTranslationJobWorkflow(event);

    // French needs "Welcome" and "Bye", German only "Bye".
    expect(steps.holdLaraCreditStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ jobId: "job_1", workflowRunId: "run_1", characters: 13 }),
    );
    expect(steps.releaseLaraCreditStep).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org_1",
      holdId: "hold_1",
    });
    expect(steps.releaseLaraCreditStep.mock.invocationCallOrder[0]).toBeGreaterThan(
      steps.completeFileTranslationJobStep.mock.invocationCallOrder[0]!,
    );
  });

  it("releases the held credit after a crash", async () => {
    steps.holdLaraCreditStep.mockResolvedValue({ ok: true, holdId: "hold_1" });
    sandbox.crash = new Error("boom");

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow("boom");

    expect(steps.releaseLaraCreditStep).toHaveBeenCalledOnce();
  });

  it("translates nothing and plans no follow-up when the credit does not cover the job", async () => {
    steps.holdLaraCreditStep.mockResolvedValue({
      ok: false,
      error: { code: "ai_credit_too_low", message: "Not enough credit" },
    });

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow("Not enough credit");

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        code: "ai_credit_too_low",
        message: "Not enough credit",
        followUpJobId: null,
      }),
    );
    expect(sandbox.runs).toEqual([]);
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    expect(steps.releaseLaraCreditStep).not.toHaveBeenCalled();
  });

  const storedFile = (locale: string) => sandbox.written[`app-${locale}.json`];

  it("reports the source characters of each language and records what Lara was given", async () => {
    fillFromMemory({ "de-DE": { welcome: "Willkommen" } });

    await fileTranslationJobWorkflow(event);

    // "Welcome" is 7 characters and "Bye" is 3. German has "Welcome" from the memory.
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        laraCharacters: { lara: { "fr-FR": 10, "de-DE": 3 } },
        tokenUsage: [],
        failedLocales: [],
      }),
    );
    expect(sandbox.runs).toHaveLength(1);
    expect(recordJobGenerationProvenance).toHaveBeenCalledWith(
      "job_1",
      expect.objectContaining({
        model: { provider: "lara", model: "lara", credentialSource: "gateway" },
        glossaries: [],
        customInstructions: false,
      }),
    );
  });

  it("delivers the file with the source text of a rejected string, and never sends it again", async () => {
    sandbox.invalid = ["bye"];

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent.toSorted()).toEqual([
      "de-DE:bye",
      "de-DE:welcome",
      "fr-FR:bye",
      "fr-FR:welcome",
    ]);
    expect(storedFile("fr-FR")).toEqual({ welcome: "[fr-FR] Welcome", bye: "Bye" });
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [
          expect.objectContaining({ locale: "fr-FR" }),
          expect.objectContaining({ locale: "de-DE" }),
        ],
        laraCharacters: { lara: { "fr-FR": 7, "de-DE": 7 } },
        failedLocales: ["fr-FR", "de-DE"],
        followUpJobId: null,
        cause: "validation_failed",
        failureCounts: { validation_failed: 2 },
      }),
    );
    expect(enqueueFollowUp).not.toHaveBeenCalled();
  });

  it("fails without another request when every string is rejected", async () => {
    sandbox.invalid = ["welcome", "bye"];

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(sandbox.sent).toHaveLength(4);
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    const [[failed]] = steps.failTranslationJobStep.mock.calls;
    expect(failed).toMatchObject({
      cause: "validation_failed",
      failureCounts: { validation_failed: 4 },
    });
    expect(failed.laraCharacters).toBeUndefined();
  });

  it("keeps an answer that misses a glossary term instead of asking again", async () => {
    vi.mocked(listGlossaryTermsForProject).mockResolvedValueOnce([
      { sourceTerm: "Bye", targetTerm: "Salut", targetLocale: "fr-FR", forbidden: false },
    ] as never);

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent).toHaveLength(4);
    expect(storedFile("fr-FR")).toEqual({ welcome: "[fr-FR] Welcome", bye: "[fr-FR] Bye" });
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        laraCharacters: { lara: { "fr-FR": 10, "de-DE": 10 } },
        failedLocales: [],
      }),
    );
  });

  it("writes the file again when a strict project holds a string back", async () => {
    steps.resolveFilePretranslationPolicyStep.mockResolvedValueOnce({
      memoryThreshold: 100,
      confirmExactMatches: false,
      lockExactMatches: false,
      aiFill: true,
      strictTerminology: true,
      memoryExamples: false,
    });
    vi.mocked(listGlossaryTermsForProject).mockResolvedValueOnce([
      { sourceTerm: "Bye", targetTerm: "Salut", targetLocale: "fr-FR", forbidden: false },
    ] as never);

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent).toHaveLength(4);
    expect(storedFile("fr-FR")).toEqual({ welcome: "[fr-FR] Welcome", bye: "Bye" });
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ laraCharacters: { lara: { "fr-FR": 7, "de-DE": 10 } } }),
    );
  });

  it("stops at once when Lara refuses our key", async () => {
    const alert = vi.spyOn(console, "error");
    sandbox.refusedBy = "lara";
    sandbox.reason = "model_auth_failed";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(sandbox.runs).toHaveLength(1);
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith("file_translation.lara_key_rejected", expect.anything());
    const [[failed]] = steps.failTranslationJobStep.mock.calls;
    expect(failed).toMatchObject({ code: "file_translation_failed", cause: "model_auth_failed" });
    expect(failed.message).toContain("This is a problem on our side.");
  });

  it("still starts a follow-up when Lara is over its limit", async () => {
    sandbox.refusedBy = "lara";
    sandbox.reason = "model_rate_limited";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ cause: "model_rate_limited", followUpJobId: "job_2" }),
    );
  });

  it("does not send a language Lara does not support", async () => {
    sandbox.unsupported = ["de-DE"];

    await fileTranslationJobWorkflow(event);

    expect(sandbox.runs).toEqual([["fr-FR"]]);
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [expect.objectContaining({ locale: "fr-FR" })],
        failedLocales: ["de-DE"],
        cause: "model_language_unsupported",
        laraCharacters: { lara: { "fr-FR": 10 } },
      }),
    );
  });
});

describe("a file job on DeepL with the workspace's key", () => {
  beforeEach(() => {
    sandbox.credential = { managed: false, provider: "deepl", apiKey: "key:fx" };
    sandbox.refusedBy = null;
  });

  it("holds and counts nothing of ours, and records who was paid", async () => {
    await fileTranslationJobWorkflow(event);

    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ laraCharacters: undefined, tokenUsage: [], failedLocales: [] }),
    );
    expect(recordJobGenerationProvenance).toHaveBeenCalledWith(
      "job_1",
      expect.objectContaining({
        model: { provider: "deepl", model: "deepl", credentialSource: "byok" },
        glossaries: [],
        customInstructions: false,
      }),
    );
  });

  it("does not ask again for a rejected string", async () => {
    sandbox.invalid = ["bye"];

    await fileTranslationJobWorkflow(event);

    expect(sandbox.runs).toHaveLength(1);
  });

  it("names DeepL and the key when it refuses the key", async () => {
    sandbox.refusedBy = "deepl";
    sandbox.reason = "model_auth_failed";

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(sandbox.runs).toHaveLength(1);
    expect(enqueueFollowUp).not.toHaveBeenCalled();
    const [[failed]] = steps.failTranslationJobStep.mock.calls;
    expect(failed.code).toBe("provider_key_rejected");
    expect(failed.message).toContain("DeepL refused this workspace's API key.");
  });
});

describe("what a file job tells Reports and its page", () => {
  const REPOSITORY_PATH = "locales/app.json";

  /** The project has the file, with these translations of it. */
  function projectHas(prefilledByLocale: Record<string, Record<string, string>>) {
    steps.getRepositorySourcePathForStoredFileStep.mockResolvedValueOnce(REPOSITORY_PATH);
    steps.loadProjectTranslationsAsPrefilledEntriesStep.mockImplementation(
      async ({ targetLocale }: { targetLocale: string }) => {
        const prefilled = prefilledByLocale[targetLocale] ?? {};
        return {
          prefilled,
          retryKeys: [],
          approvedKeys: [],
          truncated: false,
          loadedKeyCount: Object.keys(prefilled).length,
          maxKeyCount: 1_000,
        };
      },
    );
  }

  /** The strings Reports counts as the job's finished work, as `locale:key`. */
  const captured = () =>
    steps.captureFileCompletionsStep.mock.calls
      .flatMap(([input]) =>
        Object.keys(input.targetEntries).map((key) => `${input.targetLocale}:${key}`),
      )
      .sort();
  const events = (type: string) =>
    steps.recordJobEventsStep.mock.calls
      .flatMap(([input]) => input.events)
      .filter((event) => event.type === type);

  beforeEach(() => {
    sandbox.refusedBy = null;
    steps.persistFileProjectTranslationsStep.mockImplementation(
      async ({ targetEntries }: { targetEntries: Record<string, string> }) => ({
        matchedKeyCount: Object.keys(targetEntries).length,
        unsavedKeys: [],
      }),
    );
  });

  it("counts neither the project's own translations nor strings the project kept", async () => {
    projectHas({ "fr-FR": { welcome: "Bienvenue" } });
    steps.persistFileProjectTranslationsStep.mockImplementation(
      async ({ targetLocale }: { targetLocale: string }) => ({
        matchedKeyCount: 2,
        unsavedKeys: targetLocale === "de-DE" ? ["bye"] : [],
      }),
    );

    await fileTranslationJobWorkflow(event);

    const saved = steps.prepareFileLocaleMemoryStep.mock.calls.map(
      ([{ targetLocale, savedKeys }]) => [targetLocale, savedKeys],
    );
    expect(Object.fromEntries(saved)).toEqual({ "fr-FR": ["welcome"], "de-DE": [] });
    expect(captured()).toEqual(["de-DE:welcome", "fr-FR:bye"]);
    expect(steps.captureFileAnalysisStep).not.toHaveBeenCalled();
  });

  it("counts every string of a file the project does not have", async () => {
    await fileTranslationJobWorkflow(event);

    expect(captured()).toEqual(["de-DE:bye", "de-DE:welcome", "fr-FR:bye", "fr-FR:welcome"]);
  });

  it("counts a project translation that broke the glossary as the job's work", async () => {
    projectHas({ "fr-FR": { welcome: "Bienvenue", bye: "Adieu" } });
    sandbox.answers = { bye: "Salut" };
    steps.resolveFilePretranslationPolicyStep.mockResolvedValueOnce({
      memoryThreshold: 100,
      confirmExactMatches: false,
      lockExactMatches: false,
      aiFill: true,
      strictTerminology: true,
      memoryExamples: false,
    });
    vi.mocked(listGlossaryTermsForProject).mockResolvedValueOnce([
      { sourceTerm: "Bye", targetTerm: "Salut", targetLocale: "fr-FR", forbidden: false },
    ] as never);

    await fileTranslationJobWorkflow(event);

    expect(steps.captureFileAnalysisStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ targetLocale: "fr-FR", sourceEntries: { bye: "Bye" } }),
    );
    expect(captured()).toEqual(["de-DE:bye", "de-DE:welcome", "fr-FR:bye"]);
  });

  it("says how many strings are left for people with AI fill off", async () => {
    fillFromMemory({ "fr-FR": { welcome: "Bienvenue" } });
    steps.resolveFilePretranslationPolicyStep.mockResolvedValueOnce({
      memoryThreshold: 100,
      confirmExactMatches: false,
      lockExactMatches: false,
      aiFill: false,
      strictTerminology: false,
      memoryExamples: false,
    });

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent).toEqual([]);
    expect(events("locale_completed")).toEqual([
      expect.objectContaining({
        locale: "fr-FR",
        payload: expect.objectContaining({ heldCount: 1 }),
      }),
      expect.objectContaining({
        locale: "de-DE",
        payload: expect.objectContaining({ heldCount: 2 }),
      }),
    ]);
    // French had its one translation when the job started, but the string left for people is news.
    expect(events("locale_progress")).toEqual([
      expect.objectContaining({
        locale: "fr-FR",
        payload: { translatedCount: 1, totalCount: 2, heldCount: 1 },
      }),
      expect.objectContaining({
        locale: "de-DE",
        payload: { translatedCount: 0, totalCount: 2, heldCount: 2 },
      }),
    ]);
    expect(captured()).toEqual(["fr-FR:welcome"]);
  });

  it("leaves the count out when nothing is left for people", async () => {
    await fileTranslationJobWorkflow(event);

    const outcomes = [...events("locale_completed"), ...events("locale_progress")];
    expect(outcomes.length).toBeGreaterThan(0);
    for (const { payload } of outcomes) expect(payload).not.toHaveProperty("heldCount");
  });
});

describe("a file job whose languages use different models", () => {
  const luna = { source: "managed", provider: "openai", id: "gpt-6-luna" } as const;
  const claude = { source: "byok", provider: "anthropic", id: "claude-sonnet-4-6" } as const;
  const lara = { source: "managed", provider: "lara", id: "lara" } as const;

  function pin(groups: Parameters<typeof translationModelGroupsMetadata>[0]) {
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
          metadata: translationModelGroupsMetadata(groups, luna),
        },
      },
    });
  }

  beforeEach(() => {
    sandbox.refusedBy = null;
    vi.mocked(loadSandboxByokCredential).mockImplementation(async (_organizationId, model) =>
      model?.provider === "lara"
        ? { managed: true, provider: "lara", engineId: "lara" }
        : model?.provider === "anthropic"
          ? { provider: "anthropic", apiKey: "sk-ant", model: model.id }
          : { managed: true, provider: "openai", apiKey: "gateway", model: "gpt-6-luna" },
    );
    vi.mocked(readSandboxCliTokenUsage).mockResolvedValue({
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
    });
  });

  afterEach(() => {
    vi.mocked(loadSandboxByokCredential).mockImplementation(
      async () => sandbox.credential as never,
    );
    vi.mocked(readSandboxCliTokenUsage).mockResolvedValue(null);
  });

  it("runs each model on its languages and bills each one's tokens apart", async () => {
    pin([
      { model: luna, locales: ["fr-FR"] },
      { model: claude, locales: ["de-DE"] },
    ]);

    await fileTranslationJobWorkflow(event);

    expect(sandbox.runs).toContainEqual(["fr-FR"]);
    expect(sandbox.runs).toContainEqual(["de-DE"]);
    expect(sandbox.runs).not.toContainEqual(["fr-FR", "de-DE"]);
    const [[completed]] = steps.completeFileTranslationJobStep.mock.calls;
    expect(completed.outputFiles.map(({ locale }: { locale: string }) => locale).sort()).toEqual([
      "de-DE",
      "fr-FR",
    ]);
    expect(completed.failedLocales).toEqual([]);
    expect(completed.tokenUsage).toHaveLength(2);
    expect(completed.tokenUsage).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ modelId: "openai/gpt-6-luna", credentialSource: "gateway" }),
        expect.objectContaining({
          modelId: "anthropic/claude-sonnet-4.6",
          credentialSource: "byok",
        }),
      ]),
    );
    expect(recordJobGenerationProvenance).toHaveBeenCalledWith(
      "job_1",
      expect.objectContaining({
        languageModels: [
          expect.objectContaining({ provider: "openai", locales: ["fr-FR"] }),
          expect.objectContaining({ provider: "anthropic", locales: ["de-DE"] }),
        ],
      }),
    );
  });

  it("holds Lara credit only for the languages on Lara", async () => {
    pin([
      { model: luna, locales: ["fr-FR"] },
      { model: lara, locales: ["de-DE"] },
    ]);

    await fileTranslationJobWorkflow(event);

    // "Welcome" and "Bye", for German alone.
    const held = steps.holdLaraCreditStep.mock.calls
      .map(([call]) => call)
      .filter(({ model }) => model?.provider === "lara");
    expect(held).toEqual([expect.objectContaining({ characters: 10 })]);
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ laraCharacters: { lara: { "de-DE": 10 } }, failedLocales: [] }),
    );
  });

  it("delivers the other model's languages when one key is refused", async () => {
    pin([
      { model: luna, locales: ["fr-FR"] },
      { model: claude, locales: ["de-DE"] },
    ]);
    sandbox.refusedBy = "anthropic";
    sandbox.refusedLocales = ["de-DE"];

    await fileTranslationJobWorkflow(event);

    expect(steps.failTranslationJobStep).not.toHaveBeenCalled();
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [expect.objectContaining({ locale: "fr-FR" })],
        failedLocales: ["de-DE"],
        code: "provider_key_rejected",
      }),
    );
  });
});

describe("a job of a workbook with import settings the released CLI does not know", () => {
  const strings = {
    "Pricing!A1": "Plan",
    "Pricing!B1": "Price",
    "Pricing!A2": "Starter",
    "Pricing!C4": "Billed yearly",
    "Pricing!header:left": "Price list",
  };

  async function setUp(
    excel: ExcelImportSettings,
    targetLocales = ["de-DE"],
    file?: { template: Buffer<ArrayBuffer>; strings: Record<string, string> },
  ) {
    const template =
      file?.template ??
      Buffer.from(
        await withXlsxHeadersFooters(cellLayoutXlsxFixture(), {
          oddHeader: '&L&"Arial,Bold"Price list&R&P',
        }),
      );
    const source = file?.strings ?? strings;
    Object.assign(sandbox, { refusedBy: null, source, writesMessages: true });
    extractWithGoSvc.mockResolvedValue(source);
    getImportSettings.mockResolvedValue({
      importSettings: { ...defaultRepositorySourceFileImportSettings(), excel },
    });
    steps.getStoredFileStep.mockResolvedValueOnce({
      id: "file_1",
      filename: "app.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      sha256: "hash",
    });
    steps.getStoredFileContentStep.mockResolvedValueOnce(template);
    steps.applyProjectSourceTextStep.mockResolvedValueOnce(template);
    steps.getRepositorySourcePathForStoredFileStep.mockResolvedValueOnce("copy/app.xlsx");
    steps.claimTranslationJobStep.mockResolvedValue({
      kind: "claimed",
      job: {
        id: "job_1",
        projectId: "proj_1",
        type: "file",
        workflowRunId: "run_1",
        inputPayload: {
          sourceFileId: "file_1",
          fileFormat: "xlsx",
          sourceLocale: "en-US",
          targetLocales,
        },
      },
    });
  }

  it("leaves a skipped sheet as it is in the file", async () => {
    const book = Buffer.from(
      buildXlsxFixture([
        { name: "Pricing", cells: { A1: "Plan" } },
        { name: "Notes", cells: { A1: "Ask Ana first" } },
      ]),
    );
    await setUp({ columns: {}, skippedSheets: ["Notes"] }, ["de-DE"], {
      template: book,
      strings: { "Pricing!A1": "Plan" },
    });

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent).toEqual(["de-DE:Pricing!A1"]);
    const stored = steps.storeOutputFileStep.mock.calls[0]![0] as unknown as { content: Buffer };
    const workbook = await loadXlsxWorkbook(stored.content);
    if (!workbook.ok) throw new Error(workbook.error.code);
    expect(
      readXlsxEntries(workbook.value, "en-US", "de-DE").map(({ key, text }) => [key, text]),
    ).toEqual([
      ["Pricing!A1", "[de-DE] Plan"],
      ["Notes!A1", "Ask Ana first"],
    ]);
  });

  it("translates page headers with the cells and writes both into the workbook", async () => {
    await setUp({ columns: {}, headersFooters: true });

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent.toSorted()).toEqual(
      Object.keys(strings)
        .map((key) => `de-DE:${key}`)
        .toSorted(),
    );
    expect(steps.persistFileProjectTranslationsStep).toHaveBeenCalled();
    const stored = steps.storeOutputFileStep.mock.calls[0]![0] as unknown as {
      filename: string;
      content: Buffer;
    };
    expect(stored.filename).toMatch(/\.xlsx$/);
    const headersFooters = { headersFooters: true };
    const workbook = await loadXlsxWorkbook(stored.content, headersFooters);
    if (!workbook.ok) throw new Error(workbook.error.code);
    expect(
      Object.fromEntries(
        readXlsxEntries(workbook.value, "en-US", "de-DE", headersFooters).map((entry) => [
          entry.key,
          entry.text,
        ]),
      ),
    ).toEqual(
      Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, `[de-DE] ${text}`])),
    );
  });

  /** A sheet with no header row and a column for French only. */
  const frenchColumnOnly: ExcelImportSettings = {
    firstLineContainsHeader: false,
    columns: { source: 0, targets: { fr: 3 } },
    headersFooters: true,
  };

  it("translates nothing into a language that has no column, and says so", async () => {
    await setUp(frenchColumnOnly);

    await expect(fileTranslationJobWorkflow(event)).rejects.toThrow();

    expect(sandbox.runs).toEqual([]);
    expect(steps.failTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: expect.stringContaining("de-DE") }),
    );
  });

  it("still finishes the languages that have a column", async () => {
    await setUp(frenchColumnOnly, ["fr-FR", "de-DE"]);

    await fileTranslationJobWorkflow(event);

    expect(sandbox.runs).toEqual([["fr-FR"]]);
    expect(steps.completeFileTranslationJobStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outputFiles: [expect.objectContaining({ locale: "fr-FR" })],
        failedLocales: ["de-DE"],
        code: "excel_target_column_missing",
      }),
    );
  });
});

describe("a job of a deck whose picture descriptions are translated", () => {
  it("translates them with the text and writes both into the deck", async () => {
    const template = Buffer.from(await ooxmlFixture("pptx-alt-text"));
    const texts = async (content: Uint8Array) => {
      const entries = await readPptxEntries(content, { altText: true });
      if (!entries.ok) throw new Error(entries.error.code);
      return Object.fromEntries(entries.value.map(({ key, text }) => [key, text]));
    };
    const strings = await texts(template);
    expect(Object.keys(strings).some((key) => key.includes("#alt:"))).toBe(true);
    Object.assign(sandbox, { refusedBy: null, source: strings, writesMessages: true });
    extractWithGoSvc.mockResolvedValue(strings);
    getImportSettings.mockResolvedValue({
      importSettings: {
        ...defaultRepositorySourceFileImportSettings(),
        office: { altText: true },
      },
    });
    steps.getStoredFileStep.mockResolvedValueOnce({
      id: "file_1",
      filename: "app.pptx",
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      sha256: "hash",
    });
    steps.getStoredFileContentStep.mockResolvedValueOnce(template);
    steps.applyProjectSourceTextStep.mockResolvedValueOnce(template);
    steps.getRepositorySourcePathForStoredFileStep.mockResolvedValueOnce("decks/app.pptx");
    steps.claimTranslationJobStep.mockResolvedValue({
      kind: "claimed",
      job: {
        id: "job_1",
        projectId: "proj_1",
        type: "file",
        workflowRunId: "run_1",
        inputPayload: {
          sourceFileId: "file_1",
          fileFormat: "pptx",
          sourceLocale: "en-US",
          targetLocales: ["de-DE"],
        },
      },
    });

    await fileTranslationJobWorkflow(event);

    expect(sandbox.sent.toSorted()).toEqual(
      Object.keys(strings)
        .map((key) => `de-DE:${key}`)
        .toSorted(),
    );
    const stored = steps.storeOutputFileStep.mock.calls[0]![0] as unknown as {
      filename: string;
      content: Buffer;
    };
    expect(stored.filename).toMatch(/\.pptx$/);
    expect(await texts(stored.content)).toEqual(
      Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, `[de-DE] ${text}`])),
    );
  });
});
