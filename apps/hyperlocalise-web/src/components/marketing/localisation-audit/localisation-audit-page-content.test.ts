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
import { describe, expect, it } from "vite-plus/test";

import { LOCALISATION_AUDIT_DAILY_RUN_LIMIT } from "@/lib/localisation-audit/types";

import {
  getLocalisationAuditGuideHref,
  getLocalisationAuditPageCopy,
  getLocalisationAuditResultCopy,
  interpretScore,
  interpretScoreCtaBand,
} from "./localisation-audit-page-content";

describe("localisation audit page content", () => {
  it("interpolates ICU values in landing copy", () => {
    const copy = getLocalisationAuditPageCopy("en");

    expect(copy.notices.length).toBeGreaterThan(0);
    expect(copy.notices.every((notice) => notice.title.length > 0)).toBe(true);
    expect(copy.leaderboardScoreLabel({ score: 86 })).toBe("Score 86 out of 100");
    expect(copy.onePerDomain({ limit: LOCALISATION_AUDIT_DAILY_RUN_LIMIT })).toBe(
      `One free look per site. ${LOCALISATION_AUDIT_DAILY_RUN_LIMIT} a day across all sites.`,
    );
  });

  it("returns result copy and interpolates ICU values", () => {
    const copy = getLocalisationAuditResultCopy("en");

    expect(copy.progressStepOf({ current: 2, total: 5 })).toBe("Step 2 of 5");
    expect(copy.criteriaSummary({ passed: 8, watch: 2, failed: 3, na: 1 })).toBe(
      "8 passed · 2 to watch · 3 to fix · 1 not applicable",
    );
    expect(copy.relatedScoreLink({ name: "Northstar", score: 91 })).toBe(
      "Northstar, score 91 out of 100",
    );
    expect(copy.auditYoursBody({ domain: "acme.example" })).toBe(
      "This report is for acme.example. Enter your URL to get the same localisation score.",
    );
    expect(copy.runningHeading({ domain: "acme.com" })).toBe("Auditing acme.com");
    expect(copy.fixFirstGain({ points: "4.2" })).toBe("+4.2 pts");
    expect(copy.livePages({ count: 1 })).toBe("1 page sampled");
    expect(copy.livePages({ count: 6 })).toBe("6 pages sampled");
    expect(copy.breakdownCoverage({ factor: "0.86" })).toBe("Language coverage × 0.86");
    expect(copy.pagesExpand({ count: 6 })).toBe("Show all 6 pages");
    expect(copy.sampledPages({ count: 6 })).toContain("6 pages");
  });

  it("points the scoring guide at the requested locale", () => {
    expect(getLocalisationAuditGuideHref("en")).toBe(
      "/en/blog/what-is-a-website-localisation-audit",
    );
    expect(getLocalisationAuditGuideHref("fr-FR")).toBe(
      "/fr-FR/blog/what-is-a-website-localisation-audit",
    );
  });

  it("maps scores to ratings and CTA bands", () => {
    expect(interpretScore(94)).toBe("excellent");
    expect(interpretScore(51)).toBe("needs-improvement");
    expect(interpretScore(null)).toBe("unknown");
    expect(interpretScoreCtaBand("good")).toBe("high");
    expect(interpretScoreCtaBand("poor")).toBe("low");
  });
});
