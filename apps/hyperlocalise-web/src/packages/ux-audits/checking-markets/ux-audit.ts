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
/** A country whose visitors we follow. */
export type UxAuditMarket = {
  id: string;
  /** The name people know the market by, such as "Japan". */
  name: string;
  /** The languages of its visitors, such as `ja`. We ask the site for the first one. */
  languages: readonly string[];
};

export type UxAuditDevice = "phone" | "desktop";

export type UxAuditPage =
  | "home"
  | "pricing"
  | "product"
  | "sign_up"
  | "checkout"
  | "payment"
  | "help"
  | "other";

/** What a visitor saw. The size is needed before the image loads, to show the right part of it. */
export type UxAuditCapture = { url: string; width: number; height: number };

/** A part of a capture, as shares of its width and height from 0 to 1. */
export type UxAuditRegion = { x: number; y: number; width: number; height: number };

/** The visit in which a problem was seen, and what a developer needs to see it again. */
export type UxAuditVisit = {
  /** An ISO date and time. */
  at: string;
  city: string | null;
  /** The language the site was asked for, such as `ja-JP`. */
  language: string;
  /** Such as "Pixel 9". */
  deviceName: string | null;
  timeZone: string | null;
  /** How the site answered, such as "200, text/html". */
  response: string | null;
  loadMs: number | null;
  /** A selector for the part of the page. */
  element: string | null;
  found: string | null;
  expected: string | null;
};

/** Where a problem was sent. */
export type UxAuditIssue = { tracker: "linear" | "jira"; identifier: string; url: string };

export type UxAuditFinding = {
  id: string;
  /** The same problem keeps it from one audit to the next. */
  problemId: string;
  /** This market was checked before, without this problem. */
  isNew: boolean;
  /** Someone decided not to fix it, so it counts for nothing. */
  dismissed: boolean;
  issues: readonly UxAuditIssue[];
  /** What is wrong, in a few words: "Prices show in US dollars". */
  title: string;
  /** The same with its market in it, for where one problem stands alone. */
  headline: string;
  /** What it means for a visitor. */
  reason: string;
  /** What to change. */
  advice: string | null;
  page: UxAuditPage;
  pageUrl: string;
  devices: readonly UxAuditDevice[];
  /** From 1 to 10. */
  impact: number;
  confidence: number;
  ease: number;
  capture: UxAuditCapture | null;
  region: UxAuditRegion | null;
  /** What the capture shows, such as "Card is the only choice". */
  captureNote: string | null;
  /** The same page in a market where it works. */
  comparison: { marketName: string; capture: UxAuditCapture; note: string } | null;
  visit: UxAuditVisit | null;
};

/** Why a market has no complete result. */
export type UxAuditProblem =
  | "blocked"
  | "timed_out"
  | "failed"
  /** We couldn't browse from this country. */
  | "country_unavailable"
  | "cancelled";

/** How far a visitor got in the checkout. We stop at the payment, before anything is ordered. */
export type UxAuditCheckoutOutcome =
  | "reached_payment"
  /** Nothing to buy, or no way to the checkout. */
  | "not_found"
  /** The checkout asked for an account. */
  | "needs_account"
  | "stuck"
  | "blocked"
  | "failed";

export type UxAuditMarketStatus =
  | { code: "queued" }
  | { code: "checking"; page: UxAuditPage | null; device: UxAuditDevice }
  | { code: "checked" }
  | { code: "not_finished"; reason: UxAuditProblem; page: UxAuditPage | null };

/** What makes a score. */
export type UxAuditRating = { impact: number; confidence: number };

/** The last finished check of a market before this one. */
export type UxAuditPreviousCheck = {
  includedCheckout: boolean;
  /** Its problems, without the ones this audit couldn't look at again. */
  ratings: readonly UxAuditRating[];
};

export type UxAuditMarketRun = {
  market: UxAuditMarket;
  status: UxAuditMarketStatus;
  findings: readonly UxAuditFinding[];
  /** Null when the checkout wasn't part of the audit. */
  checkout: UxAuditCheckoutOutcome | null;
  /** Problems from before that this audit saw solved. */
  fixed: readonly { problemId: string; title: string; page: UxAuditPage }[];
  /** Null for the first check of a market. */
  previous: UxAuditPreviousCheck | null;
};

export type UxAudit = {
  id: string;
  /** Without the protocol, such as "example.com". */
  site: string;
  status: "running" | "finished" | "cancelled" | "failed";
  /** An ISO date and time, or null while it runs. */
  finishedAt: string | null;
  pageCount: number;
  devices: readonly UxAuditDevice[];
  includesCheckout: boolean;
  /** The workspace proved that the site is its own. Only then can an audit go through checkout. */
  siteVerified: boolean;
  /** When this site is audited again, or null when it isn't repeated. */
  nextRunAt: string | null;
  markets: readonly UxAuditMarketRun[];
};

/** A finding with the market it was found in. */
export type UxAuditMarketFinding = { finding: UxAuditFinding; market: UxAuditMarket };

export type UxAuditPriority = "fix_first" | "fix_soon" | "minor";
export type UxAuditScoreLabel = "poor" | "needs_work" | "good";
export type UxAuditLevel = "low" | "medium" | "high";

const HIGHEST_RATING = 10;
const FIX_FIRST_FRICTION = 40;
const FIX_SOON_FRICTION = 20;
const PRIORITIES: readonly UxAuditPriority[] = ["fix_first", "fix_soon", "minor"];

/** How much one finding gets in the way, from 0 to 100. How hard it is to fix doesn't count. */
export function frictionScore({ impact, confidence }: UxAuditRating) {
  return Math.round(100 * (impact / HIGHEST_RATING) ** 2 * (confidence / HIGHEST_RATING));
}

export function priorityOf(finding: UxAuditFinding): UxAuditPriority {
  const friction = frictionScore(finding);
  if (friction >= FIX_FIRST_FRICTION) return "fix_first";
  return friction >= FIX_SOON_FRICTION ? "fix_soon" : "minor";
}

export function effortOf({ ease }: UxAuditFinding): UxAuditLevel {
  if (ease >= 8) return "low";
  return ease >= 5 ? "medium" : "high";
}

export function confidenceOf({ confidence }: UxAuditFinding): UxAuditLevel {
  if (confidence >= 8) return "high";
  return confidence >= 5 ? "medium" : "low";
}

/**
 * How little gets in a visitor's way, from 0 to 100, where 100 is nothing at all. Each problem takes
 * its share of what the ones before it left. Null when the market wasn't checked completely.
 */
export function marketScore(run: UxAuditMarketRun): number | null {
  return run.status.code === "checked" ? scoreOf(openFindings(run)) : null;
}

function scoreOf(ratings: readonly UxAuditRating[]) {
  const left = ratings.reduce((share, item) => share * (1 - frictionScore(item) / 100), 1);
  return Math.round(100 * left);
}

/** The problems of a market without the dismissed ones. */
export function openFindings({ findings }: UxAuditMarketRun) {
  return findings.filter(({ dismissed }) => !dismissed);
}

export type UxAuditScoreChange =
  | { code: "none" }
  | { code: "up" | "down"; from: number }
  /** Lower only because this audit went through the checkout for the first time. */
  | { code: "checked_more" };

/** How a market's score moved since its last check. Null for the first one. */
export function scoreChange(run: UxAuditMarketRun): UxAuditScoreChange | null {
  const score = marketScore(run);
  if (score === null || !run.previous) return null;
  const from = scoreOf(run.previous.ratings);
  if (score === from) return { code: "none" };
  if (score > from) return { code: "up", from };
  // The checkout explains the loss only when the other pages alone would not have caused it.
  const withoutCheckout = scoreOf(openFindings(run).filter(({ page }) => !isCheckoutPage(page)));
  const sawMore = run.checkout !== null && !run.previous.includedCheckout;
  return sawMore && withoutCheckout >= from ? { code: "checked_more" } : { code: "down", from };
}

export function isCheckoutPage(page: UxAuditPage) {
  return page === "checkout" || page === "payment";
}

export function scoreLabel(score: number): UxAuditScoreLabel {
  if (score <= 50) return "poor";
  return score <= 80 ? "needs_work" : "good";
}

const iceScore = ({ impact, confidence, ease }: UxAuditFinding) => impact * confidence * ease;

/**
 * The open findings of an audit, or the dismissed ones: by priority, and in each priority the best
 * return for the work.
 */
export function rankFindings(
  runs: readonly UxAuditMarketRun[],
  { dismissed = false }: { dismissed?: boolean } = {},
): UxAuditMarketFinding[] {
  return runs
    .flatMap(({ market, findings }) =>
      findings
        .filter((finding) => finding.dismissed === dismissed)
        .map((finding) => ({ finding, market })),
    )
    .toSorted(
      (a, b) =>
        PRIORITIES.indexOf(priorityOf(a.finding)) - PRIORITIES.indexOf(priorityOf(b.finding)) ||
        iceScore(b.finding) - iceScore(a.finding),
    );
}

export type UxAuditScoredMarket = {
  market: UxAuditMarket;
  score: number;
  change: UxAuditScoreChange | null;
};

/** The markets that were checked completely, the one that needs the most work on top. */
export function scoredMarkets(runs: readonly UxAuditMarketRun[]): UxAuditScoredMarket[] {
  return runs
    .flatMap((run) => {
      const score = marketScore(run);
      return score === null ? [] : [{ market: run.market, score, change: scoreChange(run) }];
    })
    .toSorted((a, b) => a.score - b.score);
}
