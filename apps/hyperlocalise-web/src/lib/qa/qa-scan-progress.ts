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
import { and, eq, sql } from "drizzle-orm";

import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import type {
  TranslationQaScanPhase,
  TranslationQaScanProgress,
  TranslationQaSummary,
} from "@/lib/database/schema/translation-qa";

import {
  mayRunAiProofreading,
  qaPolicyForAnyLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";

/** Keys whose segments could not be checked, kept so publish leaves their older findings open. */
export const MAX_TRACKED_UNCHECKED_KEYS = 1_000;

export type TranslationQaScanRunState = {
  id: string;
  summary: TranslationQaSummary;
  checkPolicy: QaCheckPolicy | null;
  progress: TranslationQaScanProgress;
  leaseId: string | null;
};

/** Internal progress fields that are not part of the public progress type. */
type StoredProgress = TranslationQaScanProgress & {
  uncheckedKeyIds?: string[];
  /** More keys went unchecked than are tracked: publish leaves every older finding open. */
  uncheckedOverflow?: boolean;
};

export function initialTranslationQaScanProgress(): TranslationQaScanProgress {
  return {
    phase: "checking",
    afterKeyId: null,
    page: 0,
    afterTranslationId: null,
    estimatePage: 0,
    sourceWordCount: 0,
  };
}

/**
 * The running run's state, or null when the run ended or another workflow holds it. A
 * `leaseId` of undefined skips the lease check: direct callers (tests, inline scans) pass none.
 */
export async function loadTranslationQaScanRun(
  runId: string,
  leaseId?: string | null,
): Promise<TranslationQaScanRunState | null> {
  const [run] = await db
    .select({
      id: schema.translationQaRuns.id,
      summary: schema.translationQaRuns.summary,
      checkPolicy: schema.translationQaRuns.checkPolicy,
      progress: schema.translationQaRuns.progress,
      leaseId: schema.translationQaRuns.leaseId,
    })
    .from(schema.translationQaRuns)
    .where(
      and(eq(schema.translationQaRuns.id, runId), eq(schema.translationQaRuns.status, "running")),
    )
    .limit(1);
  if (!run || !holdsLease(run.leaseId, leaseId)) {
    return null;
  }
  return { ...run, progress: run.progress ?? initialTranslationQaScanProgress() };
}

function holdsLease(current: string | null, leaseId: string | null | undefined) {
  return leaseId === undefined || current === leaseId;
}

export type QaScanCommit<T> =
  | { kind: "committed"; value: T; progress: TranslationQaScanProgress }
  /** The run ended, or a resumed workflow took it over. Nothing was written. */
  | { kind: "stopped" }
  /** The cursor already moved past this step: an earlier attempt committed it. */
  | { kind: "already_committed"; progress: TranslationQaScanProgress };

/**
 * Commits one step's writes. Locks the run row, checks it is still running under this lease
 * and that the cursor is where the step started, then runs `write` and saves the progress and
 * summary it returns, all in one transaction. A step whose earlier attempt already committed,
 * or whose workflow lost the lease, writes nothing.
 */
export async function commitTranslationQaScanStep<T>(
  input: {
    runId: string;
    leaseId?: string | null;
    /** True when the stored progress is where this step started. Checked only with a lease. */
    expect?: (progress: TranslationQaScanProgress) => boolean;
  },
  write: (
    tx: DatabaseTransaction,
    state: {
      progress: StoredProgress;
      summary: TranslationQaSummary;
      checkPolicy: QaCheckPolicy | null;
    },
  ) => Promise<{ progress: StoredProgress; summary?: TranslationQaSummary; value: T }>,
): Promise<QaScanCommit<T>> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute<{
      lease_id: string | null;
      progress: StoredProgress | null;
      summary: TranslationQaSummary;
      check_policy: QaCheckPolicy | null;
    }>(sql`select lease_id, progress, summary, check_policy from translation_qa_runs
      where id = ${input.runId} and status = 'running' for update`);
    const row = locked.rows[0];
    if (!row || !holdsLease(row.lease_id, input.leaseId)) {
      return { kind: "stopped" as const };
    }
    const progress = row.progress ?? initialTranslationQaScanProgress();
    if (input.leaseId !== undefined && input.expect && !input.expect(progress)) {
      return { kind: "already_committed" as const, progress };
    }
    const next = await write(tx, {
      progress,
      summary: row.summary,
      checkPolicy: row.check_policy,
    });
    await tx
      .update(schema.translationQaRuns)
      .set({
        progress: next.progress,
        ...(next.summary ? { summary: next.summary } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.translationQaRuns.id, input.runId));
    return { kind: "committed" as const, value: next.value, progress: next.progress };
  });
}

export type TranslationQaIncompleteFlags = Partial<
  Pick<
    TranslationQaSummary,
    | "estimationIncomplete"
    | "grammarIncomplete"
    | "carryIncomplete"
    | "scoreUnavailable"
    | "guidelineChecksIncomplete"
  >
>;

/**
 * Records that an optional part of the scan did not finish, so the scan can still publish.
 * A flag of an AI check that the run does not do is left out: people would read it as a problem.
 * `advanceTo` also moves the scan on, for a phase given up on.
 */
export async function markTranslationQaScanIncomplete(input: {
  runId: string;
  leaseId?: string | null;
  flags: TranslationQaIncompleteFlags;
  advanceTo?: TranslationQaScanPhase;
}) {
  const result = await commitTranslationQaScanStep(input, async (_tx, state) => {
    const policy = qaPolicyForAnyLocale(resolveQaPolicy(state.checkPolicy));
    const flags = { ...input.flags };
    if (!policy.quality_estimate.enabled) delete flags.estimationIncomplete;
    if (!mayRunAiProofreading(policy)) delete flags.grammarIncomplete;
    return {
      progress: input.advanceTo ? { ...state.progress, phase: input.advanceTo } : state.progress,
      summary: { ...state.summary, ...flags },
      value: undefined,
    };
  });
  return result.kind !== "stopped";
}

/** Adds keys whose segments could not be checked to the run's progress. */
export function withUncheckedKeys(progress: StoredProgress, keyIds: readonly string[]) {
  if (keyIds.length === 0) {
    return progress;
  }
  const tracked = new Set([...(progress.uncheckedKeyIds ?? []), ...keyIds]);
  if (tracked.size > MAX_TRACKED_UNCHECKED_KEYS) {
    const { uncheckedKeyIds: _dropped, ...rest } = progress;
    return { ...rest, uncheckedOverflow: true };
  }
  return { ...progress, uncheckedKeyIds: [...tracked] };
}

/** Keys publish must not resolve findings for, or "all" when too many went unchecked. */
export function uncheckedKeysOf(progress: TranslationQaScanProgress | null): string[] | "all" {
  const stored = progress as StoredProgress | null;
  if (stored?.uncheckedOverflow) {
    return "all";
  }
  return stored?.uncheckedKeyIds ?? [];
}
