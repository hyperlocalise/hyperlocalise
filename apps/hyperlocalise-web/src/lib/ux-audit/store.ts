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
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type {
  UxAuditDevice,
  UxAuditPage,
  UxAuditProblem,
} from "@/packages/ux-audits/checking-markets/ux-audit";

import type { UxAuditMarketRow } from "./types";

const audits = schema.uxAudits;
const markets = schema.uxAuditMarkets;
const captures = schema.uxAuditCaptures;
const findings = schema.uxAuditFindings;

const UNFINISHED = ["queued", "checking"] as const;

export type NewUxAuditCapture = Omit<
  typeof captures.$inferInsert,
  "id" | "auditMarketId" | "createdAt"
>;
export type NewUxAuditFinding = Omit<
  typeof findings.$inferInsert,
  "id" | "auditMarketId" | "createdAt"
>;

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

/** Saves a market's problems and marks it checked. False when the audit was cancelled meanwhile. */
export async function completeUxAuditMarket(marketId: string, found: readonly NewUxAuditFinding[]) {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(markets)
      .set({ status: "checked", currentPage: null, currentDevice: null })
      .where(and(eq(markets.id, marketId), eq(markets.status, "checking")))
      .returning({ id: markets.id });
    if (!updated.length) return false;
    if (found.length) {
      await tx
        .insert(findings)
        .values(found.map((finding) => ({ ...finding, auditMarketId: marketId })));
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
