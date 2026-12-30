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
import { env } from "@/lib/env";
import type {
  GoSvcLocalisationAudit,
  GoSvcLocalisationAuditSitemapEntry,
  GoSvcLocalisationAuditsApi,
} from "@/lib/go-svc/go-svc-localisation-audits-api";
import type { GoSvcRequestOptions } from "@/lib/go-svc/go-svc-client.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";

import { asPublishedLocalisationAudit } from "./report-coverage";
import {
  findLocalisationAuditBySlug,
  listCompletedLocalisationAuditSlugs,
  listLocalisationAuditLeaderboard,
  listLocalisationAuditScoreCounts,
  rankLocalisationAuditLeaderboard,
  type LocalisationAuditLeaderboardEntry,
  type LocalisationAuditScoreCount,
} from "./store";

/*
 * What the public audit pages read, uncached. `LOCALISATION_AUDIT_GO_SVC_READS_ENABLED` chooses
 * between go-svc and the web app's own queries. Both give the same answers, as plain JSON.
 */

const READ_TIMEOUT_MS = 2_000;
const READ_ATTEMPTS = 2;
const RETRIED_STATUSES: ReadonlySet<number | null> = new Set([502, 503, 504]);
const RETRIED_CODES: ReadonlySet<string> = new Set(["network_error", "invalid_response"]);

async function readFromGoSvc<T>(
  read: (api: GoSvcLocalisationAuditsApi, options: GoSvcRequestOptions) => Promise<T>,
): Promise<T> {
  const api = createGoSvcServerClient().localisationAudits;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await read(api, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    } catch (error) {
      const retryable =
        error instanceof GoSvcClientError &&
        (RETRIED_CODES.has(error.code) || RETRIED_STATUSES.has(error.status));
      if (!retryable || attempt >= READ_ATTEMPTS) throw error;
    }
  }
}

/** The audit as the public may see it, or null when there is none. */
export async function readLocalisationAuditForPage(
  domainSlug: string,
): Promise<GoSvcLocalisationAudit | null> {
  if (env.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED) {
    try {
      return (await readFromGoSvc((api, options) => api.bySlug(domainSlug, options))).audit;
    } catch (error) {
      if (error instanceof GoSvcClientError && error.code === "localisation_audit_not_found") {
        return null;
      }
      throw error;
    }
  }

  const found = await findLocalisationAuditBySlug(domainSlug);
  if (!found) return null;
  const audit = asPublishedLocalisationAudit(found);
  return {
    id: audit.id,
    domainKey: audit.domainKey,
    domainSlug: audit.domainSlug,
    sourceUrl: audit.sourceUrl,
    status: audit.status,
    attemptNumber: audit.attemptNumber,
    progressStage: audit.progressStage,
    progressSnapshot: audit.progressSnapshot,
    score: audit.score,
    teaser: audit.teaser,
    report: audit.report,
    errorCode: audit.errorCode,
    errorMessage: audit.errorMessage,
    statusUpdatedAt: audit.statusUpdatedAt.toISOString(),
    lastAttemptAt: audit.lastAttemptAt?.toISOString() ?? null,
    completedAt: audit.completedAt?.toISOString() ?? null,
    createdAt: audit.createdAt.toISOString(),
    updatedAt: audit.updatedAt.toISOString(),
  };
}

export async function readLocalisationAuditLeaderboard(): Promise<
  LocalisationAuditLeaderboardEntry[]
> {
  if (env.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED) {
    const { entries } = await readFromGoSvc((api, options) => api.leaderboard(options));
    return rankLocalisationAuditLeaderboard(entries);
  }
  return listLocalisationAuditLeaderboard();
}

export async function readLocalisationAuditScoreCounts(): Promise<LocalisationAuditScoreCount[]> {
  if (env.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED) {
    return (await readFromGoSvc((api, options) => api.scoreCounts(options))).counts;
  }
  return listLocalisationAuditScoreCounts();
}

export async function readLocalisationAuditSitemap(): Promise<
  GoSvcLocalisationAuditSitemapEntry[]
> {
  if (env.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED) {
    return (await readFromGoSvc((api, options) => api.sitemap(options))).audits;
  }
  const audits = await listCompletedLocalisationAuditSlugs();
  return audits.flatMap(({ domainSlug, completedAt }) =>
    completedAt ? [{ domainSlug, completedAt: completedAt.toISOString() }] : [],
  );
}
