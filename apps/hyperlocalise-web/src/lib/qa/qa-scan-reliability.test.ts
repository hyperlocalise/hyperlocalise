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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  validatePage,
  releaseScanSandbox,
  validateSegment,
  scoreRun,
  internalCheck,
  resolveWorkspaceKnowledgeFlag,
  resolveWorkspaceQaValidateLambdaFlag,
  invokeLambda,
} = vi.hoisted(() => ({
  validatePage: vi.fn(),
  releaseScanSandbox: vi.fn(async () => undefined),
  validateSegment: vi.fn(),
  scoreRun: vi.fn(),
  internalCheck: vi.fn(),
  resolveWorkspaceKnowledgeFlag: vi.fn(async () => true),
  resolveWorkspaceQaValidateLambdaFlag: vi.fn(async () => false),
  invokeLambda: vi.fn(),
}));

// The function's name is set as in production, so the workspace flag decides. It is off unless a
// test turns it on.
vi.mock("@/lib/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/env")>();
  return { ...original, env: { ...original.env, QA_VALIDATE_LAMBDA_FUNCTION: "qa-validate" } };
});

vi.mock("@/lib/aws/invoke-lambda", () => ({ invokeLambda }));

vi.mock("./validate-page-in-sandbox", () => ({
  validateQaPageInSandbox: validatePage,
  QaCliUnavailableError: class QaCliUnavailableError extends Error {},
  qaScanSandboxName: (runId: string) => `qa-scan-${runId}`,
  releaseQaScanSandbox: releaseScanSandbox,
}));

vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceKnowledgeFlag,
  resolveWorkspaceQaValidateLambdaFlag,
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    guidelines: { internalCheck },
    qaReport: { score: scoreRun, validateSegment },
  }),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import type { TranslationQaScanProgress } from "@/lib/database/schema/translation-qa";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { err, ok } from "@/lib/primitives/result/results";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";

import { emptyTranslationQaSummary } from "./qa-report-store";
import { driveTranslationQaScan, type TranslationQaScanSteps } from "./qa-scan-driver";
import {
  MAX_QA_SCAN_RESUMES,
  purgeFailedTranslationQaRunFindings,
  resumeStaleTranslationQaRuns,
  retryPendingTranslationQaResolves,
} from "./qa-scan-recovery";
import {
  claimTranslationQaRun,
  completeTranslationQaScan,
  executeTranslationQaScan,
  keysPerScanPage,
  scanTranslationQaPage,
  STALE_RUNNING_SCAN_MS,
} from "./run-project-qa-scan";
import { latestDailyQaScanSlot, runDueTranslationQaScans } from "./schedule-due-qa-scans";

const authFixture = createAuthTestFixture();

/** The sandbox CLI reports an empty translation as not localized, like the real checker. */
function sandboxChecks(input: { segments: Array<{ id: string; targetText: string }> }) {
  return input.segments.map((segment) => ({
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
  }));
}

beforeEach(() => {
  validatePage.mockReset();
  validatePage.mockImplementation(async (input) => sandboxChecks(input));
  validateSegment.mockReset();
  validateSegment.mockResolvedValue({ checks: [] });
  scoreRun.mockReset();
  scoreRun.mockResolvedValue({ quality: null });
  internalCheck.mockReset();
  resolveWorkspaceKnowledgeFlag.mockReset();
  resolveWorkspaceKnowledgeFlag.mockResolvedValue(true);
  resolveWorkspaceQaValidateLambdaFlag.mockReset();
  resolveWorkspaceQaValidateLambdaFlag.mockResolvedValue(false);
  invokeLambda.mockReset();
});

async function setUpProject(input: { targetLocales?: string[]; cadence?: "off" | "daily" } = {}) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Reliable QA",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: input.targetLocales ?? ["de-DE"],
      qaScanCadence: input.cadence ?? "off",
    })
    .returning();
  return { organization, user, project: project! };
}

/** Inserts keys with no translations, so every segment is an empty, not-localized finding. */
async function insertKeys(input: { organizationId: string; projectId: string; count: number }) {
  const rows = await db
    .insert(schema.projectTranslationKeys)
    .values(
      Array.from({ length: input.count }, (_, index) => ({
        organizationId: input.organizationId,
        projectId: input.projectId,
        key: `key.${index}`,
        sourceText: `Hello world ${index}`,
        normalizedSourceText: `hello world ${index}`,
      })),
    )
    .returning({ id: schema.projectTranslationKeys.id });
  return rows.map((row) => row.id).toSorted();
}

async function claim(input: { organizationId: string; projectId: string }) {
  const claimed = await claimTranslationQaRun({ ...input, trigger: "manual" });
  if (!claimed.ok) throw new Error("expected a claimed run");
  return claimed;
}

async function loadRun(runId: string) {
  const [run] = await db
    .select()
    .from(schema.translationQaRuns)
    .where(eq(schema.translationQaRuns.id, runId));
  return run!;
}

async function runFindings(runId: string) {
  return db
    .select({
      translationKeyId: schema.translationQaFindings.translationKeyId,
      checkType: schema.translationQaFindings.checkType,
      status: schema.translationQaFindings.status,
    })
    .from(schema.translationQaFindings)
    .where(eq(schema.translationQaFindings.runId, runId));
}

function fakeSteps(overrides: Partial<TranslationQaScanSteps> = {}) {
  const calls: string[] = [];
  const progress: TranslationQaScanProgress = {
    phase: "checking",
    afterKeyId: null,
    page: 0,
    afterTranslationId: null,
    estimatePage: 0,
    sourceWordCount: 0,
  };
  const record =
    <T>(name: string, value: T) =>
    async () => {
      calls.push(name);
      return value;
    };
  const steps: TranslationQaScanSteps = {
    loadProgress: record("load", progress),
    scanPage: async (cursor) => {
      calls.push(`page:${cursor.page}`);
      return cursor.page < 1 ? { done: false, afterKeyId: "k1" } : { done: true };
    },
    estimatePage: record("estimate", { done: true }),
    markIncomplete: async (update) => {
      calls.push(`incomplete:${Object.keys(update.flags).join(",")}`);
    },
    carry: record("carry", undefined),
    score: record("score", undefined),
    summarizeEstimates: record("summarize", undefined),
    publish: record("publish", { ok: true, alreadyCompleted: false }),
    notify: record("notify", undefined),
    ...overrides,
  };
  return { steps, calls };
}

describe("driveTranslationQaScan", () => {
  it("checks every page, then estimates, finalizes and publishes", async () => {
    const { steps, calls } = fakeSteps();
    await expect(driveTranslationQaScan(steps)).resolves.toEqual({ status: "published" });
    expect(calls).toEqual([
      "load",
      "page:0",
      "page:1",
      "estimate",
      "carry",
      "score",
      "summarize",
      "publish",
      "notify",
    ]);
  });

  it("publishes with flags when the extras keep failing", async () => {
    const fail = async () => {
      throw new Error("go-svc unavailable");
    };
    const { steps, calls } = fakeSteps({
      estimatePage: fail,
      carry: fail,
      score: fail,
      summarizeEstimates: fail,
      notify: fail,
    });
    await expect(driveTranslationQaScan(steps)).resolves.toEqual({ status: "published" });
    expect(calls).toEqual([
      "load",
      "page:0",
      "page:1",
      "incomplete:estimationIncomplete,grammarIncomplete",
      "incomplete:carryIncomplete",
      "incomplete:scoreUnavailable",
      "incomplete:estimationIncomplete",
      "publish",
    ]);
  });

  it("pauses instead of failing when a page or publish cannot finish", async () => {
    const page = fakeSteps({
      scanPage: async () => {
        throw new Error("database unavailable");
      },
    });
    await expect(driveTranslationQaScan(page.steps)).resolves.toEqual({
      status: "paused",
      phase: "checking",
      error: "database unavailable",
    });
    expect(page.calls).not.toContain("publish");

    const publish = fakeSteps({
      publish: async () => {
        throw new Error("statement timeout");
      },
    });
    await expect(driveTranslationQaScan(publish.steps)).resolves.toMatchObject({
      status: "paused",
      phase: "finalizing",
    });
  });

  it("resumes from the saved phase instead of starting over", async () => {
    const finalizing = fakeSteps({
      loadProgress: async () => ({
        phase: "finalizing",
        afterKeyId: "k9",
        page: 9,
        afterTranslationId: null,
        estimatePage: 2,
        sourceWordCount: 40,
        sourceWordsComplete: true,
      }),
    });
    await driveTranslationQaScan(finalizing.steps);
    expect(finalizing.calls).toEqual(["carry", "score", "summarize", "publish", "notify"]);

    const estimating = fakeSteps({
      loadProgress: async () => ({
        phase: "estimating",
        afterKeyId: "k9",
        page: 9,
        afterTranslationId: "t5",
        estimatePage: 3,
        sourceWordCount: 40,
      }),
      estimatePage: async (cursor) => {
        estimating.calls.push(`estimate:${cursor.afterTranslationId}:${cursor.page}`);
        return { done: true };
      },
    });
    await driveTranslationQaScan(estimating.steps);
    expect(estimating.calls[0]).toBe("estimate:t5:3");
  });

  it("stops when the run ended or another workflow took it over", async () => {
    const { steps, calls } = fakeSteps({
      scanPage: async () => ({ done: true, stopped: true }),
    });
    await expect(driveTranslationQaScan(steps)).resolves.toEqual({ status: "stopped" });
    expect(calls).not.toContain("publish");
  });
});

describe("keysPerScanPage", () => {
  it("keeps a page near the segment budget whatever the language count", () => {
    expect(keysPerScanPage(1)).toBe(250);
    expect(keysPerScanPage(8)).toBe(250);
    expect(keysPerScanPage(40)).toBe(50);
    expect(keysPerScanPage(1_000)).toBe(10);
  });
});

describe("scan page leases and cursors", () => {
  it("writes nothing when another workflow holds the lease", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 3 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });

    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: randomUUID(),
      }),
    ).resolves.toEqual({ done: true, stopped: true });
    expect(await runFindings(run.runId)).toEqual([]);
  });

  it("does not write or count a page twice when a committed step retries", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 3 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    const page = {
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
      leaseId: run.leaseId,
    };

    await expect(scanTranslationQaPage(page)).resolves.toEqual({ done: true });
    await expect(scanTranslationQaPage(page)).resolves.toEqual({ done: true });

    expect(await runFindings(run.runId)).toHaveLength(3);
    const stored = await loadRun(run.runId);
    expect(stored.progress).toMatchObject({
      phase: "estimating",
      sourceWordCount: 9,
      sourceWordsComplete: true,
    });
    expect(validatePage).toHaveBeenCalledTimes(1);
  });

  it("checks one segment at a time when the sandbox fails, and skips only a segment that breaks the checker", async () => {
    const { organization, project } = await setUpProject();
    const keyIds = await insertKeys({
      organizationId: organization.id,
      projectId: project.id,
      count: 20,
    });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    validatePage.mockRejectedValue(new Error("sandbox crashed"));
    validateSegment.mockImplementation(async (input: { sourceText: string }) => {
      if (input.sourceText === "Hello world 7") throw new Error("checker crashed on this text");
      return { checks: [] };
    });

    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: run.leaseId,
      }),
    ).resolves.toEqual({ done: true });

    expect(validateSegment).toHaveBeenCalledTimes(20);
    const stored = await loadRun(run.runId);
    expect(stored.summary.uncheckedSegmentCount).toBe(1);
    expect(stored.summary.fallbackSegmentCount).toBe(20);
    const poisonKey = (
      await db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.id),
            eq(schema.projectTranslationKeys.sourceText, "Hello world 7"),
          ),
        )
    )[0]!.id;
    expect(keyIds).toContain(poisonKey);
    expect((stored.progress as { uncheckedKeyIds?: string[] }).uncheckedKeyIds).toEqual([
      poisonKey,
    ]);
  });

  it("checks a page in the qa-validate Lambda when the workspace has it on", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 3 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    resolveWorkspaceQaValidateLambdaFlag.mockResolvedValue(true);
    invokeLambda.mockImplementation(async (_name, request) =>
      ok({ results: sandboxChecks(request) }),
    );

    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: run.leaseId,
      }),
    ).resolves.toEqual({ done: true });

    expect(resolveWorkspaceQaValidateLambdaFlag).toHaveBeenCalledWith({
      organizationId: organization.id,
    });
    expect(invokeLambda).toHaveBeenCalledOnce();
    expect(invokeLambda.mock.calls[0]![0]).toBe("qa-validate");
    expect(validatePage).not.toHaveBeenCalled();
    expect(validateSegment).not.toHaveBeenCalled();
    expect(await runFindings(run.runId)).toHaveLength(3);
    expect((await loadRun(run.runId)).summary.fallbackSegmentCount).toBeUndefined();
  });

  it("checks one segment at a time when the qa-validate Lambda fails", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 3 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    resolveWorkspaceQaValidateLambdaFlag.mockResolvedValue(true);
    invokeLambda.mockResolvedValue(err({ code: "lambda_throttled" }));

    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: run.leaseId,
      }),
    ).resolves.toEqual({ done: true });

    expect(validatePage).not.toHaveBeenCalled();
    expect(validateSegment).toHaveBeenCalledTimes(3);
    expect((await loadRun(run.runId)).summary.fallbackSegmentCount).toBe(3);
  });

  it("goes straight to one-segment checks on a retried step", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 2 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });

    await scanTranslationQaPage({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
      leaseId: run.leaseId,
      attempt: 2,
    });
    expect(validatePage).not.toHaveBeenCalled();
    expect(validateSegment).toHaveBeenCalledTimes(2);
  });

  it("fails the step instead of publishing a hollow page when go-svc is down", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 20 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    validatePage.mockRejectedValue(new Error("sandbox crashed"));
    validateSegment.mockRejectedValue(new Error("go-svc unavailable"));

    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: run.leaseId,
      }),
    ).rejects.toThrow("qa_segment_checks_unavailable");
    expect(await runFindings(run.runId)).toEqual([]);
    expect((await loadRun(run.runId)).progress).toMatchObject({ phase: "checking", page: 0 });
  });
});

describe("publishing despite failures", () => {
  it("publishes the findings without a score when go-svc scoring keeps failing", async () => {
    const { organization, project } = await setUpProject();
    await db
      .update(schema.projects)
      .set({ qaScoringPolicy: { enabled: true } as never })
      .where(eq(schema.projects.id, project.id));
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 2 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    scoreRun.mockRejectedValue(new Error("go-svc unavailable"));

    await executeTranslationQaScan({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      leaseId: run.leaseId,
    });

    const stored = await loadRun(run.runId);
    expect(stored.status).toBe("succeeded");
    expect(stored.findingCount).toBe(2);
    expect(stored.summary.scoreUnavailable).toBe(true);
    expect(stored.summary.quality).toBeUndefined();
  });

  it("leaves older findings of keys it could not check open", async () => {
    const { organization, project } = await setUpProject();
    const [checkedKey, uncheckedKey] = await insertKeys({
      organizationId: organization.id,
      projectId: project.id,
      count: 2,
    });
    const [older] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "succeeded",
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: schema.translationQaRuns.id });
    const olderFinding = {
      runId: older!.id,
      organizationId: organization.id,
      projectId: project.id,
      key: "key",
      targetLocale: "de-DE",
      checkType: "format",
      severity: "warning" as const,
      category: "syntax",
      message: "Bad markup",
      relatedTokens: [],
      sourceText: "Hello",
      targetText: "Hallo",
    };
    await db.insert(schema.translationQaFindings).values([
      { ...olderFinding, translationKeyId: checkedKey! },
      { ...olderFinding, translationKeyId: uncheckedKey! },
    ]);
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    await db
      .update(schema.translationQaRuns)
      .set({
        progress: {
          phase: "finalizing",
          afterKeyId: null,
          page: 1,
          afterTranslationId: null,
          estimatePage: 1,
          sourceWordCount: 0,
          uncheckedKeyIds: [uncheckedKey!],
        } as TranslationQaScanProgress,
      })
      .where(eq(schema.translationQaRuns.id, run.runId));

    await completeTranslationQaScan({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
    });

    const olderRows = await runFindings(older!.id);
    expect(olderRows.find((row) => row.translationKeyId === checkedKey)?.status).toBe("resolved");
    expect(olderRows.find((row) => row.translationKeyId === uncheckedKey)?.status).toBe("open");
  });

  it("ignores failed runs' findings when carrying and resolving, and purges them later", async () => {
    const { organization, project } = await setUpProject();
    const [keyId] = await insertKeys({
      organizationId: organization.id,
      projectId: project.id,
      count: 1,
    });
    const [failedRun] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        trigger: "manual",
        status: "failed",
        errorCode: "qa_scan_cancelled",
        summary: emptyTranslationQaSummary(),
        completedAt: new Date(Date.now() - 60 * 60 * 1000),
      })
      .returning({ id: schema.translationQaRuns.id });
    const segment = {
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: keyId!,
      key: "key.0",
      targetLocale: "de-DE",
      checkType: "not_localized",
      severity: "error" as const,
      category: "qa",
      message: "Target value is empty.",
      relatedTokens: [],
      sourceText: "Hello world 0",
      targetText: "",
    };
    await db.insert(schema.translationQaFindings).values([
      { ...segment, runId: failedRun!.id, status: "ignored", ignoreReason: "From a stopped scan" },
      { ...segment, runId: failedRun!.id, checkType: "format", message: "Stale" },
    ]);
    const run = await claim({ organizationId: organization.id, projectId: project.id });

    await executeTranslationQaScan({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      leaseId: run.leaseId,
    });

    expect(await runFindings(run.runId)).toEqual([
      { translationKeyId: keyId, checkType: "not_localized", status: "open" },
    ]);
    const failedRows = await runFindings(failedRun!.id);
    expect(failedRows.find((row) => row.checkType === "format")?.status).toBe("open");

    await purgeFailedTranslationQaRunFindings();
    expect(await runFindings(failedRun!.id)).toEqual([]);
  });
});

describe("recovery sweep", () => {
  function queue() {
    const enqueue = vi.fn(async () => ({ ids: ["workflow"] }));
    return { enqueue, queue: { enqueue } as unknown as TranslationQaScanQueue };
  }

  async function makeStale(runId: string, resumeCount = 0) {
    await db
      .update(schema.translationQaRuns)
      .set({ updatedAt: new Date(Date.now() - STALE_RUNNING_SCAN_MS - 60_000), resumeCount })
      .where(eq(schema.translationQaRuns.id, runId));
  }

  it("resumes a stuck scan under a new lease, and the old workflow stops writing", async () => {
    const { organization, project } = await setUpProject();
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 2 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    await makeStale(run.runId);
    const { enqueue, queue: scanQueue } = queue();

    // The sweep is global: stale runs left by other tests may be resumed in the same pass.
    const { resumed: resumedCount } = await resumeStaleTranslationQaRuns({ queue: scanQueue });
    expect(resumedCount).toBeGreaterThanOrEqual(1);
    const resumed = await loadRun(run.runId);
    expect(resumed.status).toBe("running");
    expect(resumed.resumeCount).toBe(1);
    expect(resumed.leaseId).not.toBe(run.leaseId);
    expect(enqueue).toHaveBeenCalledWith({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      leaseId: resumed.leaseId,
    });

    // The old workflow's next step finds it no longer holds the run.
    await expect(
      scanTranslationQaPage({
        runId: run.runId,
        organizationId: organization.id,
        projectId: project.id,
        afterKeyId: null,
        leaseId: run.leaseId,
      }),
    ).resolves.toEqual({ done: true, stopped: true });

    // The resumed workflow finishes the scan.
    await executeTranslationQaScan({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      leaseId: resumed.leaseId,
    });
    const finished = await loadRun(run.runId);
    expect(finished.status).toBe("succeeded");
    expect(finished.findingCount).toBe(2);
  });

  it("fails a scan that is still stuck after its resumes, and leaves live scans alone", async () => {
    const { organization, project } = await setUpProject();
    const stuck = await claim({ organizationId: organization.id, projectId: project.id });
    await makeStale(stuck.runId, MAX_QA_SCAN_RESUMES);
    const other = await setUpProject();
    const live = await claim({
      organizationId: other.organization.id,
      projectId: other.project.id,
    });
    const { enqueue, queue: scanQueue } = queue();

    await resumeStaleTranslationQaRuns({ queue: scanQueue });

    const failed = await loadRun(stuck.runId);
    expect(failed).toMatchObject({ status: "failed", errorCode: "qa_scan_stale" });
    expect((await loadRun(live.runId)).status).toBe("running");
    expect(enqueue).not.toHaveBeenCalledWith(expect.objectContaining({ runId: live.runId }));
  });

  it("continues a resumed scan from its saved page", async () => {
    const { organization, project } = await setUpProject({
      targetLocales: Array.from({ length: 200 }, (_, index) => `x-l${index}`),
    });
    // 200 locales make 10-key pages, so 15 keys take two pages.
    await insertKeys({ organizationId: organization.id, projectId: project.id, count: 15 });
    const run = await claim({ organizationId: organization.id, projectId: project.id });
    const first = await scanTranslationQaPage({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      afterKeyId: null,
      leaseId: run.leaseId,
    });
    expect(first).toMatchObject({ done: false });
    validatePage.mockClear();

    await executeTranslationQaScan({
      runId: run.runId,
      organizationId: organization.id,
      projectId: project.id,
      leaseId: run.leaseId,
    });

    // Only the second page was checked again, and every segment has exactly one finding.
    expect(validatePage).toHaveBeenCalledTimes(1);
    expect(validatePage.mock.calls[0]![0].segments).toHaveLength(5 * 200);
    const finished = await loadRun(run.runId);
    expect(finished.status).toBe("succeeded");
    expect(finished.findingCount).toBe(15 * 200);
  });

  it("closes older findings for a run whose publish left them pending", async () => {
    const { organization, project } = await setUpProject();
    const [keyId] = await insertKeys({
      organizationId: organization.id,
      projectId: project.id,
      count: 1,
    });
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000);
    const [older, pending] = await db
      .insert(schema.translationQaRuns)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          trigger: "manual" as const,
          status: "succeeded" as const,
          summary: emptyTranslationQaSummary(),
          completedAt: at(30),
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          trigger: "manual" as const,
          status: "succeeded" as const,
          summary: { ...emptyTranslationQaSummary(), resolvePending: true },
          completedAt: at(10),
        },
      ])
      .returning({ id: schema.translationQaRuns.id });
    await db.insert(schema.translationQaFindings).values({
      runId: older!.id,
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: keyId!,
      key: "key.0",
      targetLocale: "de-DE",
      checkType: "format",
      severity: "warning",
      category: "syntax",
      message: "Fixed since",
      relatedTokens: [],
      sourceText: "Hello world 0",
      targetText: "Hallo",
    });

    // The sweep is global: other tests' pending runs may be resolved in the same pass.
    const { resolved } = await retryPendingTranslationQaResolves();
    expect(resolved).toBeGreaterThanOrEqual(1);

    expect((await runFindings(older!.id))[0]?.status).toBe("resolved");
    expect((await loadRun(pending!.id)).summary.resolvePending).toBeUndefined();
  });
});

describe("daily scan catch-up", () => {
  it("finds the latest 05:00 UTC slot", () => {
    expect(latestDailyQaScanSlot(new Date("2026-12-03T05:30:00Z")).toISOString()).toBe(
      "2026-12-03T05:00:00.000Z",
    );
    expect(latestDailyQaScanSlot(new Date("2026-12-03T04:59:00Z")).toISOString()).toBe(
      "2026-12-02T05:00:00.000Z",
    );
  });

  it("starts a due scan skipped at the slot, but retries a failed scheduled scan only next slot", async () => {
    const skipped = await setUpProject({ cadence: "daily" });
    const failedToday = await setUpProject({ cadence: "daily" });
    const now = new Date();
    await db.insert(schema.translationQaRuns).values({
      organizationId: failedToday.organization.id,
      projectId: failedToday.project.id,
      trigger: "scheduled",
      status: "failed",
      summary: emptyTranslationQaSummary(),
      createdAt: now,
      completedAt: now,
    });
    const enqueue = vi.fn(async () => ({ ids: ["workflow"] }));

    await runDueTranslationQaScans({
      limit: 1_000,
      queue: { enqueue } as unknown as TranslationQaScanQueue,
    });

    const startedProjects = enqueue.mock.calls.map(
      (call) => (call as unknown as [{ projectId: string }])[0].projectId,
    );
    expect(startedProjects).toContain(skipped.project.id);
    expect(startedProjects).not.toContain(failedToday.project.id);
  });
});
