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
import { Autumn, AutumnError } from "autumn-js";
import { sql } from "drizzle-orm";

import { AUTUMN_API_VERSION, MIN_AI_CREDIT_BALANCE_USD } from "@/lib/billing/ai-features";
import { getAutumnApiUrl, getAutumnSecretKey } from "@/lib/billing/autumn-config";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { AI_CREDIT_WARNING_PERCENT } from "@/lib/billing/plan-usage";
import { db, type DatabaseClient } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { insertNotifications } from "./insert-notifications";
import { listOperatorsByOrganization } from "./workspace-operators";

const logger = createLogger("ai-credit-notifications");

/** Credit only goes down when AI is used, so only workspaces that used it lately are asked about. */
const USAGE_LOOKBACK_MS = 60 * 60 * 1000;
const CHECK_CONCURRENCY = 5;

export type AiCreditState = {
  level: "enough" | "low" | "used_up";
  /** Names the billing period, so that each period notifies once. */
  period: string;
};

/** Asks the billing service for a workspace's AI credit. Null when it has none to run out of. */
export type ReadAiCredit = (organizationId: string, now: Date) => Promise<AiCreditState | null>;

function createAutumnReader(secretKey: string): ReadAiCredit {
  const autumn = new Autumn({
    secretKey,
    serverURL: getAutumnApiUrl(),
    xApiVersion: AUTUMN_API_VERSION,
    failOpen: false,
  });
  return async (organizationId, now) => {
    const { allowed, balance } = await autumn.check({
      customerId: organizationId,
      featureId: autumnFeatureIds.aiTokens,
      requiredBalance: MIN_AI_CREDIT_BALANCE_USD,
    });
    return aiCreditState({ allowed, balance }, now);
  };
}

export function aiCreditState(
  {
    allowed,
    balance,
  }: {
    allowed: boolean;
    balance: {
      granted: number;
      remaining: number;
      unlimited: boolean;
      overageAllowed: boolean;
      nextResetAt: number | null;
    } | null;
  },
  now: Date,
): AiCreditState | null {
  if (!balance || balance.granted <= 0) return null;
  const period = balance.nextResetAt
    ? String(balance.nextResetAt)
    : now.toISOString().slice(0, "2026-01".length);
  if (!allowed) return { level: "used_up", period };
  const runsOut = !balance.unlimited && !balance.overageAllowed;
  // The share at which the meter on the Billing page turns amber.
  const isLow =
    runsOut && balance.remaining * 100 < balance.granted * (100 - AI_CREDIT_WARNING_PERCENT);
  return { level: isLow ? "low" : "enough", period };
}

/**
 * Workspaces that used managed AI lately, and those with an unread notification that may be out of
 * date. A workspace that pays its own provider has no credit to use up.
 */
async function listCandidates(database: DatabaseClient, since: Date) {
  const { rows } = await database.execute<{ id: string; name: string }>(sql`
    select o.id, o.name from organizations o
    where exists (
        select 1 from usage_events u
        where u.organization_id = o.id and u.created_at > ${since.toISOString()}::timestamptz
          and u.feature_id = 'ai_tokens' and u.credential_source is distinct from 'byok'
      )
      or exists (
        select 1 from usage_outbox u
        where u.organization_id = o.id and u.created_at > ${since.toISOString()}::timestamptz
      )
      or o.id in (
        select n.organization_id from issue_notifications n
        where n.type in ('ai_credit_low', 'ai_credit_used_up') and n.read_at is null
      )`);
  return rows;
}

/** Reads the notifications that no longer say how much credit the workspace has. */
async function markOutdatedRead(
  database: DatabaseClient,
  organizationId: string,
  level: AiCreditState["level"],
  now: Date,
): Promise<void> {
  const current = level === "enough" ? null : `ai_credit_${level}`;
  await database.execute(sql`
    update issue_notifications set read_at = ${now.toISOString()}::timestamptz
    where organization_id = ${organizationId}::uuid and read_at is null
      and type in ('ai_credit_low', 'ai_credit_used_up')
      and type is distinct from ${current}::text`);
}

/**
 * Tells the admins, who manage billing, once per billing period when little AI credit is left and
 * once when it is used up. A workspace that can't be checked is tried again by the next sweep.
 */
export async function runAiCreditSweep(input?: {
  now?: Date;
  database?: DatabaseClient;
  readAiCredit?: ReadAiCredit;
}): Promise<{ checked: number; failed: number; notified: number }> {
  const now = input?.now ?? new Date();
  const database = input?.database ?? db;
  const secretKey = getAutumnSecretKey();
  const readAiCredit = input?.readAiCredit ?? (secretKey ? createAutumnReader(secretKey) : null);
  if (!readAiCredit) return { checked: 0, failed: 0, notified: 0 };

  const candidates = await listCandidates(database, new Date(now.getTime() - USAGE_LOOKBACK_MS));
  if (candidates.length === 0) return { checked: 0, failed: 0, notified: 0 };

  let failed = 0;
  const short: { id: string; name: string; level: "low" | "used_up"; period: string }[] = [];
  await mapWithConcurrency(candidates, CHECK_CONCURRENCY, async ({ id, name }) => {
    try {
      const credit = await readAiCredit(id, now);
      const level = credit?.level ?? "enough";
      await markOutdatedRead(database, id, level, now);
      if (credit && level !== "enough") short.push({ id, name, level, period: credit.period });
    } catch (error) {
      failed += 1;
      // Autumn's answers can hold balances, so only the kind of error is logged.
      logger.warn(
        {
          organizationId: id,
          error: error instanceof Error ? error.name : "unknown",
          statusCode: error instanceof AutumnError ? error.statusCode : undefined,
        },
        "AI credit could not be checked",
      );
    }
  });
  if (short.length === 0) return { checked: candidates.length, failed, notified: 0 };

  const operators = await listOperatorsByOrganization(
    database,
    short.map(({ id }) => id),
  );
  const notificationIds = await insertNotifications(
    database,
    short.flatMap(({ id, name, level, period }) => {
      const type = `ai_credit_${level}` as const;
      return (operators.get(id) ?? [])
        .filter(({ role }) => role === "admin")
        .map(({ userId }) => ({
          organizationId: id,
          recipientUserId: userId,
          type,
          dedupeKey: `${type}:${id}:${period}`,
          payload: { issueTitle: name },
          createdAt: now,
        }));
    }),
  );
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return { checked: candidates.length, failed, notified: notificationIds.length };
}
