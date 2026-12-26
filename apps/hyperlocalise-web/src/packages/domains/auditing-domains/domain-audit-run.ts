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
export type DomainAuditStatus =
  | "queued"
  | "crawling"
  | "scoring"
  | "succeeded"
  | "failed"
  | "cancelled";

/** How many findings changed since the run before. */
export type DomainAuditDiff = { new: number; unchanged: number; fixed: number };

/** One crawl of a domain, with its score once it has succeeded. */
export type DomainAuditRun = {
  id: string;
  status: DomainAuditStatus;
  createdAt: string;
  pageLimit: number;
  pagesDiscovered: number;
  pagesRendered: number;
  score: number | null;
  dimensionScores: {
    technical?: number | null;
    linguistic?: number | null;
    contextual?: number | null;
    visual?: number | null;
  } | null;
  /** Null on the first run of a domain. */
  diff: DomainAuditDiff | null;
  previousRunId: string | null;
  errorMessage: string | null;
};

export function isDeepAuditInFlight(status: DomainAuditStatus) {
  return status === "queued" || status === "crawling" || status === "scoring";
}

export type AuditSeverity = "critical" | "high" | "warning" | "medium" | "low" | "info";

export type AuditFinding = {
  id: string;
  severity: AuditSeverity;
  title: string;
  summary: string;
  url: string | null;
  templateKey: string | null;
  locale: string | null;
  location: string | null;
  evidence: string | null;
  advice: string | null;
  diffState: "new" | "unchanged" | "fixed";
};

/** One thing the audit looks at, such as the language attribute of each page. */
export type AuditCheck = { id: string; title: string; score: number | null };

/** What a run found, with one page of its findings. */
export type AuditRunDetail = {
  checks: Record<
    "failed" | "watch" | "aiAssessed" | "passed" | "notApplicable",
    readonly AuditCheck[]
  >;
  /** How far each failed check reaches, by the check's id. */
  checkReach: Record<string, { affectedPages: number; affectedTemplates: number }>;
  templateKeys: readonly string[];
  locales: readonly string[];
  findings: readonly AuditFinding[];
  findingsTotal: number;
};

export const AUDIT_FINDINGS_PAGE_SIZE = 50;

export type AuditFindingsFilter = {
  /** Only the findings of this check. */
  checkId?: string;
  severity?: Exclude<AuditSeverity, "warning">;
  templateKey?: string;
  locale?: string;
  diff?: "new" | "unchanged" | "fixed";
  /** How many findings come before the page that shows. */
  offset: number;
};

export const ALL_AUDIT_FINDINGS: AuditFindingsFilter = { offset: 0 };
