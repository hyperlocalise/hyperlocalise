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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { ok } from "@/lib/primitives/result/results";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  type PretranslationOverride,
} from "@/lib/projects/pretranslation-policy";

const mocks = vi.hoisted(() => ({
  translateStringJob: vi.fn(),
  completeAndTrackBillableUsage: vi.fn(),
  trackAiCreditUsageInAutumn: vi.fn(),
  captureAnalysis: vi.fn(async (_input: unknown) => undefined),
  recordCompletions: vi.fn(async (_input: unknown) => undefined),
  captureJobStatus: vi.fn(async (_input: unknown) => undefined),
  recordJobGenerationProvenance: vi.fn(async () => null),
  enqueueAgentTranslationActivities: vi.fn(async (_input: unknown) => []),
  validateSegment: vi.fn(),
  reuseFileTranslationMemoryEntries: vi.fn(),
  acceptsImages: true,
  engine: "llm" as "llm" | "machine_translation",
  glossaryTerms: [] as Array<{
    sourceTerm: string;
    targetTerm: string;
    targetLocale: string;
    forbidden: boolean;
  }>,
}));

vi.mock("@/lib/translation/generation", async (importOriginal) => ({
  StringTranslationOutputError: (
    await importOriginal<typeof import("@/lib/translation/generation")>()
  ).StringTranslationOutputError,
  OrganizationModelResolver: class {
    async resolve() {
      return {
        ok: true,
        engine: mocks.engine,
        project: { name: "Shop", translationContext: "" },
        modelId: "openai/gpt-5",
        credentialSource: "gateway",
        acceptsImages: mocks.acceptsImages,
        translateStringJob: mocks.translateStringJob,
      };
    }
  },
}));
vi.mock("@/lib/translation/context", () => ({
  TranslationContextBuilder: class {
    async build(_projectId: string, jobInput: { targetLocales: string[] }) {
      return {
        ok: true,
        use: { guidelines: { documents: [] } },
        context: {
          glossaryTerms: mocks.glossaryTerms,
          translationMemoryMatches: [],
          toStringTranslationInput: () => ({ jobInput }),
        },
      };
    }
  },
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: mocks.validateSegment } }),
}));
vi.mock("@/lib/reporting/capture", () => ({
  captureAnalysis: mocks.captureAnalysis,
  recordCompletions: mocks.recordCompletions,
  captureJobStatus: mocks.captureJobStatus,
}));
vi.mock("@/lib/activity-log/file-segment-events", () => ({
  enqueueAgentTranslationActivities: mocks.enqueueAgentTranslationActivities,
}));
vi.mock("@/lib/translation/file-memory", () => ({
  reuseFileTranslationMemoryEntries: mocks.reuseFileTranslationMemoryEntries,
}));
vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceKnowledgeFlag: async () => true,
  resolveWorkspaceTranslateVisualContextFlag: async () => false,
}));
vi.mock("@/lib/translation/generation-provenance-store", () => ({
  recordModelGenerationProvenance: mocks.recordJobGenerationProvenance,
}));
vi.mock("@/lib/billing/usage-control", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/usage-control")>()),
  completeAndTrackBillableUsage: mocks.completeAndTrackBillableUsage,
  trackAiCreditUsageInAutumn: mocks.trackAiCreditUsageInAutumn,
}));

import { StringTranslationOutputError } from "@/lib/translation/generation";
import { MachineTranslationStringError } from "@/lib/translation/machine-translation-string-engine";

import {
  countKeyJobCharacters,
  captureKeyTranslationAnalysis,
  chargeFailedKeyTranslationRun,
  completeKeyTranslationJob,
  isShortUiString,
  joinStringContext,
  MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH,
  planKeyTranslationJob,
  translateKeyBatch,
} from "./key-translation-job";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  mocks.validateSegment.mockResolvedValue({ checks: [] });
  mocks.reuseFileTranslationMemoryEntries.mockResolvedValue({
    prefilled: {},
    matchesByKey: {},
    scoresByKey: {},
  });
});

afterEach(async () => {
  mocks.acceptsImages = true;
  mocks.engine = "llm";
  mocks.translateStringJob.mockReset();
  mocks.completeAndTrackBillableUsage.mockReset();
  mocks.trackAiCreditUsageInAutumn.mockReset();
  mocks.captureAnalysis.mockClear();
  mocks.recordCompletions.mockClear();
  mocks.captureJobStatus.mockClear();
  mocks.recordJobGenerationProvenance.mockReset();
  mocks.validateSegment.mockReset();
  mocks.reuseFileTranslationMemoryEntries.mockReset();
  mocks.enqueueAgentTranslationActivities.mockClear();
  mocks.glossaryTerms.length = 0;
  await projectFixture.cleanup();
});

type KeySpec = {
  key: string;
  sourceText?: string;
  isHidden?: boolean;
  translations?: Record<
    string,
    { text: string; status: "approved" | "draft" | "needs_review" | "rejected" }
  >;
  lockedIn?: string[];
};

async function createJob(
  specs: KeySpec[],
  overwriteUnapproved = false,
  /** The file's own patterns; null uses the project's. */
  placeholderPatterns: string[] | null = null,
  pretranslation?: PretranslationOverride,
) {
  const { organization, project } = await projectFixture.createStoredProjectFixture();
  const [sourceFile] = await db
    .insert(schema.repositorySourceFiles)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "en.json",
      placeholderPatterns,
    })
    .returning({ id: schema.repositorySourceFiles.id });
  const keyRows = await db
    .insert(schema.projectTranslationKeys)
    .values(
      specs.map((spec) => ({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile!.id,
        key: spec.key,
        sourceText: spec.sourceText ?? `Text ${spec.key}`,
        normalizedSourceText: (spec.sourceText ?? `Text ${spec.key}`).toLowerCase(),
        isHidden: spec.isHidden ?? false,
      })),
    )
    .returning({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key });
  const ids = Object.fromEntries(keyRows.map((row) => [row.key, row.id]));

  for (const spec of specs) {
    for (const [locale, translation] of Object.entries(spec.translations ?? {})) {
      await db.insert(schema.projectTranslations).values({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: ids[spec.key]!,
        targetLocale: locale,
        text: translation.text,
        status: translation.status,
      });
    }
    for (const locale of spec.lockedIn ?? []) {
      await db.insert(schema.projectContentEditorSegmentLocks).values({
        organizationId: organization.id,
        projectId: project.id,
        targetLocale: locale,
        externalStringId: ids[spec.key]!,
      });
    }
  }

  const jobId = `job_${randomUUID()}`;
  await db.insert(schema.jobs).values({
    id: jobId,
    organizationId: organization.id,
    projectId: project.id,
    kind: "translation",
    status: "running",
    workflowRunId: "run_1",
    inputPayload: {
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      ...(overwriteUnapproved ? { overwriteUnapproved: true } : {}),
      ...(pretranslation ? { pretranslation } : {}),
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId, type: "keys" });
  await db
    .insert(schema.translationJobKeys)
    .values(keyRows.map((row) => ({ jobId, translationKeyId: row.id })));

  return { jobId, organizationId: organization.id, projectId: project.id, ids };
}

async function readTranslation(translationKeyId: string, targetLocale: string) {
  const [row] = await db
    .select({
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      origin: schema.projectTranslations.origin,
      sourceJobId: schema.projectTranslations.sourceJobId,
    })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, translationKeyId),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    );
  return row;
}

function sorted(items: Array<{ translationKeyId: string; targetLocales: string[] }>) {
  return [...items].sort((a, b) => a.translationKeyId.localeCompare(b.translationKeyId));
}

describe("joinStringContext", () => {
  it("puts the string's note before the repository context", () => {
    expect(joinStringContext(" Button label ", "Pay button on checkout.")).toBe(
      "Button label\n\nWhere this string is used in the product:\nPay button on checkout.",
    );
    expect(joinStringContext(null, "Pay button on checkout.")).toBe(
      "Where this string is used in the product:\nPay button on checkout.",
    );
    expect(joinStringContext("  ", undefined)).toBeNull();
  });

  it("cuts long repository context so prompts stay small", () => {
    const joined = joinStringContext(null, "x".repeat(MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH + 500));
    expect(joined).toBe(
      `Where this string is used in the product:\n${"x".repeat(MAX_REPOSITORY_CONTEXT_PROMPT_LENGTH)}…`,
    );
  });
});

describe("planKeyTranslationJob", () => {
  const specs: KeySpec[] = [
    { key: "empty" },
    { key: "unapproved", translations: { "fr-FR": { text: "Bonjour", status: "needs_review" } } },
    { key: "approved", translations: { "fr-FR": { text: "Salut", status: "approved" } } },
    { key: "blank", translations: { "fr-FR": { text: " ", status: "draft" } } },
    { key: "hidden", isHidden: true },
    { key: "locked", lockedIn: ["fr-FR"] },
  ];

  it("plans missing translations only, never approved, locked or hidden ones", async () => {
    const { jobId, projectId, ids } = await createJob(specs);

    const plan = await planKeyTranslationJob({ jobId, projectId });

    expect(plan?.stringCount).toBe(5);
    expect(plan?.overwriteUnapproved).toBe(false);
    expect(plan?.knowledgeMemoryEnabled).toBe(true);
    expect(sorted(plan!.items)).toEqual(
      sorted([
        { translationKeyId: ids.empty!, targetLocales: ["fr-FR", "de-DE"] },
        { translationKeyId: ids.unapproved!, targetLocales: ["de-DE"] },
        { translationKeyId: ids.approved!, targetLocales: ["de-DE"] },
        { translationKeyId: ids.blank!, targetLocales: ["fr-FR", "de-DE"] },
        { translationKeyId: ids.locked!, targetLocales: ["de-DE"] },
      ]),
    );
  });

  it("also plans translations that are not approved when asked to replace them", async () => {
    const { jobId, projectId, ids } = await createJob(specs, true);

    const plan = await planKeyTranslationJob({ jobId, projectId });

    expect(plan!.items.find((item) => item.translationKeyId === ids.unapproved)).toEqual({
      translationKeyId: ids.unapproved,
      targetLocales: ["fr-FR", "de-DE"],
    });
    expect(
      plan!.items.find((item) => item.translationKeyId === ids.approved)?.targetLocales,
    ).toEqual(["de-DE"]);
  });

  it("plans rejected translations again only for a job that takes them as untranslated", async () => {
    const { jobId, projectId, ids } = await createJob([
      { key: "rejected", translations: { "fr-FR": { text: "Non", status: "rejected" } } },
      { key: "draft", translations: { "fr-FR": { text: "Brouillon", status: "draft" } } },
    ]);
    const plannedFor = async (key: string) =>
      (await planKeyTranslationJob({ jobId, projectId }))!.items.find(
        (item) => item.translationKeyId === ids[key],
      )?.targetLocales;

    expect(await plannedFor("rejected")).toEqual(["de-DE"]);
    await db
      .update(schema.jobs)
      .set({
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE"],
          replaceRejected: true,
        },
      })
      .where(eq(schema.jobs.id, jobId));
    expect(await plannedFor("rejected")).toEqual(["fr-FR", "de-DE"]);
    expect(await plannedFor("draft")).toEqual(["de-DE"]);
  });

  it("plans a Needs review copy of a multi-word source again, but not a one-word copy", async () => {
    const { jobId, projectId, ids } = await createJob([
      { key: "copy", translations: { "fr-FR": { text: "Text copy", status: "needs_review" } } },
      {
        key: "brand",
        sourceText: "Lumora",
        translations: { "fr-FR": { text: "Lumora", status: "needs_review" } },
      },
      {
        key: "name",
        sourceText: "{first} {last}",
        translations: { "fr-FR": { text: "{first} {last}", status: "needs_review" } },
      },
    ]);

    const plan = await planKeyTranslationJob({ jobId, projectId });

    expect(sorted(plan!.items)).toEqual(
      sorted([
        { translationKeyId: ids.copy!, targetLocales: ["fr-FR", "de-DE"] },
        { translationKeyId: ids.brand!, targetLocales: ["de-DE"] },
        { translationKeyId: ids.name!, targetLocales: ["de-DE"] },
      ]),
    );
  });
});

describe("translateKeyBatch", () => {
  it("saves machine translations for review, keeps work done meanwhile, and adds up tokens", async () => {
    const { jobId, organizationId, projectId, ids } = await createJob([
      { key: "a" },
      { key: "b" },
      { key: "c" },
    ]);
    const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15, modelId: "openai/gpt-5" };
    mocks.translateStringJob.mockImplementation(
      async (input: { jobInput: { translationKeyId: string; targetLocales: string[] } }) => {
        const keyId = input.jobInput.translationKeyId;
        if (keyId === ids.c) throw new Error("model timed out");
        if (keyId === ids.b) {
          // Someone types the French translation while the model is answering.
          await db.insert(schema.projectTranslations).values({
            organizationId,
            projectId,
            translationKeyId: keyId,
            targetLocale: "fr-FR",
            text: "Typed by hand",
            status: "draft",
          });
        }
        return {
          translations: input.jobInput.targetLocales.map((locale) => ({
            locale,
            text: `${locale} ${keyId}`,
          })),
          tokenUsage: usage,
        };
      },
    );

    const plan = await planKeyTranslationJob({ jobId, projectId });
    const result = await translateKeyBatch({
      jobId,
      workflowRunId: "run_1",
      plannedAt: plan!.plannedAt,
      projectId,
      organizationId,
      sourceLocale: "en-US",
      overwriteUnapproved: false,
      knowledgeMemoryEnabled: false,
      recordProvenance: true,
      items: [ids.a!, ids.b!, ids.c!].map((translationKeyId) => ({
        translationKeyId,
        targetLocales: ["fr-FR", "de-DE"],
      })),
    });

    expect(result.translated).toEqual({ "fr-FR": 1, "de-DE": 2 });
    expect(result.failed).toEqual({ "fr-FR": 1, "de-DE": 1 });
    expect(result.tokenUsage).toMatchObject({ inputTokens: 20, outputTokens: 10, totalTokens: 30 });
    await expect(readTranslation(ids.a!, "fr-FR")).resolves.toEqual({
      text: `fr-FR ${ids.a}`,
      status: "needs_review",
      origin: "machine",
      sourceJobId: jobId,
    });
    await expect(readTranslation(ids.b!, "fr-FR")).resolves.toMatchObject({
      text: "Typed by hand",
      status: "draft",
    });
    await expect(readTranslation(ids.c!, "fr-FR")).resolves.toBeUndefined();
    // The job's own checks are kept on the revision it wrote, for the string's QA history.
    const [revision] = await db
      .select({ qaCheck: schema.projectTranslationRevisions.qaCheck })
      .from(schema.projectTranslationRevisions)
      .where(
        and(
          eq(schema.projectTranslationRevisions.translationKeyId, ids.a!),
          eq(schema.projectTranslationRevisions.targetLocale, "fr-FR"),
        ),
      );
    expect(revision?.qaCheck).toEqual({
      version: 1,
      checkedBy: "job",
      trigger: "translation_job",
      modes: [],
      failed: [],
      overridden: false,
    });
    expect(mocks.recordJobGenerationProvenance).toHaveBeenCalledTimes(1);
    // The activity log names the agent's model and job for each language it wrote.
    const logged = mocks.enqueueAgentTranslationActivities.mock.calls.map(([call]) => call);
    expect(logged).toHaveLength(2);
    expect(logged).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          jobId,
          modelId: "openai/gpt-5",
          segmentId: ids.a,
          sourcePath: "en.json",
          translations: expect.arrayContaining([
            { change: "added", targetLocale: "fr-FR" },
            { change: "added", targetLocale: "de-DE" },
          ]),
        }),
        expect.objectContaining({
          segmentId: ids.b,
          translations: [{ change: "added", targetLocale: "de-DE" }],
        }),
      ]),
    );
    // Reports gets the saved strings as the AI's finished work, by language.
    const finished: Record<string, Record<string, string>> = {};
    for (const [call] of mocks.recordCompletions.mock.calls) {
      const input = call as { targetLocale: string; sourceEntries: Record<string, string> };
      finished[input.targetLocale] = { ...finished[input.targetLocale], ...input.sourceEntries };
    }
    expect(finished).toEqual({
      "fr-FR": { [ids.a!]: "Text a" },
      "de-DE": { [ids.a!]: "Text a", [ids.b!]: "Text b" },
    });
    expect(mocks.recordCompletions).toHaveBeenCalledWith(
      expect.objectContaining({ jobId, provenance: "automated", source: "ai" }),
    );
  });

  it("records the planned strings for Reports in each language they need", async () => {
    const { jobId, organizationId, projectId, ids } = await createJob([{ key: "a" }, { key: "b" }]);

    await captureKeyTranslationAnalysis({
      jobId,
      projectId,
      organizationId,
      sourceLocale: "en-US",
      items: [
        { translationKeyId: ids.a!, targetLocales: ["fr-FR", "de-DE"] },
        { translationKeyId: ids.b!, targetLocales: ["de-DE"] },
      ],
    });

    const analysed = Object.fromEntries(
      mocks.captureAnalysis.mock.calls.map(([call]) => {
        const input = call as { targetLocale: string; sourceEntries: Record<string, string> };
        return [input.targetLocale, input.sourceEntries];
      }),
    );
    expect(analysed).toEqual({
      "fr-FR": { [ids.a!]: "Text a" },
      "de-DE": { [ids.a!]: "Text a", [ids.b!]: "Text b" },
    });
  });
});

describe("key jobs and the project's pre-translation settings", () => {
  async function readLockedLocales(translationKeyId: string) {
    const rows = await db
      .select({ targetLocale: schema.projectContentEditorSegmentLocks.targetLocale })
      .from(schema.projectContentEditorSegmentLocks)
      .where(eq(schema.projectContentEditorSegmentLocks.externalStringId, translationKeyId));
    return rows.map((row) => row.targetLocale).sort();
  }

  function memoryFor(byLocale: Record<string, Record<string, { text: string; score: number }>>) {
    mocks.reuseFileTranslationMemoryEntries.mockImplementation(
      async (input: { targetLocale: string }) => {
        const matches = byLocale[input.targetLocale] ?? {};
        return {
          prefilled: Object.fromEntries(
            Object.entries(matches).map(([key, match]) => [key, match.text]),
          ),
          matchesByKey: {},
          scoresByKey: Object.fromEntries(
            Object.entries(matches).map(([key, match]) => [key, match.score]),
          ),
        };
      },
    );
  }

  function echoModel(usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 }) {
    mocks.translateStringJob.mockImplementation(
      async (input: { jobInput: { translationKeyId: string; targetLocales: string[] } }) => ({
        translations: input.jobInput.targetLocales.map((locale) => ({
          locale,
          text: `${locale} model`,
        })),
        tokenUsage: { ...usage, modelId: "openai/gpt-5" },
      }),
    );
  }

  async function runBatch(
    job: Awaited<ReturnType<typeof createJob>>,
    keyIds: string[],
    fuzzyMatches?: Parameters<typeof translateKeyBatch>[0]["fuzzyMatches"],
  ) {
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    return translateKeyBatch({
      jobId: job.jobId,
      workflowRunId: "run_1",
      plannedAt: plan!.plannedAt,
      projectId: job.projectId,
      organizationId: job.organizationId,
      sourceLocale: "en-US",
      overwriteUnapproved: false,
      replaceRejected: plan!.replaceRejected,
      knowledgeMemoryEnabled: false,
      strictTerminology: plan!.strictTerminology,
      pretranslation: plan!.pretranslation,
      fuzzyMatches,
      recordProvenance: false,
      items: plan!.items.filter((item) => keyIds.includes(item.translationKeyId)),
    });
  }

  it("hands the job's fuzzy matches to the memory lookup by source text", async () => {
    const job = await createJob([{ key: "fuzzy" }, { key: "none" }], false, [], {
      memoryThreshold: 80,
    });
    const { ids } = job;
    memoryFor({});
    echoModel();
    const match = { score: 85, normalizedText: "text fuzzy" };
    const [fuzzyKey] = await db
      .select({ sourceText: schema.projectTranslationKeys.sourceText })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.id, ids.fuzzy!));

    await runBatch(job, [ids.fuzzy!, ids.none!], {
      "fr-FR": { [ids.fuzzy!]: { ...match, sourceText: fuzzyKey!.sourceText } },
    });

    const call = mocks.reuseFileTranslationMemoryEntries.mock.calls.find(
      ([input]) => input.targetLocale === "fr-FR",
    )![0];
    expect(call.fuzzyMatches).toEqual(new Map([[call.sourceEntries[ids.fuzzy!], match]]));
  });

  it("drops a fuzzy match scored for a source text the string no longer has", async () => {
    const job = await createJob([{ key: "changed" }], false, [], { memoryThreshold: 80 });
    const { ids } = job;
    memoryFor({});
    echoModel();
    const match = { score: 85, normalizedText: "save file", sourceText: "Save file" };
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Delete file" })
      .where(eq(schema.projectTranslationKeys.id, ids.changed!));

    await runBatch(job, [ids.changed!], { "fr-FR": { [ids.changed!]: match } });

    const call = mocks.reuseFileTranslationMemoryEntries.mock.calls.find(
      ([input]) => input.targetLocale === "fr-FR",
    )![0];
    expect(call.sourceEntries[ids.changed!]).toBe("Delete file");
    expect(call.fuzzyMatches).toEqual(new Map());
  });

  it("plans with the project's settings and the job's changes on top", async () => {
    const job = await createJob([{ key: "a" }], false, [], { memoryThreshold: 80 });
    await db
      .update(schema.projects)
      .set({
        pretranslationMemoryThreshold: 90,
        pretranslationConfirmExactMatches: true,
        pretranslationLockExactMatches: true,
        pretranslationAiFill: false,
      })
      .where(eq(schema.projects.id, job.projectId));

    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });

    expect(plan?.pretranslation).toEqual({
      ...DEFAULT_PRETRANSLATION_POLICY,
      memoryThreshold: 80,
      confirmExactMatches: true,
      lockExactMatches: true,
      aiFill: false,
    });
  });

  it("fills strings from memory first, confirms and locks exact matches, and translates the rest", async () => {
    const job = await createJob([{ key: "exact" }, { key: "fuzzy" }, { key: "none" }], false, [], {
      memoryThreshold: 80,
      confirmExactMatches: true,
      lockExactMatches: true,
    });
    const { ids } = job;
    memoryFor({
      "fr-FR": {
        [ids.exact!]: { text: "Exact FR", score: 100 },
        [ids.fuzzy!]: { text: "Fuzzy FR", score: 85 },
      },
    });
    echoModel();

    const result = await runBatch(job, [ids.exact!, ids.fuzzy!, ids.none!]);

    expect(mocks.reuseFileTranslationMemoryEntries).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "fr-FR", memoryThreshold: 80 }),
    );
    await expect(readTranslation(ids.exact!, "fr-FR")).resolves.toMatchObject({
      text: "Exact FR",
      status: "approved",
      sourceJobId: job.jobId,
    });
    await expect(readTranslation(ids.fuzzy!, "fr-FR")).resolves.toMatchObject({
      text: "Fuzzy FR",
      status: "needs_review",
    });
    await expect(readTranslation(ids.none!, "fr-FR")).resolves.toMatchObject({
      text: "fr-FR model",
      status: "needs_review",
    });
    expect(await readLockedLocales(ids.exact!)).toEqual(["fr-FR"]);
    expect(await readLockedLocales(ids.fuzzy!)).toEqual([]);
    // The model is asked only for the languages the memory left.
    const asked = Object.fromEntries(
      mocks.translateStringJob.mock.calls.map(([call]) => {
        const input = call as { jobInput: { translationKeyId: string; targetLocales: string[] } };
        return [input.jobInput.translationKeyId, input.jobInput.targetLocales];
      }),
    );
    expect(asked).toEqual({
      [ids.exact!]: ["de-DE"],
      [ids.fuzzy!]: ["de-DE"],
      [ids.none!]: ["fr-FR", "de-DE"],
    });
    expect(result.translated).toEqual({ "fr-FR": 3, "de-DE": 3 });
    expect(result.memory).toEqual({ "fr-FR": 2 });
    // The editor filters by the scores of the matches.
    const kept = await db
      .select()
      .from(schema.translationJobKeyInputs)
      .where(
        and(
          eq(schema.translationJobKeyInputs.jobId, job.jobId),
          eq(schema.translationJobKeyInputs.targetLocale, "fr-FR"),
        ),
      );
    expect(
      Object.fromEntries(kept.map(({ translationKeyId, input }) => [translationKeyId, input])),
    ).toEqual({
      [ids.exact!]: { memoryMatchScore: 100 },
      [ids.fuzzy!]: { memoryMatchScore: 85 },
      [ids.none!]: expect.not.objectContaining({ memoryMatchScore: expect.anything() }),
    });
    // Reports tells the memory's work from the model's.
    const memoryWork = mocks.recordCompletions.mock.calls
      .map(([call]) => call as { targetLocale: string; source: string; sourceEntries: object })
      .filter((call) => call.source === "memory");
    expect(memoryWork.map((call) => Object.keys(call.sourceEntries)[0]).sort()).toEqual(
      [ids.exact!, ids.fuzzy!].sort(),
    );
    // The activity log shows the confirmed match as approved, with no model.
    expect(mocks.enqueueAgentTranslationActivities).toHaveBeenCalledWith(
      expect.objectContaining({ segmentId: ids.exact, modelId: null, nextStatus: "approved" }),
    );
  });

  it("leaves an exact match that replaces a rejected text for review, unlocked", async () => {
    const pretranslation = { confirmExactMatches: true, lockExactMatches: true };
    const job = await createJob(
      [
        { key: "rejected", translations: { "fr-FR": { text: "Non", status: "rejected" } } },
        { key: "empty" },
      ],
      false,
      [],
      pretranslation,
    );
    await db
      .update(schema.jobs)
      .set({
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
          replaceRejected: true,
          pretranslation,
        },
      })
      .where(eq(schema.jobs.id, job.jobId));
    const { ids } = job;
    memoryFor({
      "fr-FR": {
        [ids.rejected!]: { text: "Oui", score: 100 },
        [ids.empty!]: { text: "Vide", score: 100 },
      },
    });
    echoModel();

    await runBatch(job, [ids.rejected!, ids.empty!]);

    await expect(readTranslation(ids.rejected!, "fr-FR")).resolves.toMatchObject({
      text: "Oui",
      status: "needs_review",
    });
    expect(await readLockedLocales(ids.rejected!)).toEqual([]);
    expect(mocks.enqueueAgentTranslationActivities).toHaveBeenCalledWith(
      expect.objectContaining({ segmentId: ids.rejected, nextStatus: "needs_review" }),
    );
    await expect(readTranslation(ids.empty!, "fr-FR")).resolves.toMatchObject({
      status: "approved",
    });
    expect(await readLockedLocales(ids.empty!)).toEqual(["fr-FR"]);
  });

  it("confirms in-context matches, keeps fuzzy ones for review, and labels memory fills as memory", async () => {
    const job = await createJob(
      [{ key: "close.button" }, { key: "fuzzy" }, { key: "none" }],
      false,
      [],
      {
        memoryThreshold: 80,
        confirmExactMatches: true,
      },
    );
    const { ids } = job;
    memoryFor({
      "fr-FR": {
        [ids["close.button"]!]: { text: "Fermer", score: 101 },
        [ids.fuzzy!]: { text: "Fuzzy FR", score: 99 },
      },
    });
    echoModel();

    await runBatch(job, [ids["close.button"]!, ids.fuzzy!, ids.none!]);

    // Each string is looked up with its key and context note, for in-context matches.
    const call = mocks.reuseFileTranslationMemoryEntries.mock.calls.find(
      ([input]) => input.targetLocale === "fr-FR",
    )![0];
    expect(call.sourceContexts?.[ids["close.button"]!]).toEqual({
      segmentKey: "close.button",
      context: null,
    });
    await expect(readTranslation(ids["close.button"]!, "fr-FR")).resolves.toMatchObject({
      text: "Fermer",
      status: "approved",
      origin: "memory",
    });
    // A 99% match is fuzzy: filled for review, never confirmed.
    await expect(readTranslation(ids.fuzzy!, "fr-FR")).resolves.toMatchObject({
      text: "Fuzzy FR",
      status: "needs_review",
      origin: "memory",
    });
    await expect(readTranslation(ids.none!, "fr-FR")).resolves.toMatchObject({
      status: "needs_review",
      origin: "machine",
    });
  });

  it.each([
    ["counts the characters each language needs beyond exact memory matches", true, 3 * 2 + 4],
    ["counts nothing when AI fill is off", false, 0],
  ])("%s", async (_name, aiFill, expected) => {
    const job = await createJob(
      [
        { key: "none", sourceText: "Two" },
        { key: "exact", sourceText: "Four" },
      ],
      false,
      [],
      { aiFill },
    );
    memoryFor({ "fr-FR": { [job.ids.exact!]: { text: "Quatre", score: 100 } } });
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });

    await expect(
      countKeyJobCharacters({
        organizationId: job.organizationId,
        jobId: job.jobId,
        projectId: job.projectId,
        sourceLocale: "en-US",
        pretranslation: plan!.pretranslation,
        items: plan!.items,
      }),
    ).resolves.toBe(expected);
  });

  it("leaves what the memory did not fill for people when AI fill is off", async () => {
    const job = await createJob([{ key: "hit" }, { key: "miss" }], false, [], { aiFill: false });
    const { ids } = job;
    memoryFor({ "fr-FR": { [ids.hit!]: { text: "Hit FR", score: 100 } } });

    const result = await runBatch(job, [ids.hit!, ids.miss!]);

    expect(mocks.translateStringJob).not.toHaveBeenCalled();
    await expect(readTranslation(ids.hit!, "fr-FR")).resolves.toMatchObject({
      text: "Hit FR",
      status: "needs_review",
    });
    await expect(readTranslation(ids.miss!, "fr-FR")).resolves.toBeUndefined();
    expect(result).toMatchObject({
      translated: { "fr-FR": 1 },
      memory: { "fr-FR": 1 },
      failed: {},
      tokenUsage: null,
    });
  });

  it("sends a memory match that breaks a custom placeholder to the model instead", async () => {
    const job = await createJob([{ key: "amount", sourceText: "Pay ⟦AMOUNT1⟧ now" }], false, [
      "⟦[A-Z]+\\d+⟧",
    ]);
    const { ids } = job;
    memoryFor({ "fr-FR": { [ids.amount!]: { text: "Payez maintenant", score: 100 } } });
    mocks.translateStringJob.mockImplementation(
      async (input: { jobInput: { targetLocales: string[] } }) => ({
        translations: input.jobInput.targetLocales.map((locale) => ({
          locale,
          text: `${locale} ⟦AMOUNT1⟧`,
        })),
        tokenUsage: { inputTokens: 1, outputTokens: 1, totalTokens: 2, modelId: "openai/gpt-5" },
      }),
    );

    const result = await runBatch(job, [ids.amount!]);

    await expect(readTranslation(ids.amount!, "fr-FR")).resolves.toMatchObject({
      text: "fr-FR ⟦AMOUNT1⟧",
    });
    expect(result.memory).toBeUndefined();
  });
});

describe("translateKeyBatch when things change mid-run", () => {
  function batchInput(
    job: Awaited<ReturnType<typeof createJob>>,
    plannedAt: string,
    keyIds: string[],
    overwriteUnapproved = false,
  ) {
    return {
      jobId: job.jobId,
      workflowRunId: "run_1",
      plannedAt,
      projectId: job.projectId,
      organizationId: job.organizationId,
      sourceLocale: "en-US",
      overwriteUnapproved,
      knowledgeMemoryEnabled: false,
      recordProvenance: false,
      items: keyIds.map((translationKeyId) => ({ translationKeyId, targetLocales: ["fr-FR"] })),
    };
  }

  it("keeps an edit made after the plan even when replacing unapproved translations", async () => {
    const job = await createJob(
      [
        {
          key: "a",
          translations: { "fr-FR": { text: "Old machine text", status: "needs_review" } },
        },
      ],
      true,
    );
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    expect(plan!.items).toEqual([
      { translationKeyId: job.ids.a, targetLocales: ["fr-FR", "de-DE"] },
    ]);
    mocks.translateStringJob.mockImplementation(async () => {
      await db
        .update(schema.projectTranslations)
        .set({ text: "Edited by a reviewer", updatedAt: new Date(Date.now() + 1_000) })
        .where(eq(schema.projectTranslations.translationKeyId, job.ids.a!));
      return { translations: [{ locale: "fr-FR", text: "Nouveau" }] };
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!], true));

    expect(result.translated).toEqual({});
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({
      text: "Edited by a reviewer",
    });
  });

  async function editSource(translationKeyId: string, sourceText: string) {
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText, normalizedSourceText: sourceText.toLowerCase() })
      .where(eq(schema.projectTranslationKeys.id, translationKeyId));
  }

  it("drops a model answer for an empty target when the source changes mid-run", async () => {
    const job = await createJob([{ key: "a", sourceText: "Save" }, { key: "b" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockImplementation(
      async (input: { jobInput: { translationKeyId: string } }) => {
        if (input.jobInput.translationKeyId === job.ids.a) {
          await editSource(job.ids.a!, "Save and close");
        }
        return { translations: [{ locale: "fr-FR", text: "Enregistrer" }] };
      },
    );

    const result = await translateKeyBatch(
      batchInput(job, plan!.plannedAt, [job.ids.a!, job.ids.b!]),
    );

    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
    await expect(readTranslation(job.ids.b!, "fr-FR")).resolves.toMatchObject({
      text: "Enregistrer",
    });
    expect(result).toMatchObject({
      translated: { "fr-FR": 1 },
      stale: { "fr-FR": 1 },
      failed: {},
    });
    expect(mocks.recordCompletions).toHaveBeenCalledOnce();
  });

  it("neither approves nor locks an exact memory match once the source changes mid-run", async () => {
    const job = await createJob([{ key: "a", sourceText: "Save" }], false, [], {
      confirmExactMatches: true,
      lockExactMatches: true,
      aiFill: false,
    });
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.reuseFileTranslationMemoryEntries.mockImplementation(async () => {
      await editSource(job.ids.a!, "Save draft");
      return {
        prefilled: { [job.ids.a!]: "Enregistrer" },
        matchesByKey: {},
        scoresByKey: { [job.ids.a!]: 100 },
      };
    });

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, [job.ids.a!]),
      pretranslation: plan!.pretranslation,
    });

    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
    const locks = await db
      .select({ id: schema.projectContentEditorSegmentLocks.id })
      .from(schema.projectContentEditorSegmentLocks)
      .where(eq(schema.projectContentEditorSegmentLocks.externalStringId, job.ids.a!));
    expect(locks).toEqual([]);
    expect(result).toMatchObject({ translated: {}, stale: { "fr-FR": 1 }, failed: {} });
    expect(result.memory).toBeUndefined();
  });

  it("stops without calling the model or writing once the job is cancelled", async () => {
    const job = await createJob([{ key: "a" }, { key: "b" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockImplementation(async () => {
      await db
        .update(schema.jobs)
        .set({ status: "cancelled", workflowRunId: null })
        .where(eq(schema.jobs.id, job.jobId));
      return { translations: [{ locale: "fr-FR", text: "Bonjour" }] };
    });

    const first = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));
    expect(first.stopped).toBe(true);
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();

    mocks.translateStringJob.mockClear();
    const second = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.b!]));
    expect(second.stopped).toBe(true);
    expect(mocks.translateStringJob).not.toHaveBeenCalled();
  });

  function tooLong(usage: { inputTokens: number; outputTokens: number; totalTokens: number }) {
    return new StringTranslationOutputError(
      "translation for locale de-DE exceeds maxLength",
      usage,
      [{ locale: "fr-FR", text: "Bonjour" }],
      new Map([["de-DE", '"Ein viel zu langer Text" is 24 characters; it must be at most 10.']]),
    );
  }

  it("sends the bound screenshot with short strings only, on the retry too", async () => {
    const job = await createJob([
      { key: "save", sourceText: "Save" },
      { key: "home", sourceText: "Home" },
      { key: "long", sourceText: "Your changes are saved when you leave this page" },
    ]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const visual = {
      data: new Uint8Array([1, 2, 3]),
      mediaType: "image/png" as const,
      screenshotId: "shot_1",
      marker: { left: 10, top: 80, width: 20, height: 5 },
      figmaFrame: null,
    };
    const loadVisualContext = vi.fn(async (request: { translationKeyIds: readonly string[] }) => {
      // "Home" has no screenshot that could be read.
      return new Map(
        request.translationKeyIds.filter((id) => id === job.ids.save).map((id) => [id, visual]),
      );
    });
    const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };
    mocks.translateStringJob
      .mockImplementation(async (request: { jobInput: { targetLocales: string[] } }) => ({
        translations: request.jobInput.targetLocales.map((locale) => ({ locale, text: "Ok" })),
        tokenUsage: usage,
      }))
      .mockRejectedValueOnce(tooLong(usage));

    await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, []),
      items: [job.ids.save!, job.ids.home!, job.ids.long!].map((translationKeyId) => ({
        translationKeyId,
        targetLocales: ["fr-FR", "de-DE"],
      })),
      visualContextEnabled: async () => true,
      loadVisualContext,
    });

    expect(loadVisualContext).toHaveBeenCalledTimes(1);
    expect([...loadVisualContext.mock.calls[0]![0].translationKeyIds].sort()).toEqual(
      [job.ids.save!, job.ids.home!].sort(),
    );
    const calls = mocks.translateStringJob.mock.calls.map(
      ([call]) => call as { jobInput: { translationKeyId: string }; visualContext: unknown },
    );
    const sent = (id: string) =>
      calls.filter((call) => call.jobInput.translationKeyId === id).map((c) => c.visualContext);
    expect(sent(job.ids.save!).length).toBeGreaterThanOrEqual(1);
    expect(sent(job.ids.home!).length).toBeGreaterThanOrEqual(1);
    expect(sent(job.ids.save!).every((value) => value === visual)).toBe(true);
    expect(sent(job.ids.home!).every((value) => value === null)).toBe(true);
    expect(sent(job.ids.long!).every((value) => value === null)).toBe(true);
    // One answer came back in part and its string was retried with what it was first sent.
    expect(calls.length).toBe(4);
  });

  it("sends no screenshot when the workspace has it off", async () => {
    const job = await createJob([{ key: "save", sourceText: "Save" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const loadVisualContext = vi.fn(async () => new Map());
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Enregistrer" }],
      tokenUsage: null,
    });

    await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, [job.ids.save!]),
      visualContextEnabled: async () => false,
      loadVisualContext,
    });

    expect(loadVisualContext).not.toHaveBeenCalled();
    expect(mocks.translateStringJob.mock.calls[0]![0]).toMatchObject({ visualContext: null });
  });

  it("sends no screenshot to a workspace model that takes no images", async () => {
    mocks.acceptsImages = false;
    const job = await createJob([{ key: "save", sourceText: "Save" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const loadVisualContext = vi.fn(async () => new Map());
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Enregistrer" }],
      tokenUsage: null,
    });

    await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, [job.ids.save!]),
      visualContextEnabled: async () => true,
      loadVisualContext,
    });

    expect(loadVisualContext).not.toHaveBeenCalled();
    expect(mocks.translateStringJob.mock.calls[0]![0]).toMatchObject({ visualContext: null });
  });

  it("retries on text alone when the call with a screenshot fails", async () => {
    const job = await createJob([{ key: "save", sourceText: "Save" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const visual = {
      data: new Uint8Array([1, 2, 3]),
      mediaType: "image/png" as const,
      screenshotId: "shot_1",
      marker: { left: 10, top: 80, width: 20, height: 5 },
      figmaFrame: null,
    };
    mocks.translateStringJob
      .mockRejectedValueOnce(new Error("model does not support image input"))
      .mockResolvedValueOnce({
        translations: [{ locale: "fr-FR", text: "Enregistrer" }],
        tokenUsage: null,
      });

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, [job.ids.save!]),
      visualContextEnabled: async () => true,
      loadVisualContext: async () => new Map([[job.ids.save!, visual]]),
    });

    const sent = mocks.translateStringJob.mock.calls.map(
      ([call]) => (call as { visualContext: unknown }).visualContext,
    );
    expect(sent).toEqual([visual, null]);
    expect(result.translated["fr-FR"]).toBe(1);
    expect(result.failed["fr-FR"]).toBeUndefined();
  });

  it("never asks Lara again, and counts the characters it saved once", async () => {
    mocks.engine = "machine_translation";
    const job = await createJob([{ key: "a" }, { key: "b" }], true);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockImplementation(
      async ({ jobInput }: { jobInput: { translationKeyId: string } }) => {
        if (jobInput.translationKeyId === job.ids.b) {
          throw new MachineTranslationStringError([
            { locale: "fr-FR", cause: "model_rate_limited" },
            { locale: "de-DE", cause: "model_language_unsupported" },
          ]);
        }
        return {
          translations: [
            { locale: "fr-FR", text: "Bonjour" },
            { locale: "de-DE", text: "Kaputt" },
          ],
          laraCharacters: { lara: { "fr-FR": 12, "de-DE": 12 } },
        };
      },
    );
    mocks.validateSegment.mockImplementation(async (body: { targetLocale: string }) => ({
      checks:
        body.targetLocale === "de-DE" ? [{ id: "icu", status: "fail", message: "broken" }] : [],
    }));
    const input = {
      ...batchInput(job, plan!.plannedAt, []),
      overwriteUnapproved: true,
      items: [job.ids.a!, job.ids.b!].map((translationKeyId) => ({
        translationKeyId,
        targetLocales: ["fr-FR", "de-DE"],
      })),
    };

    const result = await translateKeyBatch(input);

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      translated: { "fr-FR": 1 },
      failed: { "fr-FR": 1, "de-DE": 2 },
      failureCounts: {
        "fr-FR": { model_rate_limited: 1 },
        "de-DE": { validation_failed: 1, model_language_unsupported: 1 },
      },
      tokenUsage: null,
      laraCharacters: { lara: { "fr-FR": 12 } },
    });

    // A repeated step saves the string again without counting it again.
    const repeated = await translateKeyBatch(input);
    expect(repeated.translated).toEqual({ "fr-FR": 1 });
    expect(repeated.laraCharacters).toBeUndefined();
  });

  it("keeps the usable languages of a partly unusable answer and retries the rest once", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };
    mocks.translateStringJob.mockRejectedValueOnce(tooLong(usage)).mockResolvedValueOnce({
      translations: [{ locale: "de-DE", text: "Kurz" }],
      tokenUsage: usage,
    });

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, []),
      items: [{ translationKeyId: job.ids.a!, targetLocales: ["fr-FR", "de-DE"] }],
    });

    expect(result.translated).toEqual({ "fr-FR": 1, "de-DE": 1 });
    expect(result.failed).toEqual({});
    expect(result.tokenUsage).toMatchObject({ totalTokens: 30 });
    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    const retry = mocks.translateStringJob.mock.calls[1]![0] as {
      jobInput: { targetLocales: string[]; context: string };
    };
    expect(retry.jobInput.targetLocales).toEqual(["de-DE"]);
    expect(retry.jobInput.context).toBe(
      [
        "Your previous translation was rejected. Translate again and fix these problems:",
        '- de-DE: "Ein viel zu langer Text" is 24 characters; it must be at most 10.',
      ].join("\n"),
    );
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({ text: "Bonjour" });
    await expect(readTranslation(job.ids.a!, "de-DE")).resolves.toMatchObject({ text: "Kurz" });
  });

  it("counts a language as failed when the retry is unusable too, and charges both calls", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };
    mocks.translateStringJob.mockRejectedValue(tooLong(usage));

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, []),
      items: [{ translationKeyId: job.ids.a!, targetLocales: ["fr-FR", "de-DE"] }],
    });

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result.translated).toEqual({ "fr-FR": 1 });
    expect(result.failed).toEqual({ "de-DE": 1 });
    expect(result.failureCounts).toEqual({ "de-DE": { answer_rejected: 1 } });
    expect(result.tokenUsage).toMatchObject({ totalTokens: 30 });
  });

  it("retries a copy of the source once and saves the second answer", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Text a" }] })
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Texte a" }] });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    const retry = mocks.translateStringJob.mock.calls[1]![0] as { jobInput: { context: string } };
    expect(retry.jobInput.context).toContain(
      "- fr-FR: The translation is a copy of the source text.",
    );
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({ text: "Texte a" });
  });

  it("doesn't save a copy of the source that comes back twice", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Text a" }],
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result.translated).toEqual({});
    expect(result.failed).toEqual({ "fr-FR": 1 });
    expect(warn).toHaveBeenCalledWith(
      "[key-translation-job] answer rejected on the last attempt",
      expect.objectContaining({ locale: "fr-FR", reason: "copy_of_source" }),
    );
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it("retries a translation that breaks the glossary or a placeholder, with the problems", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.glossaryTerms.push({
      sourceTerm: "Text",
      targetTerm: "Texte",
      targetLocale: "fr-FR",
      forbidden: false,
    });
    mocks.validateSegment
      .mockResolvedValueOnce({
        checks: [
          { id: "format-missing-token", status: "fail", message: "Placeholder {name} is missing." },
        ],
      })
      .mockResolvedValue({ checks: [] });
    mocks.translateStringJob
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Libellé a" }] })
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Texte a" }] });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    const retry = mocks.translateStringJob.mock.calls[1]![0] as { jobInput: { context: string } };
    expect(retry.jobInput.context).toContain('- fr-FR: Use "Texte" for "Text".');
    expect(retry.jobInput.context).toContain("- fr-FR: Placeholder {name} is missing.");
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({ text: "Texte a" });
  });

  it("keeps an answer for review when only a glossary term is still off after the retry", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.glossaryTerms.push({
      sourceTerm: "Text",
      targetTerm: "Texte",
      targetLocale: "fr-FR",
      forbidden: false,
    });
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Libellé a" }],
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result.translated).toEqual({ "fr-FR": 1 });
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({
      text: "Libellé a",
    });
    // The editor shows what the model was given, so that a person can check the term.
    const kept = await db.select().from(schema.translationJobKeyInputs);
    expect(kept.filter((row) => row.jobId === job.jobId)).toMatchObject([
      {
        translationKeyId: job.ids.a,
        targetLocale: "fr-FR",
        input: {
          sourceText: "Text a",
          engine: "llm",
          model: { provider: "openai", model: "gpt-5" },
          glossaryTerms: [{ sourceTerm: "Text", targetTerm: "Texte", forbidden: false }],
          retried: true,
        },
      },
    ]);
  });

  it("leaves the string empty when the project's terminology is strict", async () => {
    const job = await createJob([{ key: "a" }]);
    await db
      .update(schema.projects)
      .set({ pretranslationStrictTerminology: true })
      .where(eq(schema.projects.id, job.projectId));
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    expect(plan!.strictTerminology).toBe(true);
    mocks.glossaryTerms.push({
      sourceTerm: "Text",
      targetTerm: "Texte",
      targetLocale: "fr-FR",
      forbidden: false,
    });
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Libellé a" }],
    });

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, [job.ids.a!]),
      strictTerminology: plan!.strictTerminology,
    });

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result.failed).toEqual({ "fr-FR": 1 });
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
  });

  it("fails a language whose format is still broken after the retry", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.validateSegment.mockResolvedValue({
      checks: [{ id: "format-missing-token", status: "fail", message: "Placeholder missing." }],
    });
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Texte" }],
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(mocks.translateStringJob).toHaveBeenCalledTimes(2);
    expect(result.failed).toEqual({ "fr-FR": 1 });
    expect(result.failureCounts).toEqual({ "fr-FR": { validation_failed: 1 } });
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
  });

  it("retries a blank answer like a missing one", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "  " }] })
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Texte a" }] });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    const retry = mocks.translateStringJob.mock.calls[1]![0] as { jobInput: { context: string } };
    expect(retry.jobInput.context).toContain("- fr-FR: No translation came back.");
  });

  it("saves the first answer's good languages when the retry call fails", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob
      .mockRejectedValueOnce(tooLong({ inputTokens: 10, outputTokens: 5, totalTokens: 15 }))
      .mockRejectedValueOnce(Object.assign(new Error("SECRET"), { statusCode: 429 }));

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, []),
      items: [{ translationKeyId: job.ids.a!, targetLocales: ["fr-FR", "de-DE"] }],
    });

    expect(result.translated).toEqual({ "fr-FR": 1 });
    expect(result.failed).toEqual({ "de-DE": 1 });
    expect(result.failureCounts).toEqual({ "de-DE": { model_rate_limited: 1 } });
    expect(result.tokenUsage).toMatchObject({ totalTokens: 15 });
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({ text: "Bonjour" });
  });

  it("saves the translation without the format check when go-svc can't be reached", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.validateSegment.mockRejectedValue(new Error("go-svc unavailable"));
    mocks.translateStringJob.mockResolvedValue({
      translations: [{ locale: "fr-FR", text: "Texte a" }],
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    expect(mocks.translateStringJob).toHaveBeenCalledTimes(1);
  });

  it("tells the model about custom placeholders and retries an answer that drops one", async () => {
    const job = await createJob([{ key: "a", sourceText: "Pay ⟦AMOUNT1⟧ now" }], false, [
      "⟦[A-Z]+\\d+⟧",
    ]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    // The custom check runs without go-svc too.
    mocks.validateSegment.mockRejectedValue(new Error("go-svc unavailable"));
    mocks.translateStringJob
      .mockResolvedValueOnce({ translations: [{ locale: "fr-FR", text: "Payez maintenant" }] })
      .mockResolvedValueOnce({
        translations: [{ locale: "fr-FR", text: "Payez ⟦AMOUNT1⟧ maintenant" }],
      });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    const [first, retry] = mocks.translateStringJob.mock.calls.map(
      ([call]) => call as { jobInput: { context?: string } },
    );
    expect(first!.jobInput.context).toContain("such as ⟦AMOUNT1⟧.");
    expect(retry!.jobInput.context).toContain(
      "- fr-FR: Placeholders: keep these placeholders exactly as written: ⟦AMOUNT1⟧.",
    );
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toMatchObject({
      text: "Payez ⟦AMOUNT1⟧ maintenant",
    });
  });

  it("uses the project's custom placeholders for a file without its own", async () => {
    const job = await createJob([{ key: "a", sourceText: "Pay ⟦AMOUNT1⟧ now" }]);
    await db
      .update(schema.projects)
      .set({ placeholderPatterns: ["⟦[A-Z]+\\d+⟧"] })
      .where(eq(schema.projects.id, job.projectId));
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockResolvedValueOnce({
      translations: [{ locale: "fr-FR", text: "Payez ⟦AMOUNT1⟧ maintenant" }],
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    const [first] = mocks.translateStringJob.mock.calls.map(
      ([call]) => call as { jobInput: { context?: string } },
    );
    expect(first!.jobInput.context).toContain("such as ⟦AMOUNT1⟧.");
  });

  it("ignores the project's custom placeholders for a file that turned them off", async () => {
    const job = await createJob([{ key: "a", sourceText: "Pay ⟦AMOUNT1⟧ now" }], false, []);
    await db
      .update(schema.projects)
      .set({ placeholderPatterns: ["⟦[A-Z]+\\d+⟧"] })
      .where(eq(schema.projects.id, job.projectId));
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockResolvedValueOnce({
      translations: [{ locale: "fr-FR", text: "Payez maintenant" }],
    });

    const result = await translateKeyBatch(batchInput(job, plan!.plannedAt, [job.ids.a!]));

    expect(result.translated).toEqual({ "fr-FR": 1 });
    expect(mocks.translateStringJob).toHaveBeenCalledTimes(1);
    const [first] = mocks.translateStringJob.mock.calls.map(
      ([call]) => call as { jobInput: { context?: string } },
    );
    expect(first!.jobInput.context ?? "").not.toContain("⟦AMOUNT1⟧.");
  });

  it("makes no retry call once the job is cancelled", async () => {
    const job = await createJob([{ key: "a" }]);
    const plan = await planKeyTranslationJob({ jobId: job.jobId, projectId: job.projectId });
    mocks.translateStringJob.mockImplementation(async () => {
      await db
        .update(schema.jobs)
        .set({ status: "cancelled", workflowRunId: null })
        .where(eq(schema.jobs.id, job.jobId));
      throw tooLong({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
    });

    const result = await translateKeyBatch({
      ...batchInput(job, plan!.plannedAt, []),
      items: [{ translationKeyId: job.ids.a!, targetLocales: ["fr-FR", "de-DE"] }],
    });

    expect(result.stopped).toBe(true);
    expect(mocks.translateStringJob).toHaveBeenCalledTimes(1);
    await expect(readTranslation(job.ids.a!, "fr-FR")).resolves.toBeUndefined();
  });
});

describe("chargeFailedKeyTranslationRun", () => {
  it("charges the run's tokens once under its own key, without the job", async () => {
    mocks.trackAiCreditUsageInAutumn.mockResolvedValue(ok({ status: "tracking_succeeded" }));
    const tokenUsage = {
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
      modelId: "openai/gpt-5",
      credentialSource: "gateway" as const,
    };

    await chargeFailedKeyTranslationRun({
      jobId: "job_1",
      workflowRunId: "run_1",
      organizationId: "org_1",
      tokenUsage,
    });

    expect(mocks.trackAiCreditUsageInAutumn).toHaveBeenCalledWith({
      organizationId: "org_1",
      parentOperationKey: "job:job_1:run:run_1",
      tokenUsage,
      meter: { lineItemId: "ai.translate.tokens" },
      source: "translation_job_failed",
      modelId: "openai/gpt-5",
      credentialSource: "gateway",
      jobId: "job_1",
    });
    expect(mocks.completeAndTrackBillableUsage).not.toHaveBeenCalled();
  });
});

describe("Lara usage of a key job", () => {
  it.each(["completed", "cancelled"])("is recorded once per language when %s", async (ending) => {
    mocks.completeAndTrackBillableUsage.mockResolvedValue(ok({ status: "tracking_succeeded" }));
    const { jobId, projectId, organizationId } = await createJob([{ key: "a" }]);
    const run = {
      jobId,
      projectId,
      organizationId,
      workflowRunId: "run_1",
      tokenUsage: null,
      laraCharacters: { lara: { "fr-FR": 12, "de-DE": 30 } },
    };
    const finish = () =>
      ending === "completed"
        ? completeKeyTranslationJob({
            ...run,
            madeModelCalls: true,
            outcome: {
              kind: "key_translation_result",
              stringCount: 1,
              translated: {},
              failed: {},
            },
          })
        : chargeFailedKeyTranslationRun({ ...run, reason: "cancelled" });
    await finish();
    await finish();

    const rows = await db
      .select({ key: schema.usageOutbox.operationKey, payload: schema.usageOutbox.payload })
      .from(schema.usageOutbox)
      .where(eq(schema.usageOutbox.organizationId, organizationId))
      .orderBy(schema.usageOutbox.operationKey);
    expect(
      rows.map(({ key, payload }) => [key, (payload as { quantity: string }).quantity]),
    ).toEqual([
      [`job:${jobId}:run:run_1:lara:de-DE`, "30"],
      [`job:${jobId}:run:run_1:lara:fr-FR`, "12"],
    ]);
    expect(mocks.trackAiCreditUsageInAutumn).not.toHaveBeenCalled();
  });
});

describe("completeKeyTranslationJob", () => {
  it("charges the job once with its tokens, and not at all when no model was called", async () => {
    const charged = await createJob([{ key: "a" }]);
    mocks.completeAndTrackBillableUsage.mockResolvedValue(ok(undefined));
    const outcome = {
      kind: "key_translation_result" as const,
      stringCount: 1,
      translated: { "fr-FR": 1 },
      failed: {},
    };
    const tokenUsage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };

    await completeKeyTranslationJob({
      jobId: charged.jobId,
      projectId: charged.projectId,
      workflowRunId: "run_1",
      organizationId: charged.organizationId,
      outcome,
      tokenUsage,
      madeModelCalls: true,
    });

    expect(mocks.completeAndTrackBillableUsage).toHaveBeenCalledTimes(1);
    // Reports closes the task, as for a file job (and charges a fixed fee set on it).
    expect(mocks.captureJobStatus).toHaveBeenCalledWith({
      jobId: charged.jobId,
      status: "succeeded",
    });
    expect(mocks.completeAndTrackBillableUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        operationKey: `job:${charged.jobId}:translation_jobs`,
        tokenUsage,
        jobId: charged.jobId,
      }),
    );
    const [stored] = await db
      .select({ status: schema.jobs.status, outcomePayload: schema.jobs.outcomePayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, charged.jobId));
    expect(stored).toEqual({ status: "succeeded", outcomePayload: outcome });

    mocks.completeAndTrackBillableUsage.mockClear();
    const nothingToDo = await createJob([{ key: "a" }]);
    await completeKeyTranslationJob({
      jobId: nothingToDo.jobId,
      projectId: nothingToDo.projectId,
      workflowRunId: "run_1",
      organizationId: nothingToDo.organizationId,
      outcome: { ...outcome, translated: {} },
      tokenUsage: null,
      madeModelCalls: false,
    });
    expect(mocks.completeAndTrackBillableUsage).not.toHaveBeenCalled();
  });

  it("leaves a job this run no longer owns as it is and charges nothing", async () => {
    const { jobId, organizationId, projectId } = await createJob([{ key: "a" }]);

    await expect(
      completeKeyTranslationJob({
        jobId,
        projectId,
        workflowRunId: "run_2",
        organizationId,
        outcome: { kind: "key_translation_result", stringCount: 1, translated: {}, failed: {} },
        tokenUsage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
        madeModelCalls: true,
      }),
    ).resolves.toEqual({ completed: false });
    expect(mocks.completeAndTrackBillableUsage).not.toHaveBeenCalled();
    expect(mocks.captureJobStatus).not.toHaveBeenCalled();
    const [stored] = await db
      .select({ status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    expect(stored?.status).toBe("running");
  });
});

describe("isShortUiString", () => {
  it("counts words, not placeholders, up to three", () => {
    expect(isShortUiString("Save", "en-US")).toBe(true);
    expect(isShortUiString("Sign in now", "en-US")).toBe(true);
    expect(isShortUiString("Hello {name}", "en-US")).toBe(true);
    expect(isShortUiString("Save your work first", "en-US")).toBe(false);
    expect(isShortUiString("{count}", "en-US")).toBe(false);
    expect(isShortUiString("   ", "en-US")).toBe(false);
  });
});
