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

import { MockLanguageModelV3 } from "ai/test";
import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  validatePage,
  releaseScanSandbox,
  runCustomChecks,
  resolveWorkspaceKnowledgeFlag,
  resolveWorkspaceQeVisualContextFlag,
  internalCheck,
  scoreRun,
  decideModel,
} = vi.hoisted(() => ({
  runCustomChecks: vi.fn(),
  releaseScanSandbox: vi.fn(async () => undefined),
  validatePage: vi.fn(),
  resolveWorkspaceKnowledgeFlag: vi.fn(async () => true),
  resolveWorkspaceQeVisualContextFlag: vi.fn(async () => false),
  internalCheck: vi.fn(),
  scoreRun: vi.fn(),
  decideModel: vi.fn(),
}));

vi.mock("./validate-page-in-sandbox", () => ({
  validateQaPageInSandbox: validatePage,
  QaCliUnavailableError: class QaCliUnavailableError extends Error {},
  qaScanSandboxName: (runId: string) => `qa-scan-${runId}`,
  releaseQaScanSandbox: releaseScanSandbox,
}));

vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceKnowledgeFlag,
  resolveWorkspaceQeVisualContextFlag,
}));

// The quality classifier's decision model. Unavailable unless a test answers, so estimates fall
// back to the language model estimator.
vi.mock("@/lib/ai/decide", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/decide")>()),
  experimentalDecide: decideModel,
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    guidelines: { internalCheck },
    qaReport: { runCustomChecks, score: scoreRun },
  }),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import * as agentRuntimeUsage from "@/lib/billing/agent-runtime-usage";
import * as aiFeatures from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { err } from "@/lib/primitives/result/results";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { hyperlocaliseManagedGatewayModelId } from "@/lib/providers/language-model";
import { hyperlocaliseProofreadingModelId } from "@/lib/providers/managed-model-ids";
import * as organizationLanguageModel from "@/lib/providers/organization-language-model";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";

import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import { DEFAULT_QA_SCORING_POLICY } from "@/packages/qa/setting-checks/qa-scoring";
import type { GrammarGenerate, GrammarModelOutput } from "./grammar-check";
import { markTranslationQaScanIncomplete } from "./qa-scan-progress";
import type { QeDecide, QeVisualContext } from "./quality-decision";
import type { QeGenerate } from "./quality-estimation";
import type { TranslationQaScanScope } from "./types";
import { emptyTranslationQaSummary } from "./qa-report-store";
import {
  claimTranslationQaRun,
  completeTranslationQaScan,
  estimateTranslationQaQualityPage,
  failTranslationQaRun,
  KEY_PAGE_SIZE,
  reclaimStaleTranslationQaRuns,
  scanTranslationQaPage,
  startTranslationQaScan,
  stopTranslationQaRun,
  STALE_RUNNING_SCAN_MS,
  type TranslationQaScanPageResult,
} from "./run-project-qa-scan";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  validatePage.mockImplementation(
    async (input: { segments: Array<{ id: string; targetText: string }> }) =>
      input.segments.map((segment) => ({
        id: segment.id,
        checks: segment.targetText.trim()
          ? []
          : [
              {
                checkType: "not_localized",
                severity: "error",
                message: "Target value is empty.",
                category: "qa",
                relatedTokens: [],
              },
            ],
        skippedChecks: [],
      })),
  );
  await db.$client.query("select 1");
});

beforeEach(() => {
  releaseScanSandbox.mockClear();
  resolveWorkspaceKnowledgeFlag.mockReset();
  resolveWorkspaceKnowledgeFlag.mockResolvedValue(true);
  internalCheck.mockReset();
  runCustomChecks.mockReset();
  scoreRun.mockReset();
  scoreRun.mockResolvedValue({ quality: null });
  resolveWorkspaceQeVisualContextFlag.mockReset();
  resolveWorkspaceQeVisualContextFlag.mockResolvedValue(false);
  decideModel.mockReset();
  decideModel.mockRejectedValue(new Error("decision model unavailable"));
});

async function insertProject(input: {
  organizationId: string;
  userId: string;
  teamId: string;
  source: "native" | "external_tms";
}) {
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: input.organizationId,
      teamId: input.teamId,
      createdByUserId: input.userId,
      name: input.source === "native" ? "Native QA" : "External TMS",
      description: "",
      translationContext: "",
      source: input.source,
      ...(input.source === "external_tms"
        ? { externalProviderKind: "phrase" as const, externalProjectId: "42" }
        : {}),
      sourceLocale: "en-US",
      targetLocales: ["de-DE"],
      qaScanCadence: "off",
    })
    .returning();
  return project!;
}

describe("custom checks in a scan", () => {
  it("saves a finding per failed rule at the locale's level, without the QA CLI", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const rules = [{ id: "cheap", name: "No cheap", kind: "forbidden" as const, pattern: "x" }];
    await db
      .update(schema.projects)
      .set({
        targetLocales: ["de-DE", "fr-FR", "es-ES"],
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          not_localized: { enabled: false, severity: "error" },
          custom_check: {
            enabled: true,
            severity: "warning",
            rules,
            locales: {
              "fr-fr": { enabled: true, severity: "error" },
              "es-es": { enabled: false, severity: "warning" },
            },
          },
        },
      })
      .where(eq(schema.projects.id, project.id));
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: organization.id,
      projectId: project.id,
      key: "cta",
      sourceText: "Cheap",
      normalizedSourceText: "cheap",
    });
    runCustomChecks.mockImplementation(async ({ segments }: { segments: unknown[] }) => ({
      results: segments.map(() => [
        { id: "qa-custom-check:cheap", status: "warn", message: "No cheap: x", category: "qa" },
      ]),
    }));

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) throw new Error("expected claimed run");
    await scanTranslationQaPage({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
    });

    expect(runCustomChecks.mock.calls[0]![0]).toMatchObject({ checks: rules });
    const findings = await db
      .select({
        targetLocale: schema.translationQaFindings.targetLocale,
        checkType: schema.translationQaFindings.checkType,
        severity: schema.translationQaFindings.severity,
        message: schema.translationQaFindings.message,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));
    const finding = { checkType: "custom_check", message: "No cheap: x" };
    expect(findings.toSorted((a, b) => a.targetLocale.localeCompare(b.targetLocale))).toEqual([
      { ...finding, targetLocale: "de-DE", severity: "warning" },
      { ...finding, targetLocale: "fr-FR", severity: "error" },
    ]);
  });
});

describe("unedited memory matches in a scan", () => {
  const SOURCE = "Delete these files";
  const TEXT = "Supprimer le fichier";

  type StoredString = {
    key: string;
    sourceText?: string;
    text?: string;
    locale?: string;
    origin?: "machine" | "memory" | "human";
    pluralCategory?: string;
  };
  type StoredEntry = Partial<typeof schema.memoryEntries.$inferInsert> & { ofProject?: boolean };

  async function scan(input: {
    strings: StoredString[];
    entries: StoredEntry[];
    memory?: Partial<typeof schema.memories.$inferInsert>;
    matchPenalty?: number;
  }) {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const targetLocales = ["fr-FR", "de-DE"];
    await db
      .update(schema.projects)
      .set({
        targetLocales,
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          not_localized: { enabled: false, severity: "error" },
          unedited_match: {
            enabled: true,
            severity: "warning",
            locales: { "de-de": { enabled: false, severity: "warning" } },
          },
        },
      })
      .where(eq(schema.projects.id, project.id));
    for (const { key, sourceText = SOURCE, text = TEXT, locale, ...rest } of input.strings) {
      const [row] = await db
        .insert(schema.projectTranslationKeys)
        .values({
          organizationId: organization.id,
          projectId: project.id,
          key,
          sourceText,
          normalizedSourceText: sourceText.toLowerCase(),
          ...(rest.pluralCategory ? { pluralCategory: rest.pluralCategory } : {}),
        })
        .returning();
      await db.insert(schema.projectTranslations).values({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: row!.id,
        targetLocale: locale ?? "fr-FR",
        text,
        origin: rest.origin ?? "human",
      });
    }
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, name: "Memory", ...input.memory })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory!.id,
      matchPenalty: input.matchPenalty ?? 0,
    });
    for (const { ofProject, ...entry } of input.entries) {
      const sourceText = entry.sourceText ?? "Delete this file";
      await db.insert(schema.memoryEntries).values({
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        targetText: TEXT,
        metadata: ofProject ? { projectId: project.id } : {},
        ...entry,
        sourceText,
        normalizedSourceText: sourceText,
      });
    }

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) throw new Error("expected claimed run");
    await scanTranslationQaPage({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
    });
    return db
      .select({
        key: schema.translationQaFindings.key,
        targetLocale: schema.translationQaFindings.targetLocale,
        checkType: schema.translationQaFindings.checkType,
        severity: schema.translationQaFindings.severity,
        message: schema.translationQaFindings.message,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));
  }

  it("reports only the string that still has the match's own translation", async () => {
    const findings = await scan({
      strings: [
        { key: "copied", origin: "memory" },
        { key: "edited", text: "Supprimer les fichiers" },
        { key: "ai", origin: "machine" },
        { key: "form", pluralCategory: "few" },
        { key: "same.source", sourceText: "Delete This File" },
        // The check is off in German.
        { key: "german", locale: "de-DE" },
      ],
      entries: [{ sourceText: "Delete a file or a folder" }, {}, { targetLocale: "de-DE" }],
    });
    expect(findings).toEqual([
      {
        key: "copied",
        targetLocale: "fr-FR",
        checkType: "unedited_match",
        severity: "warning",
        message: expect.stringMatching(/“Delete this file” \(\d\d%\)/),
      },
    ]);
  });

  it.each<[string, Omit<Parameters<typeof scan>[0], "strings">]>([
    ["is pending review", { entries: [{ reviewStatus: "pending" }] }],
    ["is for another language", { entries: [{ targetLocale: "fr-CA" }] }],
    ["is under the memory's lowest score", { entries: [{}], memory: { suggestionMinScore: 95 } }],
    ["scores too low after the project's penalty", { entries: [{}], matchPenalty: 50 }],
    ["is in an archived memory", { entries: [{}], memory: { status: "archived" } }],
  ])("leaves out a match that %s", async (_, input) => {
    expect(await scan({ strings: [{ key: "copied" }], ...input })).toEqual([]);
  });

  it("is quiet when the memory has the same translation for this very source", async () => {
    const strings = [{ key: "copied" }];
    expect(await scan({ strings, entries: [{}, { sourceText: SOURCE }] })).toEqual([]);
  });

  it("still reports an approved string, whose own entry came after the match", async () => {
    const older = new Date("2026-01-01T00:00:00Z");
    const newer = new Date("2026-01-02T00:00:00Z");
    const own = { sourceText: SOURCE, ofProject: true };
    const strings = [{ key: "copied" }];
    const entries = (match: Date, approved: Date) => [
      { createdAt: match },
      { ...own, createdAt: approved },
    ];
    expect(await scan({ strings, entries: entries(older, newer) })).toHaveLength(1);
    // The string came first, so the other one took its translation.
    expect(await scan({ strings, entries: entries(newer, older) })).toEqual([]);
  });
});

describe("run-project-qa-scan claim and reclaim", () => {
  it("rejects missing and non-native projects before claiming a run", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const providerProject = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "external_tms",
    });
    const enqueue = vi.fn();
    const queue = { enqueue } as unknown as TranslationQaScanQueue;

    await expect(
      startTranslationQaScan({
        organizationId: organization.id,
        projectId: `project_${randomUUID()}`,
        trigger: "manual",
        createdByUserId: user.id,
        queue,
      }),
    ).resolves.toEqual({ ok: false, code: "project_not_found" });

    await expect(
      startTranslationQaScan({
        organizationId: organization.id,
        projectId: providerProject.id,
        trigger: "manual",
        createdByUserId: user.id,
        queue,
      }),
    ).resolves.toEqual({ ok: false, code: "project_not_native" });

    expect(enqueue).not.toHaveBeenCalled();
  });

  it("returns scan_in_progress when another running scan already holds the lease", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const first = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(first).toMatchObject({ ok: true });

    const second = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "scheduled",
      createdByUserId: user.id,
    });
    expect(second).toEqual({ ok: false, code: "scan_in_progress" });
  });

  it("records what started the scan, defaulting to its trigger", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const readSource = async (runId: string) => {
      const [run] = await db
        .select({
          trigger: schema.translationQaRuns.trigger,
          source: schema.translationQaRuns.source,
          sourceRef: schema.translationQaRuns.sourceRef,
        })
        .from(schema.translationQaRuns)
        .where(eq(schema.translationQaRuns.id, runId));
      return run;
    };
    const finish = (runId: string) =>
      db
        .update(schema.translationQaRuns)
        .set({ status: "succeeded" })
        .where(eq(schema.translationQaRuns.id, runId));

    const scheduled = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "scheduled",
    });
    if (!scheduled.ok) throw new Error("claim failed");
    await expect(readSource(scheduled.runId)).resolves.toEqual({
      trigger: "scheduled",
      source: "scheduled",
      sourceRef: null,
    });
    await finish(scheduled.runId);

    const workflow = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      source: "workflow",
      sourceRef: "vwr_123",
    });
    if (!workflow.ok) throw new Error("claim failed");
    await expect(readSource(workflow.runId)).resolves.toEqual({
      trigger: "manual",
      source: "workflow",
      sourceRef: "vwr_123",
    });
  });

  it("reclaims stale running scans so a new claim can proceed", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const staleUpdatedAt = new Date(Date.now() - STALE_RUNNING_SCAN_MS - 60_000);
    const [staleRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "scheduled",
        status: "running",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        startedAt: staleUpdatedAt,
        createdAt: staleUpdatedAt,
        updatedAt: staleUpdatedAt,
      })
      .returning({ id: schema.translationQaRuns.id });

    // Drizzle $onUpdateFn may refresh updatedAt on insert; force the lease past the cutoff.
    await db
      .update(schema.translationQaRuns)
      .set({ updatedAt: staleUpdatedAt })
      .where(eq(schema.translationQaRuns.id, staleRun!.id));

    await reclaimStaleTranslationQaRuns({
      organizationId: organization.id,
      projectId: project.id,
    });

    const [reclaimed] = await db
      .select({
        status: schema.translationQaRuns.status,
        errorCode: schema.translationQaRuns.errorCode,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, staleRun!.id));
    expect(reclaimed).toMatchObject({
      status: "failed",
      errorCode: "qa_scan_stale",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
  });

  it("fails the claimed run when queue enqueue throws", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const enqueue = vi.fn().mockRejectedValue(new Error("queue unavailable"));
    await expect(
      startTranslationQaScan({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        createdByUserId: user.id,
        queue: { enqueue } as unknown as TranslationQaScanQueue,
      }),
    ).rejects.toThrow("queue unavailable");

    expect(enqueue).toHaveBeenCalledOnce();

    const runs = await db
      .select({
        status: schema.translationQaRuns.status,
        errorCode: schema.translationQaRuns.errorCode,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.projectId, project.id));

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "failed",
      errorCode: "qa_scan_enqueue_failed",
    });
  });

  it("treats complete as already finished when the run is no longer running", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    await expect(
      completeTranslationQaScan({
        runId: run!.id,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: true });
  });

  it("aggregates finding summaries, counts, and stamps qaScanLastRunAt on success", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    await db
      .update(schema.projects)
      .set({ targetLocales: ["de-DE", "fr-FR"] })
      .where(eq(schema.projects.id, project.id));

    const [keyA, keyB] = await db
      .insert(schema.projectTranslationKeys)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          key: "greeting",
          sourceText: "Hello",
          normalizedSourceText: "hello",
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          key: "farewell",
          sourceText: "Goodbye",
          normalizedSourceText: "goodbye",
        },
      ])
      .returning({ id: schema.projectTranslationKeys.id });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await db.insert(schema.translationQaFindings).values([
      {
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyA!.id,
        key: "greeting",
        targetLocale: "de-DE",
        checkType: "not_localized",
        severity: "error",
        category: "qa",
        message: "Missing German",
        relatedTokens: [],
        sourceText: "Hello",
        targetText: "",
      },
      {
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyA!.id,
        key: "greeting",
        targetLocale: "fr-FR",
        checkType: "same_as_source",
        severity: "warning",
        category: "qa",
        message: "Untranslated French",
        relatedTokens: [],
        sourceText: "Hello",
        targetText: "Hello",
      },
      {
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyB!.id,
        key: "farewell",
        targetLocale: "de-DE",
        checkType: "not_localized",
        severity: "error",
        category: "qa",
        message: "Missing German farewell",
        relatedTokens: [],
        sourceText: "Goodbye",
        targetText: "",
      },
    ]);

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: false });

    const [completed] = await db
      .select({
        status: schema.translationQaRuns.status,
        segmentCount: schema.translationQaRuns.segmentCount,
        findingCount: schema.translationQaRuns.findingCount,
        errorCount: schema.translationQaRuns.errorCount,
        warningCount: schema.translationQaRuns.warningCount,
        summary: schema.translationQaRuns.summary,
        completedAt: schema.translationQaRuns.completedAt,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    expect(completed).toMatchObject({
      status: "succeeded",
      // 2 keys × 2 target locales
      segmentCount: 4,
      findingCount: 3,
      errorCount: 2,
      warningCount: 1,
      summary: {
        byCheckType: { not_localized: 2, same_as_source: 1 },
        bySeverity: { error: 2, warning: 1 },
        byLocale: { "de-DE": 2, "fr-FR": 1 },
      },
    });
    expect(completed?.completedAt).toBeInstanceOf(Date);

    const [projectRow] = await db
      .select({ qaScanLastRunAt: schema.projects.qaScanLastRunAt })
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    expect(projectRow?.qaScanLastRunAt?.getTime()).toBe(completed?.completedAt?.getTime());

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: true });
  });

  it("asks go-svc to score the run with each locale's source words", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        targetLocales: ["de-DE", "fr-FR"],
        qaScoringPolicy: {
          ...DEFAULT_QA_SCORING_POLICY,
          enabled: true,
          passThreshold: 90,
          penalties: { placeholder_mismatch: "critical" },
        },
      })
      .where(eq(schema.projects.id, project.id));

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "cta",
        // 20 source words per locale.
        sourceText:
          "Start your free trial today and see how quickly your team can ship every release in every market you serve",
        normalizedSourceText: "start your free trial",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    const finding = {
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "cta",
      category: "qa",
      relatedTokens: [],
      sourceText: "Start",
      targetText: "Start",
    };
    await db.insert(schema.translationQaFindings).values([
      // de-DE: one minor finding → 1 point over 20 words = 95.
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "glossary_violation",
        severity: "warning",
        message: "Glossary",
      },
      // fr-FR: a critical placeholder finding fails the locale.
      {
        ...finding,
        targetLocale: "fr-FR",
        checkType: "placeholder_mismatch",
        severity: "error",
        message: "Placeholder",
      },
      // An ignored finding costs nothing.
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "length",
        severity: "error",
        message: "Too long",
        status: "ignored" as const,
      },
    ]);

    const goSvcQuality = {
      model: "mqm",
      version: 2,
      threshold: 90,
      score: 35,
      passed: false,
      wordCount: 40,
      penaltyPoints: 26,
      criticalCount: 1,
      byLocale: {},
      penaltyByDimension: { terminology: 1, design_and_markup: 25 },
    };
    scoreRun.mockResolvedValueOnce({ quality: goSvcQuality });

    await completeTranslationQaScan({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
    });

    const [completed] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    // go-svc scores; the scan sends the source words it counted for each checked locale. The
    // score covers translated keys only; these keys have no translation yet, so every word
    // counts toward completion and none toward the score.
    expect(scoreRun).toHaveBeenCalledWith({
      organizationId: organization.id,
      projectId: project.id,
      runId: claimed.runId,
      wordCountByLocale: { "de-DE": 0, "fr-FR": 0 },
      totalWordCountByLocale: { "de-DE": 20, "fr-FR": 20 },
    });
    expect(completed?.summary.quality).toEqual(goSvcQuality);
  });

  it("leaves the score out when the project does not score translations", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }
    await completeTranslationQaScan({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
    });
    const [completed] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));
    expect(completed?.summary.quality).toBeUndefined();
    expect(scoreRun).not.toHaveBeenCalled();
  });

  it("completes a running scan with zero findings and zero keys", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "scheduled",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: false });

    const [completed] = await db
      .select({
        status: schema.translationQaRuns.status,
        segmentCount: schema.translationQaRuns.segmentCount,
        findingCount: schema.translationQaRuns.findingCount,
        errorCount: schema.translationQaRuns.errorCount,
        warningCount: schema.translationQaRuns.warningCount,
        summary: schema.translationQaRuns.summary,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    expect(completed).toMatchObject({
      status: "succeeded",
      segmentCount: 0,
      findingCount: 0,
      errorCount: 0,
      warningCount: 0,
      summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
    });
  });

  it("keeps open findings that this run did not recheck", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    const [previousRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await db
      .update(schema.translationQaRuns)
      .set({
        checkPolicy: {
          ...DEFAULT_QA_POLICY,
          glossary_violation: { enabled: false, severity: "warning" },
        },
        summary: {
          ...emptyTranslationQaSummary(),
          skippedChecksByLocale: { "de-DE": ["spelling"] },
        },
      })
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    const finding = {
      runId: previousRun!.id,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "greeting",
      sourceText: "Hello",
      targetText: "Hello",
      severity: "warning" as const,
      relatedTokens: [] as string[],
      message: "Earlier finding",
    };
    await db.insert(schema.translationQaFindings).values([
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "spelling",
        category: "spelling",
      },
      {
        ...finding,
        targetLocale: "fr-FR",
        checkType: "spelling",
        category: "spelling",
      },
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "glossary_violation",
        category: "glossary",
      },
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "not_localized",
        category: "qa",
        severity: "error",
      },
    ]);

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: false });

    const findings = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        targetLocale: schema.translationQaFindings.targetLocale,
        status: schema.translationQaFindings.status,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, previousRun!.id));

    expect(findings).toEqual(
      expect.arrayContaining([
        { checkType: "spelling", targetLocale: "de-DE", status: "open" },
        { checkType: "spelling", targetLocale: "fr-FR", status: "resolved" },
        { checkType: "glossary_violation", targetLocale: "de-DE", status: "open" },
        { checkType: "not_localized", targetLocale: "de-DE", status: "resolved" },
      ]),
    );
  });

  it("keeps previous guideline findings open when the run halted", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    const [previousRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await db
      .update(schema.translationQaRuns)
      .set({
        checkPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
        summary: {
          ...emptyTranslationQaSummary(),
          guidelineCheckHaltCode: "guideline_check_limit_reached",
        },
      })
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    const finding = {
      runId: previousRun!.id,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "greeting",
      sourceText: "Hello",
      targetText: "Hello",
      relatedTokens: [] as string[],
      message: "Earlier finding",
    };
    await db.insert(schema.translationQaFindings).values([
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "guideline",
        category: "qa",
        severity: "warning" as const,
      },
      {
        ...finding,
        targetLocale: "de-DE",
        checkType: "not_localized",
        category: "qa",
        severity: "error" as const,
      },
    ]);

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: false });

    const findings = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        status: schema.translationQaFindings.status,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, previousRun!.id));

    expect(findings).toEqual(
      expect.arrayContaining([
        { checkType: "guideline", status: "open" },
        { checkType: "not_localized", status: "resolved" },
      ]),
    );
  });

  it("keeps previous guideline findings open when Knowledge is not enabled", async () => {
    resolveWorkspaceKnowledgeFlag.mockResolvedValue(false);
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    const [previousRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await db
      .update(schema.translationQaRuns)
      .set({
        checkPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
        summary: {
          ...emptyTranslationQaSummary(),
          guidelineKnowledgeSkipped: true,
        },
      })
      .where(eq(schema.translationQaRuns.id, claimed.runId));

    await db.insert(schema.translationQaFindings).values({
      runId: previousRun!.id,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "greeting",
      sourceText: "Hello",
      targetText: "Hello",
      relatedTokens: [],
      message: "Earlier finding",
      targetLocale: "de-DE",
      checkType: "guideline",
      category: "qa",
      severity: "warning",
    });

    await expect(
      completeTranslationQaScan({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
      }),
    ).resolves.toEqual({ ok: true, alreadyCompleted: false });

    const findings = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        status: schema.translationQaFindings.status,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, previousRun!.id));

    expect(findings).toEqual([{ checkType: "guideline", status: "open" }]);
    expect(resolveWorkspaceKnowledgeFlag).not.toHaveBeenCalled();
  });
});

async function scanKeyPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  afterKeyId: string | null;
}) {
  let afterKeyId = input.afterKeyId;
  let guidelineBatchOffset: number | undefined;
  let result: TranslationQaScanPageResult = { done: true };
  for (let step = 0; step < 40; step += 1) {
    result = await scanTranslationQaPage({
      runId: input.runId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      afterKeyId,
      guidelineBatchOffset,
      page: step,
    });
    if (result.done || result.guidelineBatchOffset == null) {
      return result;
    }
    afterKeyId = result.afterKeyId;
    guidelineBatchOffset = result.guidelineBatchOffset;
  }
  throw new Error("guideline slices did not finish");
}

describe("scanTranslationQaPage", () => {
  it("returns done when the run is missing or no longer running", async () => {
    await expect(
      scanTranslationQaPage({
        runId: randomUUID(),
        organizationId: `org_${randomUUID()}`,
        projectId: `project_${randomUUID()}`,
        afterKeyId: null,
      }),
    ).resolves.toEqual({ done: true, stopped: true });
  });

  it("pages keys, inserts not_localized findings, and continues until the last page", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    const keyCount = KEY_PAGE_SIZE + 1;
    const keyRows = Array.from({ length: keyCount }, (_, index) => {
      const label = `key_${String(index).padStart(4, "0")}`;
      return {
        organizationId: organization.id,
        projectId: project.id,
        key: label,
        sourceText: `Source ${label}`,
        normalizedSourceText: `source ${label}`,
      };
    });
    await db.insert(schema.projectTranslationKeys).values(keyRows);

    const firstPage = await scanTranslationQaPage({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
    });
    expect(firstPage).toMatchObject({ done: false });
    if (firstPage.done) {
      throw new Error("expected another page");
    }
    // Every page of the scan shares one sandbox, kept until the last page.
    expect(validatePage).toHaveBeenCalledWith(
      expect.objectContaining({ sandboxName: `qa-scan-${claimed.runId}` }),
    );
    expect(releaseScanSandbox).not.toHaveBeenCalled();

    const firstPageFindings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        checkType: schema.translationQaFindings.checkType,
        targetLocale: schema.translationQaFindings.targetLocale,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));

    expect(firstPageFindings).toHaveLength(KEY_PAGE_SIZE);
    expect(firstPageFindings.every((row) => row.checkType === "not_localized")).toBe(true);
    expect(firstPageFindings.every((row) => row.targetLocale === "de-DE")).toBe(true);
    expect(firstPageFindings.some((row) => row.translationKeyId === firstPage.afterKeyId)).toBe(
      true,
    );

    const secondPage = await scanTranslationQaPage({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: firstPage.afterKeyId,
    });
    expect(secondPage).toEqual({ done: true });
    expect(releaseScanSandbox).toHaveBeenCalledTimes(1);
    expect(releaseScanSandbox).toHaveBeenCalledWith(claimed.runId, expect.anything());

    const allFindings = await db
      .select({ id: schema.translationQaFindings.id })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));
    expect(allFindings).toHaveLength(keyCount);
  });

  it("inserts guideline findings from go-svc", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
      })
      .where(eq(schema.projects.id, project.id));

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      targetLocale: "de-DE",
      text: "Hallo",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    internalCheck.mockResolvedValueOnce({
      findings: [
        {
          segmentId: key!.id,
          field: "target",
          severity: "error",
          start: 0,
          end: 2,
          message: "Use informal greeting",
          suggestion: "Hi",
          passageId: "p1",
        },
      ],
      passages: [],
      searchAvailable: true,
      model: "openai/gpt-6-luna",
    });

    await expect(
      scanKeyPage({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
      }),
    ).resolves.toEqual({ done: true });

    const findings = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        severity: schema.translationQaFindings.severity,
        message: schema.translationQaFindings.message,
        targetLocale: schema.translationQaFindings.targetLocale,
        relatedTokens: schema.translationQaFindings.relatedTokens,
        passageId: schema.translationQaFindings.passageId,
        reasoningAvailable: schema.translationQaFindings.reasoningAvailable,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));

    expect(findings).toEqual([
      {
        checkType: "guideline",
        severity: "warning",
        message: "Use informal greeting Suggestion: Hi",
        targetLocale: "de-DE",
        relatedTokens: ["Ha", "Hi"],
        passageId: "p1",
        reasoningAvailable: false,
      },
    ]);
    expect(internalCheck).toHaveBeenCalledWith(
      organization.id,
      expect.objectContaining({
        autoExplain: false,
        projectId: project.id,
        sourceLocale: "en-US",
        targetLocale: "de-DE",
        checks: ["target"],
        segments: [{ id: key!.id, source: "Hello", target: "Hallo" }],
      }),
    );

    const [run] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));
    expect(run?.summary.guidelineCheckHaltCode).toBeUndefined();
  });

  it("records a guideline halt when classify hits the allowance", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
      })
      .where(eq(schema.projects.id, project.id));

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      targetLocale: "de-DE",
      text: "Hallo",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    internalCheck.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "guideline_check_limit_reached",
        message: "limit",
        status: 402,
      }),
    );

    await expect(
      scanKeyPage({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
      }),
    ).resolves.toEqual({ done: true });

    const [run] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));
    expect(run?.summary.guidelineCheckHaltCode).toBe("guideline_check_limit_reached");
  });

  it("records a knowledge skip and does not resolve older guideline findings if the flag recovers", async () => {
    resolveWorkspaceKnowledgeFlag.mockResolvedValue(false);
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
      })
      .where(eq(schema.projects.id, project.id));

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      targetLocale: "de-DE",
      text: "Hallo",
    });

    const [previousRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    await db.insert(schema.translationQaFindings).values({
      runId: previousRun!.id,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "greeting",
      sourceText: "Hello",
      targetText: "Hallo",
      relatedTokens: [],
      message: "Earlier finding",
      targetLocale: "de-DE",
      checkType: "guideline",
      category: "qa",
      severity: "warning",
    });

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await scanKeyPage({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
    });
    expect(internalCheck).not.toHaveBeenCalled();

    const [running] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));
    expect(running?.summary.guidelineKnowledgeSkipped).toBe(true);

    resolveWorkspaceKnowledgeFlag.mockResolvedValue(true);
    await completeTranslationQaScan({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
    });

    const findings = await db
      .select({ status: schema.translationQaFindings.status })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, previousRun!.id));
    expect(findings).toEqual([{ status: "open" }]);
  });

  it("checks every locale across guideline slices", async () => {
    const locales = ["de-DE", "es-ES", "fr-FR", "it-IT", "ja-JP"];
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        targetLocales: locales,
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          guideline: { enabled: true, severity: "warning" },
        },
      })
      .where(eq(schema.projects.id, project.id));

    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });

    await db.insert(schema.projectTranslations).values(
      locales.map((targetLocale) => ({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: key!.id,
        targetLocale,
        text: "Hallo",
      })),
    );

    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    expect(claimed).toMatchObject({ ok: true });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    internalCheck.mockResolvedValue({
      findings: [],
      passages: [],
      searchAvailable: true,
      model: "typesafe-ai/jev",
    });

    await expect(
      scanKeyPage({
        runId: claimed.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
      }),
    ).resolves.toEqual({ done: true });
    expect(internalCheck).toHaveBeenCalledTimes(locales.length);
    expect(
      internalCheck.mock.calls
        .map((call) => call[1].targetLocale ?? "")
        .toSorted((left, right) => left.localeCompare(right)),
    ).toEqual(locales);
  });
});

describe("scoped QA scans", () => {
  it("checks and resolves only the scope's file and languages", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({ targetLocales: ["de-DE", "fr-FR"] })
      .where(eq(schema.projects.id, project.id));
    const [fileA, fileB] = await db
      .insert(schema.repositorySourceFiles)
      .values(
        ["a.json", "b.json"].map((sourcePath) => ({
          organizationId: organization.id,
          projectId: project.id,
          sourcePath,
        })),
      )
      .returning({ id: schema.repositorySourceFiles.id });
    const [keyA, keyB] = await db
      .insert(schema.projectTranslationKeys)
      .values(
        [
          { key: "a", repositorySourceFileId: fileA!.id },
          { key: "b", repositorySourceFileId: fileB!.id },
        ].map((row) => ({
          ...row,
          organizationId: organization.id,
          projectId: project.id,
          sourceText: `Source ${row.key}`,
          normalizedSourceText: `source ${row.key}`,
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id });

    const [previousRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        createdByUserId: user.id,
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });
    const earlier = {
      runId: previousRun!.id,
      organizationId: organization.id,
      projectId: project.id,
      sourceText: "Source",
      targetText: "Source",
      severity: "warning" as const,
      relatedTokens: [] as string[],
      message: "Earlier finding",
      checkType: "spelling",
      category: "spelling",
    };
    await db.insert(schema.translationQaFindings).values([
      { ...earlier, translationKeyId: keyA!.id, key: "a", targetLocale: "de-DE" },
      { ...earlier, translationKeyId: keyA!.id, key: "a", targetLocale: "fr-FR" },
      { ...earlier, translationKeyId: keyB!.id, key: "b", targetLocale: "de-DE" },
    ]);

    const scope = { repositorySourceFileId: fileA!.id, targetLocales: ["de-DE"] };
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
      scope,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }
    const run = { runId: claimed.runId, organizationId: organization.id, projectId: project.id };

    await expect(scanTranslationQaPage({ ...run, afterKeyId: null })).resolves.toEqual({
      done: true,
    });
    const checked = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        targetLocale: schema.translationQaFindings.targetLocale,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, claimed.runId));
    expect(checked).toEqual([{ translationKeyId: keyA!.id, targetLocale: "de-DE" }]);

    await completeTranslationQaScan(run);

    const [completed] = await db
      .select({
        segmentCount: schema.translationQaRuns.segmentCount,
        summary: schema.translationQaRuns.summary,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, claimed.runId));
    expect(completed?.segmentCount).toBe(1);
    expect(completed?.summary.scope).toEqual(scope);

    const earlierFindings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        targetLocale: schema.translationQaFindings.targetLocale,
        status: schema.translationQaFindings.status,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, previousRun!.id));
    // The scoped run rechecked key a in de-DE only; the rest stays as it was.
    expect(earlierFindings).toEqual(
      expect.arrayContaining([
        { translationKeyId: keyA!.id, targetLocale: "de-DE", status: "resolved" },
        { translationKeyId: keyA!.id, targetLocale: "fr-FR", status: "open" },
        { translationKeyId: keyB!.id, targetLocale: "de-DE", status: "open" },
      ]),
    );
  });

  it("checks and resolves only the scope's files and strings", async () => {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({ targetLocales: ["de-DE"] })
      .where(eq(schema.projects.id, project.id));
    const [fileA, fileB, fileC] = await db
      .insert(schema.repositorySourceFiles)
      .values(
        ["a.json", "b.json", "c.json"].map((sourcePath) => ({
          organizationId: organization.id,
          projectId: project.id,
          sourcePath,
        })),
      )
      .returning({ id: schema.repositorySourceFiles.id });
    const [keyA, keyA2, keyB, keyC] = await db
      .insert(schema.projectTranslationKeys)
      .values(
        [
          { key: "a", repositorySourceFileId: fileA!.id },
          { key: "a2", repositorySourceFileId: fileA!.id },
          { key: "b", repositorySourceFileId: fileB!.id },
          { key: "c", repositorySourceFileId: fileC!.id },
        ].map((row) => ({
          ...row,
          organizationId: organization.id,
          projectId: project.id,
          sourceText: `Source ${row.key}`,
          normalizedSourceText: `source ${row.key}`,
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id });

    async function earlierRun() {
      const [previous] = await db
        .insert(schema.translationQaRuns)
        .values({
          organizationId: organization.id,
          projectId: project.id,
          trigger: "manual",
          status: "succeeded",
          createdByUserId: user.id,
          summary: emptyTranslationQaSummary(),
          completedAt: new Date(),
        })
        .returning({ id: schema.translationQaRuns.id });
      await db.insert(schema.translationQaFindings).values(
        [keyA, keyA2, keyB, keyC].map((key, index) => ({
          runId: previous!.id,
          organizationId: organization.id,
          projectId: project.id,
          translationKeyId: key!.id,
          key: ["a", "a2", "b", "c"][index]!,
          targetLocale: "de-DE",
          sourceText: "Source",
          targetText: "Source",
          severity: "warning" as const,
          relatedTokens: [] as string[],
          message: "Earlier finding",
          checkType: "spelling",
          category: "spelling",
        })),
      );
      return previous!.id;
    }

    /** Scans the scope; returns the keys it checked and the earlier run's findings after it. */
    async function scan(scope: TranslationQaScanScope) {
      const previousRunId = await earlierRun();
      const claimed = await claimTranslationQaRun({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        createdByUserId: user.id,
        scope,
      });
      if (!claimed.ok) {
        throw new Error("expected claimed run");
      }
      const run = { runId: claimed.runId, organizationId: organization.id, projectId: project.id };
      await expect(scanTranslationQaPage({ ...run, afterKeyId: null })).resolves.toEqual({
        done: true,
      });
      await completeTranslationQaScan(run);
      const checked = await db
        .select({ translationKeyId: schema.translationQaFindings.translationKeyId })
        .from(schema.translationQaFindings)
        .where(eq(schema.translationQaFindings.runId, claimed.runId));
      const [completed] = await db
        .select({
          segmentCount: schema.translationQaRuns.segmentCount,
          summary: schema.translationQaRuns.summary,
        })
        .from(schema.translationQaRuns)
        .where(eq(schema.translationQaRuns.id, claimed.runId));
      const earlier = await db
        .select({
          translationKeyId: schema.translationQaFindings.translationKeyId,
          status: schema.translationQaFindings.status,
        })
        .from(schema.translationQaFindings)
        .where(eq(schema.translationQaFindings.runId, previousRunId));
      return {
        checked: checked
          .map((row) => row.translationKeyId ?? "")
          .toSorted((a, b) => a.localeCompare(b)),
        completed,
        earlier: Object.fromEntries(earlier.map((row) => [row.translationKeyId, row.status])),
      };
    }

    // Two of three files: file c is neither checked nor resolved.
    const twoFiles = { repositorySourceFileIds: [fileA!.id, fileB!.id], targetLocales: ["de-DE"] };
    const files = await scan(twoFiles);
    expect(files.checked).toEqual(
      [keyA!.id, keyA2!.id, keyB!.id].toSorted((a, b) => a.localeCompare(b)),
    );
    expect(files.completed?.segmentCount).toBe(3);
    expect(files.completed?.summary.scope).toEqual(twoFiles);
    expect(files.earlier).toEqual({
      [keyA!.id]: "resolved",
      [keyA2!.id]: "resolved",
      [keyB!.id]: "resolved",
      [keyC!.id]: "open",
    });

    // Chosen strings in one file: the file's other string stays as it was.
    const oneString = {
      repositorySourceFileId: fileA!.id,
      translationKeyIds: [keyA!.id],
      targetLocales: ["de-DE"],
    };
    const strings = await scan(oneString);
    expect(strings.checked).toEqual([keyA!.id]);
    expect(strings.completed?.segmentCount).toBe(1);
    expect(strings.earlier).toEqual({
      [keyA!.id]: "resolved",
      [keyA2!.id]: "open",
      [keyB!.id]: "open",
      [keyC!.id]: "open",
    });
  });
});

describe("stopTranslationQaRun", () => {
  async function claimRun() {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }
    return { organization, user, project, runId: claimed.runId };
  }

  it("stops a running scan so its steps exit and a new scan can start", async () => {
    const { organization, user, project, runId } = await claimRun();
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: organization.id,
      projectId: project.id,
      key: "greeting",
      sourceText: "Hello",
      normalizedSourceText: "hello",
    });
    const input = { runId, organizationId: organization.id, projectId: project.id };

    await expect(stopTranslationQaRun(input)).resolves.toEqual({ ok: true });

    const [run] = await db
      .select({
        status: schema.translationQaRuns.status,
        errorCode: schema.translationQaRuns.errorCode,
        completedAt: schema.translationQaRuns.completedAt,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(run).toMatchObject({ status: "failed", errorCode: "qa_scan_cancelled" });
    expect(run?.completedAt).toBeInstanceOf(Date);

    // The workflow's next steps see the run is no longer running and do nothing.
    await expect(scanTranslationQaPage({ ...input, afterKeyId: null })).resolves.toEqual({
      done: true,
      stopped: true,
    });
    await expect(completeTranslationQaScan(input)).resolves.toEqual({
      ok: true,
      alreadyCompleted: true,
    });
    // The member chose to stop it, so QA managers get no failure alert.
    const notifications = await db
      .select({ id: schema.issueNotifications.id })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.qaRunId, runId));
    expect(notifications).toEqual([]);

    await expect(
      claimTranslationQaRun({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        createdByUserId: user.id,
      }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("does not stop a scan that already ended or belongs to another project", async () => {
    const { organization, runId } = await claimRun();
    const other = await claimRun();

    await expect(
      stopTranslationQaRun({ runId, organizationId: organization.id, projectId: other.project.id }),
    ).resolves.toEqual({ ok: false, code: "scan_not_running" });

    await failTranslationQaRun({
      runId: other.runId,
      errorCode: "qa_scan_failed",
      errorMessage: "",
    });
    await expect(
      stopTranslationQaRun({
        runId: other.runId,
        organizationId: other.organization.id,
        projectId: other.project.id,
      }),
    ).resolves.toEqual({ ok: false, code: "scan_not_running" });
    const [run] = await db
      .select({ errorCode: schema.translationQaRuns.errorCode })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, other.runId));
    expect(run?.errorCode).toBe("qa_scan_failed");
  });
});

describe("run-project-qa-scan notifications", () => {
  async function setupNativeProject() {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    return { organization, user, project };
  }

  async function insertPreviousSucceededRun(input: {
    organizationId: string;
    projectId: string;
    errorCount: number;
  }) {
    const earlier = new Date(Date.now() - 60_000);
    await db.insert(schema.translationQaRuns).values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      trigger: "scheduled",
      status: "succeeded",
      errorCount: input.errorCount,
      summary: emptyTranslationQaSummary(),
      createdAt: earlier,
      completedAt: earlier,
    });
  }

  async function qaNotifications(runId: string) {
    return db
      .select({
        recipientUserId: schema.issueNotifications.recipientUserId,
        issueId: schema.issueNotifications.issueId,
        type: schema.issueNotifications.type,
        payload: schema.issueNotifications.payload,
      })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.qaRunId, runId));
  }

  it("notifies QA managers once when a scan finds more errors than the previous scan", async () => {
    const { organization, user, project } = await setupNativeProject();
    await insertPreviousSucceededRun({
      organizationId: organization.id,
      projectId: project.id,
      errorCount: 1,
    });
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning({ id: schema.projectTranslationKeys.id });
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }
    const finding = {
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      key: "greeting",
      checkType: "not_localized" as const,
      severity: "error" as const,
      category: "qa",
      message: "Missing translation",
      relatedTokens: [],
      sourceText: "Hello",
      targetText: "",
    };
    await db.insert(schema.translationQaFindings).values([
      { ...finding, targetLocale: "de-DE" },
      { ...finding, targetLocale: "fr-FR" },
    ]);

    const completeInput = {
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
    };
    await completeTranslationQaScan(completeInput);
    await completeTranslationQaScan(completeInput);

    expect(await qaNotifications(claimed.runId)).toEqual([
      {
        recipientUserId: user.id,
        issueId: null,
        type: "qa_errors_increased",
        payload: {
          issueTitle: "Native QA",
          projectId: project.id,
          errorCount: 2,
          errorsChange: 1,
        },
      },
    ]);
  });

  it("does not notify when a scan finds no more errors than the previous scan", async () => {
    const { organization, user, project } = await setupNativeProject();
    await insertPreviousSucceededRun({
      organizationId: organization.id,
      projectId: project.id,
      errorCount: 3,
    });
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    await completeTranslationQaScan({
      runId: claimed.runId,
      organizationId: organization.id,
      projectId: project.id,
    });

    expect(await qaNotifications(claimed.runId)).toEqual([]);
  });

  it("notifies QA managers once when a running scan fails", async () => {
    const { organization, user, project } = await setupNativeProject();
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "scheduled",
    });
    if (!claimed.ok) {
      throw new Error("expected claimed run");
    }

    const failInput = {
      runId: claimed.runId,
      errorCode: "qa_scan_failed",
      errorMessage: "Sandbox crashed.",
    };
    await failTranslationQaRun(failInput);
    await failTranslationQaRun(failInput);

    expect(await qaNotifications(claimed.runId)).toEqual([
      {
        recipientUserId: user.id,
        issueId: null,
        type: "qa_scan_failed",
        payload: {
          issueTitle: "Native QA",
          projectId: project.id,
          errorCode: "qa_scan_failed",
        },
      },
    ]);
  });
});

describe("quality estimation", () => {
  /** Scores each segment in the prompt: a changed number scores 30, anything else 95. */
  function scoringModel(): QeGenerate {
    return vi.fn<QeGenerate>(async ({ prompt }) => {
      const rows = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)) as Array<{
        id: string;
        translation: string;
      }>;
      return {
        segments: rows.map((row) => ({
          id: row.id,
          score: row.translation.includes("3 Tabletten") ? 30 : 95,
          reason: row.translation.includes("3 Tabletten") ? "Dosage changed." : "No issues found.",
          errors: [],
        })),
      };
    });
  }

  async function setUpEstimatedProject() {
    const { organization, user } = await authFixture.createLocalWorkosIdentity();
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const project = await insertProject({
      organizationId: organization.id,
      userId: user.id,
      teamId: team.id,
      source: "native",
    });
    await db
      .update(schema.projects)
      .set({
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          quality_estimate: { enabled: true, severity: "error" },
        },
        qaScoringPolicy: {
          ...DEFAULT_QA_SCORING_POLICY,
          enabled: true,
          estimationThreshold: 70,
          domain: "legal",
        },
      })
      .where(eq(schema.projects.id, project.id));
    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        [
          ["dose", "Take 2 tablets daily"],
          ["save", "Save"],
          ["empty", "Cancel"],
        ].map(([key, sourceText]) => ({
          organizationId: organization.id,
          projectId: project.id,
          key: key!,
          sourceText: sourceText!,
          normalizedSourceText: sourceText!.toLowerCase(),
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key });
    const keyId = (name: string) => keys.find((row) => row.key === name)!.id;
    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("dose"),
        targetLocale: "de-DE",
        text: "Nehmen Sie täglich 3 Tabletten",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("save"),
        targetLocale: "de-DE",
        text: "Speichern",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("empty"),
        targetLocale: "de-DE",
        text: "  ",
      },
    ]);
    const claimed = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
      createdByUserId: user.id,
    });
    if (!claimed.ok) throw new Error("expected claimed run");
    return { organization, project, runId: claimed.runId, keyId };
  }

  it("scores translated segments, flags those below the domain's threshold and summarises them", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const generate = scoringModel();
    const input = { runId, organizationId: organization.id, projectId: project.id };

    await expect(
      estimateTranslationQaQualityPage({ ...input, afterTranslationId: null, generate }),
    ).resolves.toEqual({ done: true });
    expect(generate).toHaveBeenCalledTimes(1);

    const estimates = await db
      .select({
        translationKeyId: schema.translationQualityEstimates.translationKeyId,
        score: schema.translationQualityEstimates.score,
        domain: schema.translationQualityEstimates.domain,
      })
      .from(schema.translationQualityEstimates)
      .where(eq(schema.translationQualityEstimates.projectId, project.id));
    expect(estimates).toHaveLength(2);
    expect(estimates.find((row) => row.translationKeyId === keyId("dose"))).toMatchObject({
      score: 30,
      domain: "legal",
    });

    const findings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        checkType: schema.translationQaFindings.checkType,
        severity: schema.translationQaFindings.severity,
        message: schema.translationQaFindings.message,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(findings).toEqual([
      {
        translationKeyId: keyId("dose"),
        checkType: "quality_estimate",
        severity: "error",
        message: "Estimated quality 30/100, below the threshold of 85. Dosage changed.",
      },
    ]);

    // A retried step reuses stored estimates and does not duplicate findings.
    const retry = scoringModel();
    await estimateTranslationQaQualityPage({ ...input, afterTranslationId: null, generate: retry });
    expect(retry).not.toHaveBeenCalled();
    const afterRetry = await db
      .select({ id: schema.translationQaFindings.id })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(afterRetry).toHaveLength(1);

    await completeTranslationQaScan(input);
    const [completed] = await db
      .select({
        summary: schema.translationQaRuns.summary,
        errorCount: schema.translationQaRuns.errorCount,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(completed?.errorCount).toBe(1);
    expect(completed?.summary.qualityDomain).toBe("legal");
    expect(completed?.summary.estimation).toEqual({
      threshold: 85,
      domain: "legal",
      segmentCount: 2,
      estimatedCount: 2,
      averageScore: 62.5,
      belowThresholdCount: 1,
      byLocale: {
        "de-DE": { segmentCount: 2, estimatedCount: 2, averageScore: 62.5, belowThresholdCount: 1 },
      },
    });
    // The whitespace-only translation is missing, so its word is left out of the score.
    expect(scoreRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runId,
        wordCountByLocale: { "de-DE": 5 },
        totalWordCountByLocale: { "de-DE": 6 },
      }),
    );
  });

  it("turns each MQM error the annotator marks into its own finding", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const generate = vi.fn<QeGenerate>(async ({ prompt }) => {
      const rows = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)) as Array<{
        id: string;
        translation: string;
      }>;
      return {
        segments: rows.map((row) => ({
          id: row.id,
          score: row.translation.includes("3 Tabletten") ? 40 : 95,
          reason: "Checked.",
          errors: row.translation.includes("3 Tabletten")
            ? [
                {
                  text: "3 Tabletten",
                  dimension: "accuracy" as const,
                  subcategory: "mistranslation",
                  severity: "critical" as const,
                  explanation: "Dosage changed from 2 to 3.",
                },
                {
                  // Words not in the translation and a subcategory of another dimension.
                  text: "täglich zweimal",
                  dimension: "style" as const,
                  subcategory: "omission",
                  severity: "minor" as const,
                  explanation: "Awkward word order.",
                },
              ]
            : [],
        })),
      };
    });
    await estimateTranslationQaQualityPage({ ...input, afterTranslationId: null, generate });
    expect(vi.mocked(generate).mock.calls[0]![0].prompt).toContain("audience_appropriateness");

    const findings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        severity: schema.translationQaFindings.severity,
        message: schema.translationQaFindings.message,
        relatedTokens: schema.translationQaFindings.relatedTokens,
        origin: schema.translationQaFindings.origin,
        mqmDimension: schema.translationQaFindings.mqmDimension,
        mqmSubcategory: schema.translationQaFindings.mqmSubcategory,
        mqmSeverity: schema.translationQaFindings.mqmSeverity,
        spanStart: schema.translationQaFindings.spanStart,
        spanEnd: schema.translationQaFindings.spanEnd,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(findings).toHaveLength(2);
    expect(findings).toEqual(
      expect.arrayContaining([
        {
          translationKeyId: keyId("dose"),
          severity: "error",
          message: "Dosage changed from 2 to 3.",
          relatedTokens: ["3 Tabletten"],
          origin: "ai",
          mqmDimension: "accuracy",
          mqmSubcategory: "mistranslation",
          mqmSeverity: "critical",
          // "Nehmen Sie täglich 3 Tabletten"
          spanStart: 19,
          spanEnd: 30,
        },
        {
          translationKeyId: keyId("dose"),
          severity: "warning",
          message: "Awkward word order.",
          relatedTokens: [],
          origin: "ai",
          mqmDimension: "style",
          mqmSubcategory: null,
          mqmSeverity: "minor",
          spanStart: null,
          spanEnd: null,
        },
      ]),
    );

    // The marked errors are cached with the estimate, so a retry rebuilds the same findings.
    const retry = scoringModel();
    await estimateTranslationQaQualityPage({ ...input, afterTranslationId: null, generate: retry });
    expect(retry).not.toHaveBeenCalled();
    const afterRetry = await db
      .select({ id: schema.translationQaFindings.id })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(afterRetry).toHaveLength(2);
  });

  it("carries a reviewer's marked errors and reclassifications into the next scan", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const [olderRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        summary: emptyTranslationQaSummary(),
      })
      .returning({ id: schema.translationQaRuns.id });
    const segment = {
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: keyId("dose"),
      key: "dose",
      targetLocale: "de-DE",
      category: "mqm",
      sourceText: "Take 2 tablets daily",
      targetText: "Nehmen Sie täglich 3 Tabletten",
    };
    const classifiedAt = new Date("2026-11-01T00:00:00Z");
    const [, , stale] = await db
      .insert(schema.translationQaFindings)
      .values([
        // Still matches the stored translation: carried.
        {
          ...segment,
          runId: olderRun!.id,
          checkType: "reviewer_annotation",
          severity: "error",
          message: "Wrong dosage",
          origin: "reviewer",
          mqmDimension: "accuracy",
          mqmSeverity: "critical",
          spanStart: 19,
          spanEnd: 30,
          classifiedAt,
        },
        // An automatic finding a reviewer downgraded to neutral.
        {
          ...segment,
          runId: olderRun!.id,
          checkType: "numbers_mismatch",
          severity: "error",
          category: "qa",
          message: "Numbers differ",
          mqmDimension: "accuracy",
          mqmSeverity: "neutral",
          classifiedAt,
        },
        // Marked on an older translation: not carried into this scan.
        {
          ...segment,
          runId: olderRun!.id,
          checkType: "reviewer_annotation",
          severity: "warning",
          message: "Old wording",
          targetText: "Nehmen Sie 3 Tabletten",
          origin: "reviewer",
          mqmDimension: "style",
          mqmSeverity: "minor",
          classifiedAt,
        },
      ])
      .returning({ id: schema.translationQaFindings.id });
    // This scan finds the same numbers problem again.
    await db.insert(schema.translationQaFindings).values({
      ...segment,
      runId,
      checkType: "numbers_mismatch",
      severity: "error",
      category: "qa",
      message: "Numbers differ",
    });

    await completeTranslationQaScan({
      runId,
      organizationId: organization.id,
      projectId: project.id,
    });

    const current = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        message: schema.translationQaFindings.message,
        origin: schema.translationQaFindings.origin,
        mqmSeverity: schema.translationQaFindings.mqmSeverity,
        spanStart: schema.translationQaFindings.spanStart,
        classifiedAt: schema.translationQaFindings.classifiedAt,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(current).toEqual(
      expect.arrayContaining([
        {
          checkType: "reviewer_annotation",
          message: "Wrong dosage",
          origin: "reviewer",
          mqmSeverity: "critical",
          spanStart: 19,
          classifiedAt,
        },
        {
          checkType: "numbers_mismatch",
          message: "Numbers differ",
          origin: "automatic",
          mqmSeverity: "neutral",
          spanStart: null,
          classifiedAt,
        },
      ]),
    );
    expect(current).toHaveLength(2);
    const [staleRow] = await db
      .select({ status: schema.translationQaFindings.status })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.id, stale!.id));
    expect(staleRow?.status).toBe("open");
    const [run] = await db
      .select({ findingCount: schema.translationQaRuns.findingCount })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(run?.findingCount).toBe(2);
  });

  it("re-estimates a segment whose translation changed", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      generate: scoringModel(),
    });
    await db
      .update(schema.projectTranslations)
      .set({ text: "Nehmen Sie täglich 2 Tabletten" })
      .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));

    const generate = scoringModel();
    await estimateTranslationQaQualityPage({ ...input, afterTranslationId: null, generate });
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = vi.mocked(generate).mock.calls[0]![0].prompt;
    expect(prompt).toContain("2 Tabletten");
    expect(prompt).not.toContain("Speichern");
    const findings = await db
      .select({ id: schema.translationQaFindings.id })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(findings).toHaveLength(0);
  });

  it("marks the run incomplete when the estimator fails, and keeps older estimate findings open", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const [olderRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        summary: emptyTranslationQaSummary(),
      })
      .returning({ id: schema.translationQaRuns.id });
    const [older] = await db
      .insert(schema.translationQaFindings)
      .values({
        runId: olderRun!.id,
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("dose"),
        key: "dose",
        targetLocale: "de-DE",
        checkType: "quality_estimate",
        severity: "error",
        category: "qa",
        message: "Estimated quality 30/100, below the threshold of 85. Dosage changed.",
        sourceText: "Take 2 tablets daily",
        targetText: "Nehmen Sie täglich 3 Tabletten",
      })
      .returning({ id: schema.translationQaFindings.id });

    const failing = vi.fn<QeGenerate>(async () => {
      throw new Error("model down");
    });
    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      generate: failing,
    });
    await completeTranslationQaScan(input);

    const [completed] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(completed?.summary.estimationIncomplete).toBe(true);
    expect(completed?.summary.estimation).toMatchObject({ segmentCount: 2, estimatedCount: 0 });
    const [olderRow] = await db
      .select({ status: schema.translationQaFindings.status })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.id, older!.id));
    expect(olderRow?.status).toBe("open");
  });

  it("does not call a model without AI credit, and keeps earlier estimates and findings", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      generate: scoringModel(),
    });
    await completeTranslationQaScan(input);
    await db
      .update(schema.projectTranslations)
      .set({ text: "Nehmen Sie heute 3 Tabletten" })
      .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));
    const next = await claimTranslationQaRun({
      organizationId: organization.id,
      projectId: project.id,
      trigger: "manual",
    });
    if (!next.ok) throw new Error("expected claimed run");

    const allowed = vi
      .spyOn(aiFeatures, "ensureAiFeaturesAllowed")
      .mockResolvedValue(err({ code: "ai_credit_exhausted", message: "No AI credit left" }));
    const generate = scoringModel();
    const decide = vi.fn<QeDecide>();
    try {
      await estimateTranslationQaQualityPage({
        ...input,
        runId: next.runId,
        afterTranslationId: null,
        generate,
        decide,
      });
    } finally {
      allowed.mockRestore();
    }
    await completeTranslationQaScan({ ...input, runId: next.runId });

    expect(generate).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
    const [completed] = await db
      .select({
        status: schema.translationQaRuns.status,
        summary: schema.translationQaRuns.summary,
      })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, next.runId));
    expect(completed).toMatchObject({
      status: "succeeded",
      summary: { estimationIncomplete: true, estimation: { segmentCount: 2, estimatedCount: 1 } },
    });
    const older = await db
      .select({ status: schema.translationQaFindings.status })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(older).toEqual([{ status: "open" }]);
  });

  it("does not check AI credit when every estimate is still valid", async () => {
    const { organization, project, runId } = await setUpEstimatedProject();
    const page = {
      runId,
      organizationId: organization.id,
      projectId: project.id,
      afterTranslationId: null,
    };
    await estimateTranslationQaQualityPage({ ...page, generate: scoringModel() });
    const allowed = vi.spyOn(aiFeatures, "ensureAiFeaturesAllowed");
    try {
      await estimateTranslationQaQualityPage({ ...page, generate: scoringModel() });
      expect(allowed).not.toHaveBeenCalled();
    } finally {
      allowed.mockRestore();
    }
  });

  it.each([
    { code: "ai_credit_exhausted" as const, asked: 1 },
    { code: "ai_features_required" as const, asked: 0 },
  ])("asks the workspace's own model $asked times after $code", async ({ code, asked }) => {
    const { organization, project, runId } = await setUpEstimatedProject();
    const model = new MockLanguageModelV3({
      doGenerate: async ({ prompt }) => {
        const text = prompt.flatMap(({ content }) =>
          typeof content === "string"
            ? [content]
            : content.flatMap((part) => (part.type === "text" ? [part.text] : [])),
        );
        const answer = await scoringModel()({ prompt: text.join("") });
        return {
          content: [{ type: "text", text: JSON.stringify(answer) }],
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: { total: 4, noCache: 4, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 2, text: 2, reasoning: undefined },
          },
          warnings: [],
        };
      },
    });
    const resolved = vi
      .spyOn(organizationLanguageModel, "resolveHyperlocaliseAgentLanguageModel")
      .mockResolvedValue({ model, modelId: "openai/own-model", source: "openai" });
    const allowed = vi
      .spyOn(aiFeatures, "ensureAiFeaturesAllowed")
      .mockResolvedValue(err({ code, message: "Refused" }));
    const decide = vi.fn<QeDecide>();
    try {
      await estimateTranslationQaQualityPage({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        afterTranslationId: null,
        decide,
      });
    } finally {
      resolved.mockRestore();
      allowed.mockRestore();
    }
    // The classifier always runs on our gateway, so it would spend AI credit.
    expect(decide).not.toHaveBeenCalled();
    expect(model.doGenerateCalls).toHaveLength(asked);
    const [run] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(run?.summary.estimationIncomplete ?? false).toBe(asked === 0);
  });

  it("does nothing when the check is off", async () => {
    const { organization, project, runId } = await setUpEstimatedProject();
    await db
      .update(schema.translationQaRuns)
      .set({ checkPolicy: DEFAULT_QA_POLICY })
      .where(eq(schema.translationQaRuns.id, runId));
    const generate = scoringModel();
    await expect(
      estimateTranslationQaQualityPage({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        afterTranslationId: null,
        generate,
      }),
    ).resolves.toEqual({ done: true });
    expect(generate).not.toHaveBeenCalled();
  });

  it("bills the estimator's tokens as quality-estimate AI credit", async () => {
    const track = vi.spyOn(agentRuntimeUsage, "trackAiCallTokenUsage").mockResolvedValue(undefined);
    const { organization, project, runId } = await setUpEstimatedProject();
    const usage = { inputTokens: 40, outputTokens: 12, totalTokens: 52 };
    const generate: QeGenerate = vi.fn(async ({ onUsage, prompt }) => {
      onUsage?.(usage);
      return scoringModel()({ prompt });
    });

    try {
      await estimateTranslationQaQualityPage({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        afterTranslationId: null,
        generate,
      });

      expect(track).toHaveBeenCalledWith({
        organizationId: organization.id,
        source: "translation_qa_quality_estimate",
        lineItemId: "ai.check.tokens",
        tokenUsage: usage,
        modelId: hyperlocaliseManagedGatewayModelId,
        credentialSource: "gateway",
        projectId: project.id,
      });
    } finally {
      track.mockRestore();
    }
  });

  it("does not bill when quality estimation is off", async () => {
    const track = vi.spyOn(agentRuntimeUsage, "trackAiCallTokenUsage").mockResolvedValue(undefined);
    const { organization, project, runId } = await setUpEstimatedProject();
    await db
      .update(schema.translationQaRuns)
      .set({ checkPolicy: DEFAULT_QA_POLICY })
      .where(eq(schema.translationQaRuns.id, runId));

    try {
      await estimateTranslationQaQualityPage({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        afterTranslationId: null,
        generate: scoringModel(),
      });
      expect(track).not.toHaveBeenCalled();
    } finally {
      track.mockRestore();
    }
  });
  type Verdict = { level: number; severity: string; dimensions?: string[] };

  /** A decision model that answers each segment in the state with `verdict(translation)`. */
  function classifier(verdict: (translation: string) => Verdict) {
    return vi.fn<QeDecide>(async ({ state, questions }) => {
      const json = state.find((part) => part.type === "json") as unknown as {
        value: Array<{ id: string; translation: string }>;
      };
      const answers: Record<string, unknown> = {};
      json.value.forEach((row, index) => {
        const { level, severity, dimensions = [] } = verdict(row.translation);
        answers[`s${index}_quality`] = { type: "score", score: level };
        answers[`s${index}_severity`] = { type: "choice", choice: severity };
        for (const id of Object.keys(questions)) {
          const prefix = `s${index}_`;
          if (!id.startsWith(prefix) || id === `${prefix}quality` || id === `${prefix}severity`) {
            continue;
          }
          const dimension = id.slice(prefix.length);
          answers[id] = {
            type: "boolean",
            probability: dimensions.includes(dimension) ? 0.9 : 0.1,
          };
        }
      });
      return {
        answers,
        usage: { inputTokens: 900, outputTokens: 0, totalTokens: 900 },
        response: { modelId: "typesafe-ai/jev" },
      };
    });
  }

  const dosageVerdict = (translation: string): Verdict =>
    translation.includes("3 Tabletten")
      ? { level: 0, severity: "critical", dimensions: ["accuracy"] }
      : { level: 4, severity: "none" };

  it("scores every segment with the classifier and explains only flagged ones", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const decide = classifier(dosageVerdict);
    const generate = scoringModel();

    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      decide,
      generate,
    });

    expect(decide).toHaveBeenCalledTimes(1);
    expect(decide.mock.calls[0]![0].model).toBe("typesafe-ai/jev");
    expect(generate).toHaveBeenCalledTimes(1);
    const prompt = vi.mocked(generate).mock.calls[0]![0].prompt;
    expect(prompt).toContain("3 Tabletten");
    expect(prompt).not.toContain("Speichern");

    const estimates = await db
      .select({
        translationKeyId: schema.translationQualityEstimates.translationKeyId,
        score: schema.translationQualityEstimates.score,
        reason: schema.translationQualityEstimates.reason,
        estimatorVersion: schema.translationQualityEstimates.estimatorVersion,
      })
      .from(schema.translationQualityEstimates)
      .where(eq(schema.translationQualityEstimates.projectId, project.id));
    expect(estimates).toHaveLength(2);
    // The classifier owns the score; the language model writes the reason.
    expect(estimates.find((row) => row.translationKeyId === keyId("dose"))).toMatchObject({
      score: 25,
      reason: "Dosage changed.",
      estimatorVersion: 3,
    });
    expect(estimates.find((row) => row.translationKeyId === keyId("save"))).toMatchObject({
      score: 97,
      reason: "No issues found.",
    });

    const findings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        message: schema.translationQaFindings.message,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(findings).toEqual([
      {
        translationKeyId: keyId("dose"),
        message: "Estimated quality 25/100, below the threshold of 85. Dosage changed.",
      },
    ]);
  });

  it("asks for the errors of a stored estimate that a raised threshold turns into a finding", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const scan = async (generate: QeGenerate) => {
      const decide = classifier((translation) => ({
        level: translation.includes("3 Tabletten") ? 3 : 4,
        severity: translation.includes("3 Tabletten") ? "minor" : "none",
        dimensions: translation.includes("3 Tabletten") ? ["accuracy"] : [],
      }));
      await estimateTranslationQaQualityPage({
        ...input,
        afterTranslationId: null,
        decide,
        generate,
      });
      const findings = await db
        .select({
          translationKeyId: schema.translationQaFindings.translationKeyId,
          message: schema.translationQaFindings.message,
        })
        .from(schema.translationQaFindings)
        .where(eq(schema.translationQaFindings.runId, runId));
      return {
        decisions: decide.mock.calls.length,
        findings: new Map(findings.map((row) => [row.translationKeyId, row.message])),
      };
    };
    const raiseThreshold = async (estimationThreshold: number) => {
      const [current] = await db
        .select({ policy: schema.projects.qaScoringPolicy })
        .from(schema.projects)
        .where(eq(schema.projects.id, project.id));
      await db
        .update(schema.projects)
        .set({ qaScoringPolicy: { ...current!.policy!, estimationThreshold } })
        .where(eq(schema.projects.id, project.id));
    };

    // 88 and 97 are above the 85 of legal content, so nobody asks for errors.
    const unused = scoringModel();
    expect(await scan(unused)).toEqual({ decisions: 1, findings: new Map() });
    expect(unused).not.toHaveBeenCalled();

    await raiseThreshold(90);
    // While the model is down, the stored score still gives a finding.
    const down = await scan(async () => {
      throw new Error("model down");
    });
    expect([...down.findings.keys()]).toEqual([keyId("dose")]);
    const dose = "Estimated quality 88/100, below the threshold of 90. Dosage changed.";
    const explain = scoringModel();
    expect(await scan(explain)).toEqual({
      decisions: 1,
      findings: new Map([[keyId("dose"), dose]]),
    });
    expect(vi.mocked(explain).mock.calls[0]![0].prompt).not.toContain("Speichern");

    // The model finds nothing in "Speichern", which the finding says and no scan asks again.
    await raiseThreshold(98);
    const expected = new Map([
      [keyId("dose"), dose.replace("of 90", "of 98")],
      [
        keyId("save"),
        "Estimated quality 97/100, below the threshold of 98. The estimate is low, but no single error was marked.",
      ],
    ]);
    expect(await scan(scoringModel())).toEqual({ decisions: 1, findings: expected });
    expect(await scan(scoringModel())).toEqual({ decisions: 0, findings: expected });
  });

  it("keeps the classifier's flags when the explanation fails, and asks again next scan", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const failing = vi.fn<QeGenerate>(async () => {
      throw new Error("model down");
    });

    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      decide: classifier(dosageVerdict),
      generate: failing,
    });

    const findings = await db
      .select({
        translationKeyId: schema.translationQaFindings.translationKeyId,
        severity: schema.translationQaFindings.severity,
        mqmDimension: schema.translationQaFindings.mqmDimension,
        mqmSeverity: schema.translationQaFindings.mqmSeverity,
        spanStart: schema.translationQaFindings.spanStart,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, runId));
    expect(findings).toEqual([
      {
        translationKeyId: keyId("dose"),
        severity: "error",
        mqmDimension: "accuracy",
        mqmSeverity: "critical",
        spanStart: null,
      },
    ]);
    // Only the clean segment is stored; the flagged one is classified again next time.
    const stored = await db
      .select({ translationKeyId: schema.translationQualityEstimates.translationKeyId })
      .from(schema.translationQualityEstimates)
      .where(eq(schema.translationQualityEstimates.projectId, project.id));
    expect(stored).toEqual([{ translationKeyId: keyId("save") }]);

    await completeTranslationQaScan(input);
    const [completed] = await db
      .select({ summary: schema.translationQaRuns.summary })
      .from(schema.translationQaRuns)
      .where(eq(schema.translationQaRuns.id, runId));
    expect(completed?.summary.estimationIncomplete).toBe(true);
  });

  it("sends bound screenshots to the image decision model when the workspace turns it on", async () => {
    const { organization, project, runId, keyId } = await setUpEstimatedProject();
    const input = { runId, organizationId: organization.id, projectId: project.id };
    const decide = classifier(dosageVerdict);
    const screenshot: QeVisualContext = {
      data: new Uint8Array([137, 80, 78, 71]),
      mediaType: "image/png",
      screenshotId: "shot-1",
      marker: { left: 10, top: 20, width: 30, height: 5 },
      figmaFrame: null,
    };
    const loadVisualContext = vi.fn(async () => new Map([[keyId("save"), screenshot]]));

    await estimateTranslationQaQualityPage({
      ...input,
      afterTranslationId: null,
      decide,
      generate: scoringModel(),
      visualContextEnabled: async () => true,
      loadVisualContext,
    });

    expect(loadVisualContext).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: organization.id, projectId: project.id }),
    );
    // Text-only and visual segments go in separate calls, so text stays on the cheaper model.
    const calls = decide.mock.calls.map(([call]) => call);
    expect(calls.map((call) => call.model).sort()).toEqual([
      "google/gemini-decision-2",
      "typesafe-ai/jev",
    ]);
    const visualCall = calls.find((call) => call.model === "google/gemini-decision-2")!;
    expect(visualCall.state).toContainEqual(
      expect.objectContaining({ type: "file", mediaType: "image/png" }),
    );
    const textCall = calls.find((call) => call.model === "typesafe-ai/jev")!;
    expect(textCall.state.some((part) => part.type === "file")).toBe(false);
  });

  it("does not load screenshots when the workspace has not turned visual context on", async () => {
    const { organization, project, runId } = await setUpEstimatedProject();
    const loadVisualContext = vi.fn(async () => new Map<string, QeVisualContext>());

    await estimateTranslationQaQualityPage({
      runId,
      organizationId: organization.id,
      projectId: project.id,
      afterTranslationId: null,
      decide: classifier(dosageVerdict),
      generate: scoringModel(),
      loadVisualContext,
    });

    expect(resolveWorkspaceQeVisualContextFlag).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
    expect(loadVisualContext).not.toHaveBeenCalled();
  });

  it("bills the classifier's tokens against the model that answered", async () => {
    const track = vi.spyOn(agentRuntimeUsage, "trackAiCallTokenUsage").mockResolvedValue(undefined);
    const { organization, project, runId } = await setUpEstimatedProject();

    try {
      await estimateTranslationQaQualityPage({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        afterTranslationId: null,
        decide: classifier(dosageVerdict),
        generate: scoringModel(),
      });

      expect(track).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: organization.id,
          source: "translation_qa_quality_estimate",
          modelId: "typesafe-ai/jev",
          credentialSource: "gateway",
          tokenUsage: expect.objectContaining({ inputTokens: 900 }),
        }),
      );
    } finally {
      track.mockRestore();
    }
  });

  describe("grammar", () => {
    const wrongArticle: Omit<GrammarModelOutput["mistakes"][number], "id"> = {
      kind: "grammar",
      text: "3 Tabletten",
      suggestion: "3 Tablette",
      explanation: "Number.",
    };

    /** Reports `mistake` in every string that has its words. */
    function grammarModel(...mistakes: (typeof wrongArticle)[]) {
      return vi.fn<GrammarGenerate>(async ({ prompt }) => {
        const groups = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)) as Array<{
          strings: Array<{ id: number; translation: string }>;
        }>;
        return {
          mistakes: groups
            .flatMap(({ strings }) => strings)
            .flatMap(({ id, translation }) =>
              (mistakes.length > 0 ? mistakes : [wrongArticle])
                .filter((mistake) => translation.includes(mistake.text))
                .map((mistake) => ({ id, ...mistake })),
            ),
        };
      });
    }

    async function setUpGrammar(policy: Partial<QaCheckPolicy> = {}) {
      const setUp = await setUpEstimatedProject();
      const checkPolicy: QaCheckPolicy = {
        ...DEFAULT_QA_POLICY,
        grammar: { enabled: true, severity: "warning" },
        ...policy,
      };
      await db
        .update(schema.projects)
        .set({ qaCheckPolicy: checkPolicy })
        .where(eq(schema.projects.id, setUp.project.id));
      await db
        .update(schema.translationQaRuns)
        .set({ checkPolicy })
        .where(eq(schema.translationQaRuns.id, setUp.runId));
      const input = {
        runId: setUp.runId,
        organizationId: setUp.organization.id,
        projectId: setUp.project.id,
      };
      return { ...setUp, input, page: { ...input, afterTranslationId: null } };
    }

    const findingsOf = (runId: string) =>
      db
        .select()
        .from(schema.translationQaFindings)
        .where(eq(schema.translationQaFindings.runId, runId));
    const summaryOf = async (runId: string) =>
      (
        await db
          .select({ summary: schema.translationQaRuns.summary })
          .from(schema.translationQaRuns)
          .where(eq(schema.translationQaRuns.id, runId))
      )[0]!.summary;

    async function startNextRun(input: { organizationId: string; projectId: string }) {
      const claimed = await claimTranslationQaRun({
        ...input,
        trigger: "manual",
        createdByUserId: null,
      });
      if (!claimed.ok) throw new Error("expected claimed run");
      return claimed.runId;
    }

    it("reports the wrong words with a fix, without estimating the quality", async () => {
      const { page, runId, keyId } = await setUpGrammar();
      const generate = scoringModel();
      const generateGrammar = grammarModel();
      await expect(
        estimateTranslationQaQualityPage({ ...page, generate, generateGrammar }),
      ).resolves.toEqual({ done: true });

      expect(generate).not.toHaveBeenCalled();
      expect(generateGrammar).toHaveBeenCalledTimes(1);
      // One word has no grammar to check, so it is not paid for.
      expect(generateGrammar.mock.calls[0]![0].prompt).not.toContain("Speichern");
      expect(await findingsOf(runId)).toEqual([
        expect.objectContaining({
          translationKeyId: keyId("dose"),
          checkType: "grammar",
          severity: "warning",
          origin: "ai",
          message: "Number. Suggestion: 3 Tablette",
          relatedTokens: ["3 Tabletten", "3 Tablette"],
          mqmDimension: "linguistic_conventions",
          mqmSubcategory: "grammar",
          mqmSeverity: null,
          spanStart: 19,
          spanEnd: 30,
        }),
      ]);
      expect(await summaryOf(runId)).not.toHaveProperty("grammarIncomplete");
    });

    it("asks again only about strings that changed", async () => {
      const { input, page, keyId } = await setUpGrammar();
      await estimateTranslationQaQualityPage({ ...page, generateGrammar: grammarModel() });
      await completeTranslationQaScan(input);

      const secondRun = await startNextRun(input);
      const unchanged = grammarModel();
      await estimateTranslationQaQualityPage({
        ...page,
        runId: secondRun,
        generateGrammar: unchanged,
      });
      expect(unchanged).not.toHaveBeenCalled();
      expect(await findingsOf(secondRun)).toHaveLength(1);
      await completeTranslationQaScan({ ...input, runId: secondRun });

      await db
        .update(schema.projectTranslations)
        .set({ text: "Nehmen Sie täglich 2 Tabletten" })
        .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));
      const thirdRun = await startNextRun(input);
      const changed = grammarModel();
      await estimateTranslationQaQualityPage({
        ...page,
        runId: thirdRun,
        generateGrammar: changed,
      });
      expect(changed).toHaveBeenCalledTimes(1);
      await completeTranslationQaScan({ ...input, runId: thirdRun });
      const statuses = (await findingsOf(secondRun)).map(({ status }) => status);
      expect(statuses).toEqual(["resolved"]);
    });

    it("does not report a word that the spelling check flagged", async () => {
      const { organization, project, page, runId, keyId } = await setUpGrammar();
      const [dose] = await db
        .select({ id: schema.projectTranslations.id })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));
      await db.insert(schema.translationQaFindings).values({
        runId,
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("dose"),
        translationId: dose!.id,
        key: "dose",
        targetLocale: "de-DE",
        checkType: "spelling",
        severity: "warning",
        category: "spelling",
        message: "Misspelled",
        relatedTokens: ["Tabletten", "Tablette"],
        sourceText: "Take 2 tablets daily",
        targetText: "Nehmen Sie täglich 3 Tabletten",
      });
      await estimateTranslationQaQualityPage({ ...page, generateGrammar: grammarModel() });
      expect((await findingsOf(runId)).map(({ checkType }) => checkType)).toEqual(["spelling"]);
    });

    describe("spelling in Japanese", () => {
      const text = "お客様の以見を入力してください";
      const wrongKanji = {
        kind: "spelling" as const,
        text: "以見",
        suggestion: "意見",
        explanation: "Wrong kanji.",
      };

      async function setUpJapanese(policy: Partial<QaCheckPolicy> = {}) {
        const setUp = await setUpGrammar({
          spelling: { enabled: true, severity: "warning", ai: true },
          ...policy,
        });
        await db
          .update(schema.projects)
          .set({ targetLocales: ["ja-JP"] })
          .where(eq(schema.projects.id, setUp.project.id));
        await db
          .update(schema.projectTranslations)
          .set({ targetLocale: "ja-JP", text })
          .where(eq(schema.projectTranslations.translationKeyId, setUp.keyId("dose")));
        // The spellchecker says that it has no dictionary for the language.
        const skipSpelling = (runId: string) =>
          db
            .update(schema.translationQaRuns)
            .set({
              summary: sql`jsonb_set(${schema.translationQaRuns.summary}, '{skippedChecksByLocale}', '{"ja-JP":["spelling"]}')`,
            })
            .where(eq(schema.translationQaRuns.id, runId));
        await skipSpelling(setUp.runId);
        return { ...setUp, skipSpelling };
      }

      it("reports a wrong character as spelling, and no longer says it was skipped", async () => {
        const { page, runId } = await setUpJapanese({
          spelling: { enabled: true, severity: "error", ai: true },
        });
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: grammarModel(wrongKanji),
        });
        expect(await findingsOf(runId)).toEqual([
          expect.objectContaining({
            checkType: "spelling",
            severity: "error",
            category: "spelling",
            origin: "ai",
            message: "Wrong kanji. Suggestion: 意見",
            relatedTokens: ["以見", "意見"],
            mqmSubcategory: "spelling",
          }),
        ]);
        expect((await summaryOf(runId)).skippedChecksByLocale).toEqual({});
      });

      it("closes a finding once the character is corrected, but not when the model fails", async () => {
        const { input, page, runId, keyId, skipSpelling } = await setUpJapanese();
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: grammarModel(wrongKanji),
        });
        await completeTranslationQaScan(input);
        await db
          .update(schema.projectTranslations)
          .set({ text: text.replace("以見", "意見") })
          .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));

        const scan = async (generateGrammar: GrammarGenerate) => {
          const nextRun = await startNextRun(input);
          await skipSpelling(nextRun);
          await estimateTranslationQaQualityPage({ ...page, runId: nextRun, generateGrammar });
          await completeTranslationQaScan({ ...input, runId: nextRun });
          const [finding] = await findingsOf(runId);
          const { skippedChecksByLocale } = await summaryOf(nextRun);
          return { status: finding!.status, skippedChecksByLocale };
        };
        expect(await scan(vi.fn().mockRejectedValue(new Error("model down")))).toEqual({
          status: "open",
          skippedChecksByLocale: { "ja-JP": ["spelling"] },
        });
        expect(await scan(grammarModel(wrongKanji))).toEqual({
          status: "resolved",
          skippedChecksByLocale: {},
        });
      });

      it("does not need the grammar check, and then reports no grammar", async () => {
        const { page, runId } = await setUpJapanese({
          grammar: { enabled: false, severity: "warning" },
        });
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: grammarModel(wrongKanji, {
            ...wrongKanji,
            kind: "grammar",
            text: "入力し",
            suggestion: "ご入力",
          }),
        });
        expect((await findingsOf(runId)).map((finding) => finding.checkType)).toEqual(["spelling"]);
        expect((await summaryOf(runId)).skippedChecksByLocale).toEqual({});
      });

      it.each([
        ["AI may not read it", { enabled: true, severity: "warning", ai: false }],
        ["the project never chose AI", { enabled: true, severity: "warning" }],
        ["the spelling check is off", { enabled: false, severity: "warning", ai: true }],
      ] as const)("reports no spelling when %s", async (_name, spelling) => {
        const { page, runId } = await setUpJapanese({ spelling });
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: grammarModel(wrongKanji),
        });
        expect(await findingsOf(runId)).toEqual([]);
        expect((await summaryOf(runId)).skippedChecksByLocale).toEqual({ "ja-JP": ["spelling"] });
      });

      it("asks nothing when neither is on", async () => {
        const { page } = await setUpJapanese({
          grammar: { enabled: false, severity: "warning" },
          spelling: { enabled: true, severity: "warning", ai: false },
        });
        const generateGrammar = grammarModel(wrongKanji);
        await estimateTranslationQaQualityPage({ ...page, generateGrammar });
        expect(generateGrammar).not.toHaveBeenCalled();
      });

      it("accepts a word of the project's dictionary that the characters are part of", async () => {
        const { organization, project, page, runId } = await setUpJapanese();
        const [library] = await db
          .insert(schema.spellcheckDictionaries)
          .values({ organizationId: organization.id, name: "Names", status: "active" })
          .returning();
        await db.insert(schema.spellcheckDictionaryWords).values({
          dictionaryId: library!.id,
          locale: "ja-JP",
          word: "客様の以見",
          wordNormalized: "客様の以見",
        });
        await db.insert(schema.projectSpellcheckDictionaries).values({
          organizationId: organization.id,
          projectId: project.id,
          dictionaryId: library!.id,
          priority: 0,
        });
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: grammarModel(wrongKanji),
        });
        expect(await findingsOf(runId)).toEqual([]);
      });
    });

    it("leaves a shared mistake out of the quality estimate, and keeps its other errors", async () => {
      const { page, runId } = await setUpGrammar({
        quality_estimate: { enabled: true, severity: "error" },
      });
      const generate = vi.fn<QeGenerate>(async ({ prompt }) => {
        const rows = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2)) as Array<{
          id: string;
          translation: string;
        }>;
        const error = { severity: "minor" as const, explanation: "Wrong." };
        return {
          segments: rows.map((row) => ({
            id: row.id,
            score: 40,
            reason: "Checked.",
            errors: row.translation.includes("Tabletten")
              ? [
                  {
                    ...error,
                    text: "Tabletten",
                    dimension: "linguistic_conventions" as const,
                    subcategory: "grammar",
                  },
                  {
                    ...error,
                    text: "3 Tabletten",
                    dimension: "accuracy" as const,
                    subcategory: "mistranslation",
                  },
                ]
              : [],
          })),
        };
      });
      await estimateTranslationQaQualityPage({
        ...page,
        generate,
        generateGrammar: grammarModel(),
      });
      const dose = (await findingsOf(runId)).filter(({ key }) => key === "dose");
      expect(dose.map(({ checkType, mqmDimension }) => [checkType, mqmDimension])).toEqual(
        expect.arrayContaining([
          ["grammar", "linguistic_conventions"],
          ["quality_estimate", "accuracy"],
        ]),
      );
      expect(dose).toHaveLength(2);
    });

    it("runs each check only for the languages that have it on", async () => {
      const { page, runId } = await setUpGrammar({
        grammar: {
          enabled: true,
          severity: "warning",
          locales: { "de-de": { enabled: false, severity: "warning" } },
        },
        quality_estimate: { enabled: true, severity: "error" },
      });
      const generateGrammar = grammarModel();
      await estimateTranslationQaQualityPage({
        ...page,
        generate: scoringModel(),
        generateGrammar,
      });
      expect(generateGrammar).not.toHaveBeenCalled();
      expect((await findingsOf(runId)).map(({ checkType }) => checkType)).toEqual([
        "quality_estimate",
      ]);
    });

    it("publishes with a note and keeps older findings when the model fails", async () => {
      const { input, page, runId, keyId } = await setUpGrammar();
      await estimateTranslationQaQualityPage({ ...page, generateGrammar: grammarModel() });
      await completeTranslationQaScan(input);
      await db
        .update(schema.projectTranslations)
        .set({ text: "Nehmen Sie täglich 3 Tabletten ein" })
        .where(eq(schema.projectTranslations.translationKeyId, keyId("dose")));

      const nextRun = await startNextRun(input);
      await estimateTranslationQaQualityPage({
        ...page,
        runId: nextRun,
        generateGrammar: vi.fn<GrammarGenerate>().mockRejectedValue(new Error("model down")),
      });
      await completeTranslationQaScan({ ...input, runId: nextRun });
      expect(await summaryOf(nextRun)).toMatchObject({ grammarIncomplete: true });
      expect((await findingsOf(runId)).map(({ status }) => status)).toEqual(["open"]);
    });

    it("does not call the model when AI is switched off", async () => {
      const { project, page, runId } = await setUpGrammar();
      await db
        .update(schema.projects)
        .set({ aiDisabled: true })
        .where(eq(schema.projects.id, project.id));
      const generateGrammar = grammarModel();
      await expect(estimateTranslationQaQualityPage({ ...page, generateGrammar })).resolves.toEqual(
        { done: true },
      );
      expect(generateGrammar).not.toHaveBeenCalled();
      expect(await summaryOf(runId)).toMatchObject({ grammarIncomplete: true });
    });

    it("does not call the model without AI credit", async () => {
      const { page, runId } = await setUpGrammar();
      const allowed = vi
        .spyOn(aiFeatures, "ensureAiFeaturesAllowed")
        .mockResolvedValue(err({ code: "ai_credit_exhausted", message: "No AI credit left" }));
      const generateGrammar = grammarModel();
      try {
        await estimateTranslationQaQualityPage({ ...page, generateGrammar });
      } finally {
        allowed.mockRestore();
      }
      expect(generateGrammar).not.toHaveBeenCalled();
      expect(await summaryOf(runId)).toMatchObject({ grammarIncomplete: true });
    });

    it("bills the tokens to the workspace's AI credit", async () => {
      const track = vi
        .spyOn(agentRuntimeUsage, "trackAiCallTokenUsage")
        .mockResolvedValue(undefined);
      const { organization, project, page } = await setUpGrammar();
      const usage = { inputTokens: 40, outputTokens: 12, totalTokens: 52 };
      try {
        await estimateTranslationQaQualityPage({
          ...page,
          generateGrammar: async ({ onUsage }) => {
            onUsage?.(usage);
            return { mistakes: [] };
          },
        });
        expect(track).toHaveBeenCalledWith({
          organizationId: organization.id,
          source: "translation_qa_grammar",
          lineItemId: "ai.check.tokens",
          tokenUsage: usage,
          modelId: hyperlocaliseProofreadingModelId,
          credentialSource: "gateway",
          projectId: project.id,
        });
      } finally {
        track.mockRestore();
      }
    });

    it("records only the parts that the scan has on when the model steps give up", async () => {
      const { runId } = await setUpGrammar();
      await markTranslationQaScanIncomplete({
        runId,
        flags: { estimationIncomplete: true, grammarIncomplete: true, carryIncomplete: true },
      });
      const summary = await summaryOf(runId);
      expect(summary).toMatchObject({ grammarIncomplete: true, carryIncomplete: true });
      expect(summary).not.toHaveProperty("estimationIncomplete");
    });
  });
});
