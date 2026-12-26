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
import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type {
  UxAuditDevice,
  UxAuditPage,
  UxAuditProblem,
} from "@/packages/ux-audits/checking-markets/ux-audit";

import type { UxAuditCheckoutOutcome, UxAuditMarketRow } from "./types";

const audits = schema.uxAudits;
const markets = schema.uxAuditMarkets;
const captures = schema.uxAuditCaptures;
const findings = schema.uxAuditFindings;
const problems = schema.uxAuditProblems;

const UNFINISHED = ["queued", "checking"] as const;

export type NewUxAuditCapture = Omit<
  typeof captures.$inferInsert,
  "id" | "auditMarketId" | "createdAt"
>;
export type NewUxAuditFinding = Omit<
  typeof findings.$inferInsert,
  "id" | "auditMarketId" | "problemId" | "isNew" | "createdAt"
> & {
  /** The problem of an earlier audit that it is about, or null for a new one. */
  knownProblemId: string | null;
};

export async function findUxAudit(auditId: string) {
  const [audit] = await db.select().from(audits).where(eq(audits.id, auditId)).limit(1);
  return audit ?? null;
}

export async function setUxAuditWorkflowRunId(auditId: string, workflowRunId: string) {
  await db
    .update(audits)
    .set({ workflowRunId })
    .where(and(eq(audits.id, auditId), isNull(audits.workflowRunId)));
}

/** Null when it was cancelled, or taken by another run. */
export async function beginUxAudit(auditId: string): Promise<{ marketIds: string[] } | null> {
  return db.transaction(async (tx) => {
    const [audit] = await tx
      .update(audits)
      .set({ status: "checking", startedAt: new Date() })
      .where(and(eq(audits.id, auditId), eq(audits.status, "queued")))
      .returning({ id: audits.id });
    if (!audit) return null;
    const rows = await tx
      .select({ id: markets.id })
      .from(markets)
      .where(eq(markets.auditId, auditId))
      .orderBy(asc(markets.position));
    return { marketIds: rows.map(({ id }) => id) };
  });
}

export async function findUxAuditMarket(marketId: string): Promise<UxAuditMarketRow | null> {
  const [row] = await db
    .select({
      id: markets.id,
      auditId: markets.auditId,
      country: markets.country,
      locale: markets.locale,
      organizationId: audits.organizationId,
      siteUrl: audits.siteUrl,
      siteKey: audits.siteKey,
      includesCheckout: audits.includesCheckout,
    })
    .from(markets)
    .innerJoin(audits, eq(audits.id, markets.auditId))
    .where(eq(markets.id, marketId))
    .limit(1);
  return row ?? null;
}

/** Says what is being looked at. False when the audit was cancelled meanwhile. */
export async function setUxAuditMarketPlace(
  marketId: string,
  place: { page: UxAuditPage; device: UxAuditDevice },
) {
  const rows = await db
    .update(markets)
    .set({ status: "checking", currentPage: place.page, currentDevice: place.device })
    .where(and(eq(markets.id, marketId), inArray(markets.status, UNFINISHED)))
    .returning({ id: markets.id });
  return rows.length > 0;
}

/** False when the audit was cancelled meanwhile, and nothing was saved. */
export async function saveUxAuditCapture(marketId: string, capture: NewUxAuditCapture) {
  return db.transaction(async (tx) => {
    const [market] = await tx
      .select({ status: markets.status })
      .from(markets)
      .where(eq(markets.id, marketId))
      .for("update");
    if (market?.status !== "checking") return false;
    await tx.insert(captures).values({ ...capture, auditMarketId: marketId });
    return true;
  });
}

export async function listUxAuditCaptures(marketId: string) {
  return db
    .select()
    .from(captures)
    .where(eq(captures.auditMarketId, marketId))
    .orderBy(asc(captures.position));
}

export type UxAuditSavedCapture = Awaited<ReturnType<typeof listUxAuditCaptures>>[number];

/** Whether the workspace has verified that the site is its own. */
export async function hasVerifiedUxAuditSite(organizationId: string, siteKey: string) {
  const domains = schema.linkedDomains;
  const [domain] = await db
    .select({ id: domains.id })
    .from(domains)
    .where(
      and(
        eq(domains.organizationId, organizationId),
        eq(domains.domainKey, siteKey),
        eq(domains.status, "verified"),
      ),
    )
    .limit(1);
  return domain !== undefined;
}

export async function setUxAuditCheckoutOutcome(
  marketId: string,
  checkout: UxAuditCheckoutOutcome,
) {
  await db.update(markets).set({ checkout }).where(eq(markets.id, marketId));
}

/** More than this doesn't help to recognise a problem, and costs tokens in every audit. */
const MAX_KNOWN_PROBLEMS = 40;

/** What earlier audits found in this market of the site, as each was last described. */
export async function listKnownUxAuditProblems(market: UxAuditMarketRow) {
  const last = db
    .selectDistinctOn([findings.problemId], {
      id: findings.problemId,
      title: findings.title,
      reason: findings.reason,
      page: captures.page,
      url: captures.url,
      foundAt: findings.createdAt,
    })
    .from(findings)
    .innerJoin(problems, eq(problems.id, findings.problemId))
    .innerJoin(captures, eq(captures.id, findings.captureId))
    .where(
      and(
        eq(problems.organizationId, market.organizationId),
        eq(problems.siteKey, market.siteKey),
        eq(problems.country, market.country),
      ),
    )
    .orderBy(findings.problemId, desc(findings.createdAt))
    .as("last");
  return db.select().from(last).orderBy(desc(last.foundAt)).limit(MAX_KNOWN_PROBLEMS);
}

export type KnownUxAuditProblem = Awaited<ReturnType<typeof listKnownUxAuditProblems>>[number];

/**
 * Saves a market's problems, says which known ones are fixed, and marks it checked. False when the
 * audit was cancelled meanwhile.
 */
export async function completeUxAuditMarket(
  market: UxAuditMarketRow,
  { found, fixedProblemIds }: { found: readonly NewUxAuditFinding[]; fixedProblemIds: string[] },
) {
  const marketId = market.id;
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(markets)
      .set({ status: "checked", currentPage: null, currentDevice: null })
      .where(and(eq(markets.id, marketId), eq(markets.status, "checking")))
      .returning({ id: markets.id });
    if (!updated.length) return false;
    const known = found.flatMap(({ knownProblemId }) => knownProblemId ?? []);
    const cameBack = known.length
      ? await tx
          .select({ id: problems.id })
          .from(problems)
          .where(and(inArray(problems.id, known), isNotNull(problems.fixedByMarketId)))
      : [];
    if (known.length) {
      await tx.update(problems).set({ fixedByMarketId: null }).where(inArray(problems.id, known));
    }
    if (fixedProblemIds.length) {
      await tx
        .update(problems)
        .set({ fixedByMarketId: marketId })
        .where(and(inArray(problems.id, fixedProblemIds), isNull(problems.fixedByMarketId)));
    }
    if (found.length) {
      const { organizationId, siteKey, country } = market;
      const [checkedBefore] = await tx
        .select({ id: markets.id })
        .from(markets)
        .innerJoin(audits, eq(audits.id, markets.auditId))
        .where(
          and(
            eq(audits.organizationId, organizationId),
            eq(audits.siteKey, siteKey),
            eq(markets.country, country),
            eq(markets.status, "checked"),
            ne(markets.id, marketId),
          ),
        )
        .limit(1);
      const rows = found.map(({ knownProblemId, ...finding }) => ({
        ...finding,
        auditMarketId: marketId,
        problemId: knownProblemId ?? randomUUID(),
        isNew:
          checkedBefore !== undefined &&
          (!knownProblemId || cameBack.some(({ id }) => id === knownProblemId)),
      }));
      const created = rows.filter(({ problemId }) => !known.includes(problemId));
      if (created.length) {
        await tx
          .insert(problems)
          .values(created.map(({ problemId: id }) => ({ id, organizationId, siteKey, country })));
      }
      await tx.insert(findings).values(rows);
    }
    return true;
  });
}

/** Keeps the page it stopped at, which people see. */
export async function stopUxAuditMarket(marketId: string, reason: UxAuditProblem) {
  await db
    .update(markets)
    .set({ status: "not_finished", reason })
    .where(and(eq(markets.id, marketId), inArray(markets.status, UNFINISHED)));
}

/**
 * Ends an audit. It failed when no market could be checked. A market that a crash left open is
 * closed with it.
 */
export async function finishUxAudit(auditId: string, errorCode: string | null = null) {
  await db.transaction(async (tx) => {
    const [audit] = await tx
      .select({ status: audits.status })
      .from(audits)
      .where(eq(audits.id, auditId))
      .for("update");
    if (audit?.status !== "queued" && audit?.status !== "checking") return;
    await tx
      .update(markets)
      .set({ status: "not_finished", reason: "failed" })
      .where(and(eq(markets.auditId, auditId), inArray(markets.status, UNFINISHED)));
    const [checked] = await tx
      .select({ id: markets.id })
      .from(markets)
      .where(and(eq(markets.auditId, auditId), eq(markets.status, "checked")))
      .limit(1);
    await tx
      .update(audits)
      .set({ status: checked ? "finished" : "failed", errorCode, completedAt: new Date() })
      .where(eq(audits.id, auditId));
  });
}
