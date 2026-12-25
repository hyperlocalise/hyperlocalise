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

import {
  countSourceWords,
  DEFAULT_QA_SCORING_POLICY,
  defaultMqmSeverity,
  qaSeverityPoints,
  resolveQaScoringPolicy,
} from "./qa-scoring";

// go-svc scores runs (apps/go-svc/qa-report-quality_test.go and qa-report-mqm_test.go). The
// web app keeps the policy and counts the source words.

describe("resolveQaScoringPolicy", () => {
  it("falls back to scoring off", () => {
    expect(resolveQaScoringPolicy(undefined)).toEqual(DEFAULT_QA_SCORING_POLICY);
    expect(resolveQaScoringPolicy("nope")).toEqual(DEFAULT_QA_SCORING_POLICY);
  });

  it("clamps the threshold and drops unknown penalties", () => {
    expect(
      resolveQaScoringPolicy({
        enabled: true,
        passThreshold: 140,
        penalties: { spelling: "critical", made_up: "minor", length: "huge" },
      }),
    ).toEqual({
      ...DEFAULT_QA_SCORING_POLICY,
      enabled: true,
      passThreshold: 100,
      penalties: { spelling: "critical" },
    });
  });

  it("reads the estimate threshold and domain, falling back on bad values", () => {
    expect(resolveQaScoringPolicy({ estimationThreshold: 82, domain: "legal" })).toMatchObject({
      estimationThreshold: 82,
      domain: "legal",
    });
    expect(resolveQaScoringPolicy({ estimationThreshold: -4, domain: "aerospace" })).toMatchObject({
      estimationThreshold: 0,
      domain: "general",
    });
  });
});

describe("resolveQaScoringPolicy weights", () => {
  it("keeps valid dimension weights and severity points, dropping the rest", () => {
    expect(
      resolveQaScoringPolicy({
        dimensionWeights: {
          accuracy: 2,
          style: 0,
          made_up: 3,
          terminology: 50,
          locale_conventions: "x",
        },
        severityPoints: { critical: 10, major: -1, huge: 4, minor: 1.5 },
      }),
    ).toMatchObject({
      dimensionWeights: { accuracy: 2, style: 0 },
      severityPoints: { critical: 10, minor: 1.5 },
    });
  });

  it("uses the MQM default points for a severity the policy leaves out", () => {
    expect(qaSeverityPoints("critical", { critical: 10 })).toBe(10);
    expect(qaSeverityPoints("major", { critical: 10 })).toBe(5);
    expect(qaSeverityPoints("major", undefined)).toBe(5);
  });
});

describe("defaultMqmSeverity", () => {
  it("follows the check's level, except an overlong string counts as minor", () => {
    expect(defaultMqmSeverity("error")).toBe("major");
    expect(defaultMqmSeverity("warning")).toBe("minor");
    expect(defaultMqmSeverity("error", "placeholder_mismatch")).toBe("major");
    expect(defaultMqmSeverity("error", "length")).toBe("minor");
  });
});

describe("resolveQaScoringPolicy neutral penalty", () => {
  it("keeps a neutral penalty, which records a finding without points", () => {
    expect(resolveQaScoringPolicy({ penalties: { spelling: "neutral" } }).penalties).toEqual({
      spelling: "neutral",
    });
  });
});

describe("countSourceWords", () => {
  it("counts space-separated tokens in spaced scripts", () => {
    expect(countSourceWords("  Save {count} files now ", "en-US")).toBe(4);
    expect(countSourceWords("", "en-US")).toBe(0);
    expect(countSourceWords("   ", "en-US")).toBe(0);
  });

  it("segments Chinese, Japanese and Thai into words instead of one token per sentence", () => {
    expect(countSourceWords("我们今天去公园散步", "zh-CN")).toBeGreaterThan(3);
    expect(countSourceWords("今日は良い天気ですね", "ja-JP")).toBeGreaterThan(3);
    expect(countSourceWords("วันนี้อากาศดีมาก", "th-TH")).toBeGreaterThan(2);
  });

  it("falls back to a root segmenter for an unknown locale", () => {
    expect(countSourceWords("我们今天去公园散步", "not a locale")).toBeGreaterThan(3);
  });
});
