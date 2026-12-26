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
/** A country, and the language its visitors get. */
export type UxAuditMarket = {
  id: string;
  /** The name people know the market by, such as "Japan". */
  name: string;
  /** The language and the country, such as `ja-JP`, which gives the flag. */
  locale: string;
};

/** What a visitor saw. The size is needed before the image loads, to show the right part of it. */
export type UxAuditCapture = { url: string; width: number; height: number };

/** A part of a capture, as shares of its width and height from 0 to 1. */
export type UxAuditRegion = { x: number; y: number; width: number; height: number };

export type UxAuditFinding = {
  id: string;
  /** What is wrong, in a few words: "Prices show in US dollars". */
  title: string;
  /** What it means for a visitor. */
  summary: string;
  /** What to change. */
  advice: string | null;
  /** The page it is on. */
  pageUrl: string;
  /** From 1 to 10. */
  impact: number;
  confidence: number;
  ease: number;
  capture: UxAuditCapture | null;
  region: UxAuditRegion | null;
};

/** Where a visit ends by design, because we don't sign in, enter codes or pay. */
export type UxAuditStop = "sign_in" | "code" | "payment";

/** Why a market has no complete result. */
export type UxAuditProblem =
  | "blocked"
  | "timed_out"
  | "failed"
  /** We couldn't browse from this country. */
  | "country_unavailable"
  | "cancelled";

export type UxAuditMarketStatus =
  | { code: "queued" }
  | { code: "checking" }
  | { code: "checked"; stoppedAt: UxAuditStop | null }
  | { code: "not_finished"; reason: UxAuditProblem };

export type UxAuditMarketRun = {
  market: UxAuditMarket;
  status: UxAuditMarketStatus;
  /** The page it is on, or the last one it opened. */
  currentUrl: string | null;
  latestCapture: UxAuditCapture | null;
  pageUrls: readonly string[];
  findings: readonly UxAuditFinding[];
};

export type UxAudit = {
  id: string;
  /** Without the protocol, such as "example.com". */
  site: string;
  status: "running" | "finished" | "cancelled" | "failed";
  /** Whether the workspace has proved that it owns the site. */
  siteIsVerified: boolean;
  markets: readonly UxAuditMarketRun[];
};

export type UxAuditMarketLabel = "fix_first" | "needs_work" | "works_well" | "not_finished";

/** A finding with the market it was found in. */
export type UxAuditMarketFinding = { finding: UxAuditFinding; market: UxAuditMarket };

/** Friction from 0 to 19 is low. */
const LOW_FRICTION_LIMIT = 20;
const HIGHEST_SCORE = 10;

/** What to fix first: a big problem we are sure about, that is quick to fix, comes on top. */
export function iceScore({ impact, confidence, ease }: UxAuditFinding) {
  return impact * confidence * ease;
}

/** How much one finding gets in the way, from 0 to 100. How hard it is to fix doesn't count. */
export function frictionScore({ impact, confidence }: UxAuditFinding) {
  return Math.round(100 * (impact / HIGHEST_SCORE) ** 2 * (confidence / HIGHEST_SCORE));
}

/** Every finding of an audit, the one to fix first on top. */
export function rankFindings(runs: readonly UxAuditMarketRun[]): UxAuditMarketFinding[] {
  return runs
    .flatMap(({ market, findings }) => findings.map((finding) => ({ finding, market })))
    .toSorted((a, b) => iceScore(b.finding) - iceScore(a.finding));
}

export function marketLabel(
  run: UxAuditMarketRun,
  fixFirstMarketId: string | null,
): UxAuditMarketLabel {
  if (run.status.code !== "checked") return "not_finished";
  if (run.market.id === fixFirstMarketId) return "fix_first";
  return run.findings.every((finding) => frictionScore(finding) < LOW_FRICTION_LIMIT)
    ? "works_well"
    : "needs_work";
}

export type UxAuditMarketSummary = {
  run: UxAuditMarketRun;
  label: UxAuditMarketLabel;
  biggest: UxAuditFinding | null;
  /** How many findings there are besides the biggest one. */
  otherCount: number;
};

/**
 * One summary for each market: the one with the problem to fix first, then by how much the biggest
 * problem gets in the way. Markets without any problem come last.
 */
export function summarizeMarkets(runs: readonly UxAuditMarketRun[]): UxAuditMarketSummary[] {
  const fixFirst = rankFindings(runs)[0] ?? null;
  const friction = (finding: UxAuditFinding | null) => (finding ? frictionScore(finding) : -1);

  return runs
    .map((run) => {
      const isFirst = run.market.id === fixFirst?.market.id;
      const biggest = isFirst
        ? fixFirst.finding
        : (run.findings.toSorted((a, b) => frictionScore(b) - frictionScore(a))[0] ?? null);
      return {
        run,
        label: marketLabel(run, fixFirst?.market.id ?? null),
        biggest,
        otherCount: Math.max(0, run.findings.length - 1),
        isFirst,
      };
    })
    .toSorted(
      (a, b) => Number(b.isFirst) - Number(a.isFirst) || friction(b.biggest) - friction(a.biggest),
    )
    .map(({ isFirst: _isFirst, ...summary }) => summary);
}
