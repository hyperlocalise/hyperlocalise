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
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";

import {
  LocalisationAuditDailyQuotaExceededError,
  localisationAuditDailyRunLimit,
  localisationAuditRunConsumesDailyQuota,
} from "./daily-quota";

import { hashLocalisationAuditReportToken, mintLocalisationAuditReportToken } from "./email-unlock";
import {
  LOCALISATION_AUDIT_EMAIL_RESEND_COOLDOWN_MS,
  LOCALISATION_AUDIT_LEADERBOARD_LIMIT,
  LOCALISATION_AUDIT_RERUN_MS,
  LOCALISATION_AUDIT_STALE_MS,
  type LocalisationAuditCompanyProfile,
  type LocalisationAuditLeadDeliveryStatus,
  type LocalisationAuditProgressSnapshot,
  type LocalisationAuditProgressStage,
  type LocalisationAuditReport,
  type LocalisationAuditRunSource,
  type LocalisationAuditStatus,
  type LocalisationAuditTeaser,
} from "./types";

export type LocalisationAuditRow = typeof schema.localisationAudits.$inferSelect;
/** What decides whether an audit is still running and when it can run again. */
export type LocalisationAuditRunState = Pick<
  LocalisationAuditRow,
  | "status"
  | "report"
  | "statusUpdatedAt"
  | "lastAttemptAt"
  | "completedAt"
  | "createdAt"
  | "updatedAt"
>;
export type LocalisationAuditLeadRow = typeof schema.localisationAuditLeads.$inferSelect;

export type ClaimLocalisationAuditOutcome =
  | "reused_success"
  | "reused_active"
  | "reclaimed"
  | "created";

const SCHEDULED_QUOTA_WINDOW_GRACE_MS = 60 * 60 * 1000;

function now() {
  return new Date();
}

function jsonText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function httpUrl(value: string | null | undefined): string | null {
  const candidate = jsonText(value);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

function isActiveAudit(audit: LocalisationAuditRunState, staleMs = LOCALISATION_AUDIT_STALE_MS) {
  if (audit.status !== "queued" && audit.status !== "running") {
    return false;
  }
  const reference =
    audit.statusUpdatedAt ?? audit.lastAttemptAt ?? audit.updatedAt ?? audit.createdAt;
  return Date.now() - reference.getTime() < staleMs;
}

function localisationAuditRerunReference(audit: LocalisationAuditRunState) {
  return audit.completedAt ?? audit.statusUpdatedAt ?? audit.lastAttemptAt ?? audit.createdAt;
}

export function localisationAuditRerunAvailableAt(audit: LocalisationAuditRunState): Date | null {
  if (audit.status !== "succeeded" || audit.report == null) {
    return null;
  }
  return new Date(localisationAuditRerunReference(audit).getTime() + LOCALISATION_AUDIT_RERUN_MS);
}

export function isLocalisationAuditRerunnable(audit: LocalisationAuditRunState) {
  const availableAt = localisationAuditRerunAvailableAt(audit);
  return availableAt != null && Date.now() >= availableAt.getTime();
}

/** True when `claimOrReuseLocalisationAudit` would start a new attempt instead of reusing this row. */
export function isLocalisationAuditClaimable(audit: LocalisationAuditRunState) {
  if (isActiveAudit(audit)) return false;
  if (audit.status === "succeeded" && audit.report) {
    return isLocalisationAuditRerunnable(audit);
  }
  return true;
}

export function isLocalisationAuditRetryable(audit: LocalisationAuditRunState) {
  if (audit.status === "failed") return true;
  if (audit.status === "succeeded") return audit.report == null;
  if (audit.status === "queued" || audit.status === "running") {
    return !isActiveAudit(audit);
  }
  return false;
}

export async function findLocalisationAuditBySlug(domainSlug: string) {
  const [row] = await db
    .select()
    .from(schema.localisationAudits)
    .where(eq(schema.localisationAudits.domainSlug, domainSlug))
    .limit(1);
  return row ?? null;
}

export async function findLocalisationAuditByDomainKey(
  domainKey: string,
  client: DatabaseClient = db,
) {
  const [row] = await client
    .select()
    .from(schema.localisationAudits)
    .where(eq(schema.localisationAudits.domainKey, domainKey))
    .limit(1);
  return row ?? null;
}

export async function listLocalisationAuditsByDomainKeys(domainKeys: string[]) {
  if (domainKeys.length === 0) return [];
  return db
    .select()
    .from(schema.localisationAudits)
    .where(inArray(schema.localisationAudits.domainKey, domainKeys));
}

export async function findLocalisationAuditById(auditId: string) {
  const [row] = await db
    .select()
    .from(schema.localisationAudits)
    .where(eq(schema.localisationAudits.id, auditId))
    .limit(1);
  return row ?? null;
}

/** Mirrors `hasLocalisationAuditSuccessfulPage` so legacy scores built from blocked pages stay unpublished. */
const reportHasSuccessfulPage = sql<boolean>`exists (
  select 1
  from jsonb_array_elements(coalesce(${schema.localisationAudits.report}->'pages', '[]'::jsonb)) as page
  where (page->>'status') ~ '^[0-9]+$'
    and (page->>'status')::int between 200 and 299
)`;

export async function listCompletedLocalisationAuditSlugs(limit = 200) {
  const rows = await db
    .select({
      domainSlug: schema.localisationAudits.domainSlug,
      completedAt: schema.localisationAudits.completedAt,
    })
    .from(schema.localisationAudits)
    .where(
      and(
        eq(schema.localisationAudits.status, "succeeded"),
        isNotNull(schema.localisationAudits.completedAt),
        reportHasSuccessfulPage,
      ),
    )
    .orderBy(desc(schema.localisationAudits.completedAt))
    .limit(limit);
  return rows;
}

export type LocalisationAuditLeaderboardEntry = {
  rank: number;
  domainKey: string;
  domainSlug: string;
  score: number;
  companyName: string | null;
  logoUrl: string | null;
  /** Scoring rules the score was produced under. Rank is by score only. */
  methodologyVersion: number;
};

/** Teasers stored before versioning were scored under methodology 1. */
const teaserMethodologyVersion = sql<number>`coalesce((${schema.localisationAudits.teaser}->>'methodologyVersion')::int, 1)`;

/**
 * Public leaderboard of succeeded teaser scores (highest first).
 * Methodology version is stored but does not affect rank.
 * Only exposes domain identity, logo, and score — never emails or full reports.
 */
export async function listLocalisationAuditLeaderboard(
  limit = LOCALISATION_AUDIT_LEADERBOARD_LIMIT,
) {
  const rows = await db
    .select({
      domainKey: schema.localisationAudits.domainKey,
      domainSlug: schema.localisationAudits.domainSlug,
      score: schema.localisationAudits.score,
      companyName: sql<
        string | null
      >`nullif(${schema.localisationAudits.teaser}->'companyProfile'->>'name', '')`,
      logoUrl: sql<
        string | null
      >`nullif(${schema.localisationAudits.teaser}->'companyProfile'->>'logoUrl', '')`,
      methodologyVersion: teaserMethodologyVersion,
    })
    .from(schema.localisationAudits)
    .where(
      and(
        eq(schema.localisationAudits.status, "succeeded"),
        isNotNull(schema.localisationAudits.score),
        isNotNull(schema.localisationAudits.teaser),
        reportHasSuccessfulPage,
      ),
    )
    .orderBy(
      desc(schema.localisationAudits.score),
      desc(schema.localisationAudits.completedAt),
      asc(schema.localisationAudits.domainKey),
    )
    .limit(limit);

  return rankLocalisationAuditLeaderboard(
    rows.flatMap(({ score, ...row }) => (score == null ? [] : [{ ...row, score }])),
  );
}

/** Ranks entries that are sorted best first, and cleans what the audited sites said of themselves. */
export function rankLocalisationAuditLeaderboard(
  entries: readonly Omit<LocalisationAuditLeaderboardEntry, "rank">[],
): LocalisationAuditLeaderboardEntry[] {
  return entries.map((entry, index) => ({
    rank: index + 1,
    domainKey: entry.domainKey,
    domainSlug: entry.domainSlug,
    score: entry.score,
    companyName: jsonText(entry.companyName),
    logoUrl: httpUrl(entry.logoUrl),
    methodologyVersion: Number(entry.methodologyVersion),
  }));
}

export type LocalisationAuditStanding = {
  rank: number;
  total: number;
  score: number;
  /** Public audits with a strictly lower score. */
  ahead: number;
  averageScore: number | null;
};

export type LocalisationAuditScoreCount = {
  methodologyVersion: number;
  score: number;
  /** Public audits with this score under this methodology. */
  audits: number;
};

/** How many publishable teaser scores there are of each value, per methodology. */
export async function listLocalisationAuditScoreCounts(): Promise<LocalisationAuditScoreCount[]> {
  const rows = await db
    .select({
      methodologyVersion: teaserMethodologyVersion,
      score: schema.localisationAudits.score,
      audits: sql<number>`count(*)::int`,
    })
    .from(schema.localisationAudits)
    .where(
      and(
        eq(schema.localisationAudits.status, "succeeded"),
        isNotNull(schema.localisationAudits.score),
        isNotNull(schema.localisationAudits.teaser),
        reportHasSuccessfulPage,
      ),
    )
    .groupBy(teaserMethodologyVersion, schema.localisationAudits.score);

  return rows.flatMap(({ methodologyVersion, score, audits }) =>
    score == null ? [] : [{ methodologyVersion: Number(methodologyVersion), score, audits }],
  );
}

/** Rank among publishable teaser scores produced under the same methodology. */
export function localisationAuditStandingFromCounts(
  counts: readonly LocalisationAuditScoreCount[],
  input: { score: number; methodologyVersion: number },
): LocalisationAuditStanding | null {
  let total = 0;
  let sum = 0;
  let better = 0;
  let ahead = 0;
  for (const { methodologyVersion, score, audits } of counts) {
    if (methodologyVersion !== input.methodologyVersion) continue;
    total += audits;
    sum += score * audits;
    if (score > input.score) better += audits;
    if (score < input.score) ahead += audits;
  }
  if (total === 0) return null;

  const rank = better + 1;
  return {
    rank,
    // Cached counts may not include an audit that has just finished, so never show "314 of 313".
    total: Math.max(total, rank),
    score: input.score,
    ahead,
    averageScore: Math.round(sum / total),
  };
}

async function lockLocalisationAuditDailyQuota(client: DatabaseClient) {
  await client.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${"localisation_audit_daily_runs"}, 0))`,
  );
}

async function assertLocalisationAuditDailyQuotaAvailable(
  client: DatabaseClient,
  runSource: LocalisationAuditRunSource,
  lastAttemptAt?: Date | null,
) {
  if (!localisationAuditRunConsumesDailyQuota(lastAttemptAt)) {
    return;
  }
  // The daily cron can fire a little earlier than the day before. The grace keeps
  // yesterday's scheduled runs out of today's window.
  const windowMs =
    runSource === "scheduled"
      ? LOCALISATION_AUDIT_RERUN_MS - SCHEDULED_QUOTA_WINDOW_GRACE_MS
      : LOCALISATION_AUDIT_RERUN_MS;
  const cutoff = new Date(Date.now() - windowMs);
  const [row] = await client
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(schema.localisationAudits)
    .where(
      and(
        eq(schema.localisationAudits.runSource, runSource),
        gte(schema.localisationAudits.lastAttemptAt, cutoff),
      ),
    );
  const used = row?.count ?? 0;
  if (used >= localisationAuditDailyRunLimit(runSource)) {
    throw new LocalisationAuditDailyQuotaExceededError(runSource);
  }
}

async function createLocalisationAudit(
  input: {
    domainKey: string;
    domainSlug: string;
    sourceUrl: string;
    focusLocales: string[];
    runSource: LocalisationAuditRunSource;
  },
  client: DatabaseClient = db,
) {
  const timestamp = now();
  const [row] = await client
    .insert(schema.localisationAudits)
    .values({
      domainKey: input.domainKey,
      domainSlug: input.domainSlug,
      sourceUrl: input.sourceUrl,
      focusLocales: input.focusLocales,
      runSource: input.runSource,
      status: "queued",
      attemptNumber: 1,
      progressStage: "queued",
      statusUpdatedAt: timestamp,
      lastAttemptAt: timestamp,
    })
    .returning();
  if (!row) {
    throw new Error("failed to create localisation audit");
  }
  return row;
}

/**
 * Atomically reuse a successful/active audit or reclaim a failed/stale one for a new attempt.
 * New runs and 24h re-runs share a per-source daily cap; same-day failed/stale retries do not.
 */
export async function claimOrReuseLocalisationAudit(input: {
  domainKey: string;
  domainSlug: string;
  sourceUrl: string;
  focusLocales: string[];
  /** Defaults to visitor submissions. Pass `scheduled` for cron / internal starts. */
  runSource?: LocalisationAuditRunSource;
}): Promise<{ audit: LocalisationAuditRow; outcome: ClaimLocalisationAuditOutcome }> {
  const runSource = input.runSource ?? "user";
  return db.transaction(async (tx) => {
    await lockLocalisationAuditDailyQuota(tx);

    for (let reclaimAttempts = 0; reclaimAttempts < 4; reclaimAttempts++) {
      const existing = await findLocalisationAuditByDomainKey(input.domainKey, tx);
      if (!existing) {
        await assertLocalisationAuditDailyQuotaAvailable(tx, runSource);
        const created = await createLocalisationAudit({ ...input, runSource }, tx);
        return { audit: created, outcome: "created" as const };
      }

      if (
        existing.status === "succeeded" &&
        existing.report &&
        !isLocalisationAuditRerunnable(existing)
      ) {
        return { audit: existing, outcome: "reused_success" as const };
      }

      if (isActiveAudit(existing)) {
        return { audit: existing, outcome: "reused_active" as const };
      }

      const consumesQuota = localisationAuditRunConsumesDailyQuota(existing.lastAttemptAt);
      await assertLocalisationAuditDailyQuotaAvailable(tx, runSource, existing.lastAttemptAt);

      const timestamp = now();
      const staleCutoff = new Date(Date.now() - LOCALISATION_AUDIT_STALE_MS);
      const dailyRerunCutoff = new Date(Date.now() - LOCALISATION_AUDIT_RERUN_MS);
      const focusLocales =
        input.focusLocales.length > 0 ? input.focusLocales : (existing.focusLocales ?? []);
      // Keep any existing public/unlocked payload across reclaim. That covers both
      // daily re-runs (status still succeeded) and later stale reclaim of a
      // queued/running row that already preserved the prior report. Eager wipe + a
      // later fail permanently destroys the only report row for the domain.
      const preservePriorReport = existing.report != null;

      const [claimed] = await tx
        .update(schema.localisationAudits)
        .set({
          sourceUrl: input.sourceUrl,
          focusLocales,
          status: "queued" satisfies LocalisationAuditStatus,
          attemptNumber: sql`${schema.localisationAudits.attemptNumber} + 1`,
          progressStage: "queued" satisfies LocalisationAuditProgressStage,
          progressSnapshot: null,
          statusUpdatedAt: timestamp,
          lastAttemptAt: timestamp,
          // Same-day retries do not take a new slot; keep the prior bucket attribution.
          ...(consumesQuota ? { runSource } : {}),
          workflowRunId: null,
          score: preservePriorReport ? existing.score : null,
          teaser: preservePriorReport ? existing.teaser : null,
          report: preservePriorReport ? existing.report : null,
          errorCode: null,
          errorMessage: null,
          startedAt: null,
          completedAt: preservePriorReport ? existing.completedAt : null,
        })
        .where(
          and(
            eq(schema.localisationAudits.id, existing.id),
            or(
              eq(schema.localisationAudits.status, "failed"),
              and(
                eq(schema.localisationAudits.status, "succeeded"),
                isNull(schema.localisationAudits.report),
              ),
              and(
                eq(schema.localisationAudits.status, "succeeded"),
                isNotNull(schema.localisationAudits.report),
                lt(
                  sql`coalesce(${schema.localisationAudits.completedAt}, ${schema.localisationAudits.statusUpdatedAt})`,
                  dailyRerunCutoff,
                ),
              ),
              eq(schema.localisationAudits.status, "blocked"),
              and(
                inArray(schema.localisationAudits.status, ["queued", "running"]),
                lt(schema.localisationAudits.statusUpdatedAt, staleCutoff),
              ),
            ),
          ),
        )
        .returning();

      if (claimed) {
        return { audit: claimed, outcome: "reclaimed" as const };
      }
    }

    const fresh = await findLocalisationAuditByDomainKey(input.domainKey, tx);
    if (!fresh) {
      throw new Error("localisation audit disappeared during claim");
    }
    if (fresh.status === "succeeded" && fresh.report && !isLocalisationAuditRerunnable(fresh)) {
      return { audit: fresh, outcome: "reused_success" as const };
    }
    return { audit: fresh, outcome: "reused_active" as const };
  });
}

export async function attachLocalisationAuditWorkflowRun(input: {
  auditId: string;
  attemptNumber: number;
  workflowRunId: string;
}) {
  await db
    .update(schema.localisationAudits)
    .set({
      workflowRunId: input.workflowRunId,
      statusUpdatedAt: now(),
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
      ),
    );
}

export async function markLocalisationAuditProgress(input: {
  auditId: string;
  attemptNumber: number;
  progressStage: LocalisationAuditProgressStage;
  progressSnapshot?: LocalisationAuditProgressSnapshot;
  status?: LocalisationAuditStatus;
}) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAudits)
    .set({
      progressStage: input.progressStage,
      ...(input.progressSnapshot ? { progressSnapshot: input.progressSnapshot } : {}),
      ...(input.status
        ? {
            status: input.status,
            ...(input.status === "running" ? { startedAt: timestamp } : {}),
          }
        : {}),
      statusUpdatedAt: timestamp,
      errorCode: null,
      errorMessage: null,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
      ),
    )
    .returning();
  return row ?? null;
}

export async function markLocalisationAuditRunning(input: {
  auditId: string;
  attemptNumber: number;
}) {
  return markLocalisationAuditProgress({
    auditId: input.auditId,
    attemptNumber: input.attemptNumber,
    progressStage: "preparing",
    status: "running",
  });
}

/**
 * Write a company profile onto a preserved teaser/report without changing
 * status. Used on re-runs so a later scoring failure still keeps logo/summary.
 */
export async function patchLocalisationAuditCompanyProfile(input: {
  auditId: string;
  attemptNumber: number;
  companyProfile: LocalisationAuditCompanyProfile;
}) {
  const audit = await findLocalisationAuditById(input.auditId);
  if (!audit || audit.attemptNumber !== input.attemptNumber) {
    return null;
  }
  if (!audit.teaser && !audit.report) {
    return null;
  }

  const [row] = await db
    .update(schema.localisationAudits)
    .set({
      teaser: audit.teaser
        ? { ...audit.teaser, companyProfile: input.companyProfile }
        : audit.teaser,
      report: audit.report
        ? { ...audit.report, companyProfile: input.companyProfile }
        : audit.report,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
      ),
    )
    .returning();
  return row ?? null;
}

export async function completeLocalisationAudit(input: {
  auditId: string;
  attemptNumber: number;
  score: number;
  teaser: LocalisationAuditTeaser;
  report: LocalisationAuditReport;
}) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAudits)
    .set({
      status: "succeeded" satisfies LocalisationAuditStatus,
      progressStage: "completed" satisfies LocalisationAuditProgressStage,
      score: input.score,
      teaser: input.teaser,
      report: input.report,
      completedAt: timestamp,
      statusUpdatedAt: timestamp,
      errorCode: null,
      errorMessage: null,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
      ),
    )
    .returning();
  return row ?? null;
}

export async function blockLocalisationAudit(input: {
  auditId: string;
  attemptNumber: number;
  errorCode: string;
  errorMessage: string;
}) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAudits)
    .set({
      status: "blocked" satisfies LocalisationAuditStatus,
      progressStage: "blocked" satisfies LocalisationAuditProgressStage,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage,
      completedAt: timestamp,
      statusUpdatedAt: timestamp,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
      ),
    )
    .returning();
  return row ?? null;
}

export async function failLocalisationAudit(input: {
  auditId: string;
  attemptNumber: number;
  errorCode: string;
  errorMessage: string;
}) {
  const timestamp = now();
  // A daily re-run that kept the prior report must not end as failed with a
  // usable report stuck behind unlock/leaderboard gates. Restore the last good
  // succeeded snapshot instead of permanently dropping the domain's only result.
  const [restored] = await db
    .update(schema.localisationAudits)
    .set({
      status: "succeeded" satisfies LocalisationAuditStatus,
      progressStage: "completed" satisfies LocalisationAuditProgressStage,
      errorCode: null,
      errorMessage: null,
      statusUpdatedAt: timestamp,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
        isNotNull(schema.localisationAudits.report),
      ),
    )
    .returning();
  if (restored) {
    return restored;
  }

  const [row] = await db
    .update(schema.localisationAudits)
    .set({
      status: "failed" satisfies LocalisationAuditStatus,
      progressStage: "failed" satisfies LocalisationAuditProgressStage,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage,
      completedAt: timestamp,
      statusUpdatedAt: timestamp,
    })
    .where(
      and(
        eq(schema.localisationAudits.id, input.auditId),
        eq(schema.localisationAudits.attemptNumber, input.attemptNumber),
        isNull(schema.localisationAudits.report),
      ),
    )
    .returning();
  return row ?? null;
}

export async function findLocalisationAuditLeadById(leadId: string) {
  const [row] = await db
    .select()
    .from(schema.localisationAuditLeads)
    .where(eq(schema.localisationAuditLeads.id, leadId))
    .limit(1);
  return row ?? null;
}

export async function findLocalisationAuditLead(input: { auditId: string; email: string }) {
  const email = input.email.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(schema.localisationAuditLeads)
    .where(
      and(
        eq(schema.localisationAuditLeads.auditId, input.auditId),
        eq(schema.localisationAuditLeads.email, email),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function listPendingLocalisationAuditLeads(auditId: string) {
  const staleQueuedCutoff = new Date(Date.now() - LOCALISATION_AUDIT_EMAIL_RESEND_COOLDOWN_MS);
  return db
    .select()
    .from(schema.localisationAuditLeads)
    .where(
      and(
        eq(schema.localisationAuditLeads.auditId, auditId),
        or(
          inArray(schema.localisationAuditLeads.deliveryStatus, ["pending", "failed"]),
          and(
            eq(schema.localisationAuditLeads.deliveryStatus, "queued"),
            or(
              isNull(schema.localisationAuditLeads.lastEmailQueuedAt),
              lt(schema.localisationAuditLeads.lastEmailQueuedAt, staleQueuedCutoff),
            ),
          ),
        ),
      ),
    );
}

export type UpsertLocalisationAuditLeadResult = {
  lead: LocalisationAuditLeadRow;
  token: string;
  created: boolean;
  resendAllowed: boolean;
  cooldownMsRemaining: number;
};

/**
 * Store/refresh a lead with a fresh opaque report token. Does not unlock the report.
 */
export async function upsertLocalisationAuditLeadForDelivery(input: {
  auditId: string;
  email: string;
  locale: string;
  forceResend?: boolean;
}): Promise<UpsertLocalisationAuditLeadResult> {
  const email = input.email.trim().toLowerCase();
  let existing = await findLocalisationAuditLead({ auditId: input.auditId, email });
  const minted = mintLocalisationAuditReportToken();
  const timestamp = now();

  if (!existing) {
    const [created] = await db
      .insert(schema.localisationAuditLeads)
      .values({
        auditId: input.auditId,
        email,
        locale: input.locale,
        deliveryStatus: "pending",
        tokenHash: minted.tokenHash,
        tokenExpiresAt: minted.expiresAt,
      })
      .onConflictDoNothing({
        target: [schema.localisationAuditLeads.auditId, schema.localisationAuditLeads.email],
      })
      .returning();
    if (created) {
      return {
        lead: created,
        token: minted.token,
        created: true,
        resendAllowed: true,
        cooldownMsRemaining: 0,
      };
    }

    existing = await findLocalisationAuditLead({ auditId: input.auditId, email });
    if (!existing) {
      throw new Error("failed to create localisation audit lead");
    }
  }

  const lastQueued = existing.lastEmailQueuedAt?.getTime() ?? existing.emailSentAt?.getTime() ?? 0;
  const elapsed = Date.now() - lastQueued;
  const cooldownMsRemaining = Math.max(0, LOCALISATION_AUDIT_EMAIL_RESEND_COOLDOWN_MS - elapsed);
  const resendAllowed =
    input.forceResend === true ||
    existing.deliveryStatus === "pending" ||
    existing.deliveryStatus === "failed" ||
    cooldownMsRemaining === 0;

  if (!resendAllowed) {
    return {
      lead: existing,
      token: "",
      created: false,
      resendAllowed: false,
      cooldownMsRemaining,
    };
  }

  const [updated] = await db
    .update(schema.localisationAuditLeads)
    .set({
      locale: input.locale,
      deliveryStatus: "pending" satisfies LocalisationAuditLeadDeliveryStatus,
      tokenHash: minted.tokenHash,
      tokenExpiresAt: minted.expiresAt,
      emailError: null,
      verifiedAt: null,
      updatedAt: timestamp,
    })
    .where(eq(schema.localisationAuditLeads.id, existing.id))
    .returning();

  return {
    lead: updated ?? existing,
    token: minted.token,
    created: false,
    resendAllowed: true,
    cooldownMsRemaining: 0,
  };
}

export async function markLocalisationAuditLeadEmailQueued(leadId: string) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAuditLeads)
    .set({
      deliveryStatus: "queued" satisfies LocalisationAuditLeadDeliveryStatus,
      lastEmailQueuedAt: timestamp,
      emailError: null,
      updatedAt: timestamp,
    })
    .where(eq(schema.localisationAuditLeads.id, leadId))
    .returning();
  return row ?? null;
}

export async function markLocalisationAuditLeadEmailSent(leadId: string) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAuditLeads)
    .set({
      deliveryStatus: "sent" satisfies LocalisationAuditLeadDeliveryStatus,
      emailSentAt: timestamp,
      emailError: null,
      updatedAt: timestamp,
    })
    .where(eq(schema.localisationAuditLeads.id, leadId))
    .returning();
  return row ?? null;
}

export async function markLocalisationAuditLeadEmailFailed(input: {
  leadId: string;
  error: string;
}) {
  const timestamp = now();
  const [row] = await db
    .update(schema.localisationAuditLeads)
    .set({
      deliveryStatus: "failed" satisfies LocalisationAuditLeadDeliveryStatus,
      emailError: input.error.slice(0, 500),
      updatedAt: timestamp,
    })
    .where(eq(schema.localisationAuditLeads.id, input.leadId))
    .returning();
  return row ?? null;
}

/**
 * Validates a report token without burning it.
 * Marks the lead verified on first success; the same token remains usable until expiry
 * so email security scanners cannot invalidate the recipient's link.
 */
export async function verifyLocalisationAuditReportToken(input: {
  domainSlug: string;
  token: string;
}): Promise<{ lead: LocalisationAuditLeadRow; audit: LocalisationAuditRow } | null> {
  const tokenHash = hashLocalisationAuditReportToken(input.token);
  const [row] = await db
    .select({
      lead: schema.localisationAuditLeads,
      audit: schema.localisationAudits,
    })
    .from(schema.localisationAuditLeads)
    .innerJoin(
      schema.localisationAudits,
      eq(schema.localisationAuditLeads.auditId, schema.localisationAudits.id),
    )
    .where(
      and(
        eq(schema.localisationAudits.domainSlug, input.domainSlug),
        eq(schema.localisationAuditLeads.tokenHash, tokenHash),
      ),
    )
    .limit(1);

  if (!row) return null;
  if (!row.lead.tokenExpiresAt || row.lead.tokenExpiresAt.getTime() < Date.now()) {
    return null;
  }

  if (row.lead.deliveryStatus === "verified") {
    return { lead: row.lead, audit: row.audit };
  }

  const timestamp = now();
  const [verified] = await db
    .update(schema.localisationAuditLeads)
    .set({
      deliveryStatus: "verified" satisfies LocalisationAuditLeadDeliveryStatus,
      verifiedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(schema.localisationAuditLeads.id, row.lead.id),
        eq(schema.localisationAuditLeads.tokenHash, tokenHash),
        inArray(schema.localisationAuditLeads.deliveryStatus, [
          "pending",
          "queued",
          "sent",
          "failed",
        ]),
      ),
    )
    .returning();

  if (!verified) {
    // Race: another request verified first; re-read.
    const [fresh] = await db
      .select()
      .from(schema.localisationAuditLeads)
      .where(eq(schema.localisationAuditLeads.id, row.lead.id))
      .limit(1);
    if (!fresh || fresh.deliveryStatus !== "verified") return null;
    return { lead: fresh, audit: row.audit };
  }
  return { lead: verified, audit: row.audit };
}
