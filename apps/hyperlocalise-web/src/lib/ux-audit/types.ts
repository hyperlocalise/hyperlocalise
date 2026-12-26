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
  UxAuditCheckoutOutcome,
  UxAuditDevice,
  UxAuditPage,
  UxAuditProblem,
  UxAuditRegion,
} from "@/packages/ux-audits/checking-markets/ux-audit";

export type { UxAuditCheckoutOutcome };

export type UxAuditRunStatus = "queued" | "checking" | "finished" | "failed" | "cancelled";

export type UxAuditMarketRunStatus = "queued" | "checking" | "checked" | "not_finished";

/** A person started it, or it was the workspace's weekly repeat. */
export type UxAuditTrigger = "manual" | "weekly";

/** A market of the weekly repeat, such as `JP` with `ja-JP`. */
export type UxAuditScheduleMarket = { country: string; locale: string };

export const UX_AUDIT_FINDING_CATEGORIES = [
  "language",
  "prices",
  "payment",
  "dates_and_units",
  "forms",
  "trust",
  "content",
  "layout",
  "navigation",
  "speed",
] as const;

export type UxAuditFindingCategory = (typeof UX_AUDIT_FINDING_CATEGORIES)[number];

/** A visible piece of a page. Its place is a share of the capture, from 0 to 1. */
export type UxAuditPageElement = {
  id: string;
  /** A selector that finds it again on the page. */
  selector: string;
  text: string;
  region: UxAuditRegion;
};

/** What a page said, kept so that it can be judged again without opening it again. */
export type UxAuditPageEvidence = {
  title: string;
  /** What the page says its language is. */
  language: string | null;
  elements: UxAuditPageElement[];
};

/** Most pages opened for one market. With 16 markets, an audit stays under 100 pages. */
export const UX_AUDIT_PAGES_PER_MARKET = 6;

/** Markets visited at the same time, so that one audit doesn't take every browser we may open. */
export const UX_AUDIT_MARKETS_AT_ONCE = 3;

export type UxAuditEventData = { auditId: string };

export type UxAuditMarketRow = {
  id: string;
  auditId: string;
  organizationId: string;
  siteUrl: string;
  siteKey: string;
  includesCheckout: boolean;
  country: string;
  locale: string;
};

/** What go-svc returns. Pictures are ids of stored files. */
export type UxAuditWireCapture = { fileId: string; width: number; height: number };

export type UxAuditWireIssue = {
  tracker: "linear" | "jira";
  /** Such as `ENG-12`. */
  identifier: string;
  url: string;
};

/** A problem that this audit saw fixed. */
export type UxAuditWireFixed = { problemId: string; title: string; page: UxAuditPage };

export type UxAuditWireFinding = {
  id: string;
  /** The same problem keeps it from one audit to the next. */
  problemId: string;
  /** Not seen in this market before, in a market that was checked before. */
  isNew: boolean;
  dismissed: boolean;
  issues: UxAuditWireIssue[];
  title: string;
  headline: string;
  reason: string;
  advice: string | null;
  page: UxAuditPage;
  pageUrl: string;
  devices: UxAuditDevice[];
  impact: number;
  confidence: number;
  ease: number;
  capture: UxAuditWireCapture;
  captureNote: string | null;
  region: UxAuditRegion | null;
  element: string | null;
  found: string | null;
  expected: string | null;
  visitedAt: string;
  response: string | null;
  loadMs: number | null;
};

export type UxAuditWire = {
  id: string;
  /** The host without `www.`. */
  siteKey: string;
  status: UxAuditRunStatus;
  completedAt: string | null;
  pageCount: number;
  includesCheckout: boolean;
  /** Whether the workspace verified this site, so that its checkout can be checked. */
  siteVerified: boolean;
  /** When this site is audited again, or null when it isn't repeated. */
  nextRunAt: string | null;
  markets: Array<{
    /** An ISO country, such as `JP`. */
    country: string;
    /** What the site was asked for, such as `ja-JP`. */
    locale: string;
    status: UxAuditMarketRunStatus;
    reason: UxAuditProblem | null;
    page: UxAuditPage | null;
    device: UxAuditDevice | null;
    checkout: UxAuditCheckoutOutcome | null;
    findings: UxAuditWireFinding[];
    fixed: UxAuditWireFixed[];
    /** The check before this one, or null for the first. */
    previous: {
      includedCheckout: boolean;
      /** Its open problems, without the ones that this audit couldn't look at again. */
      ratings: Array<{ impact: number; confidence: number }>;
    } | null;
  }>;
};
