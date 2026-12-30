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
import type {
  LocalisationAuditProgressSnapshot,
  LocalisationAuditProgressStage,
  LocalisationAuditReport,
  LocalisationAuditTeaser,
} from "@/lib/localisation-audit/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import type { GoSvcRequest } from "./go-svc-request";

/** A public localisation audit, as anyone may see it. Times are ISO strings. */
export type GoSvcLocalisationAudit = {
  id: string;
  domainKey: string;
  domainSlug: string;
  sourceUrl: string;
  status: string;
  attemptNumber: number;
  progressStage: LocalisationAuditProgressStage | null;
  progressSnapshot: LocalisationAuditProgressSnapshot | null;
  score: number | null;
  teaser: LocalisationAuditTeaser | null;
  report: LocalisationAuditReport | null;
  errorCode: string | null;
  errorMessage: string | null;
  statusUpdatedAt: string;
  lastAttemptAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** A scored audit. The name and logo are as the audited site gave them, so clean them first. */
export type GoSvcLocalisationAuditLeaderboardEntry = {
  domainKey: string;
  domainSlug: string;
  score: number;
  companyName: string | null;
  logoUrl: string | null;
  methodologyVersion: number;
};

export type GoSvcLocalisationAuditScoreCount = {
  methodologyVersion: number;
  score: number;
  audits: number;
};

export type GoSvcLocalisationAuditSitemapEntry = { domainSlug: string; completedAt: string };

/** What the public audit pages read. The routes take the service token only. */
export class GoSvcLocalisationAuditsApi {
  constructor(private readonly request: GoSvcRequest) {}

  bySlug(domainSlug: string, options?: GoSvcRequestOptions) {
    return this.request.json<{ audit: GoSvcLocalisationAudit }>(
      `/internal/localisation-audits/by-slug/${encodeURIComponent(domainSlug)}`,
      options,
    );
  }

  /** The best audits, best first. */
  leaderboard(options?: GoSvcRequestOptions) {
    return this.request.json<{ entries: GoSvcLocalisationAuditLeaderboardEntry[] }>(
      "/internal/localisation-audits/leaderboard",
      options,
    );
  }

  scoreCounts(options?: GoSvcRequestOptions) {
    return this.request.json<{ counts: GoSvcLocalisationAuditScoreCount[] }>(
      "/internal/localisation-audits/score-counts",
      options,
    );
  }

  /** The audits that finished last. */
  sitemap(options?: GoSvcRequestOptions) {
    return this.request.json<{ audits: GoSvcLocalisationAuditSitemapEntry[] }>(
      "/internal/localisation-audits/sitemap",
      options,
    );
  }
}
