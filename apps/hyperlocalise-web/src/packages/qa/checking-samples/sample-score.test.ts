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

import type { SampleError, SampleString } from "./sample";
import { scoreSample } from "./sample-score";

const error = (
  severity: SampleError["severity"],
  dimension: SampleError["dimension"] = "accuracy",
) => ({
  id: severity,
  dimension,
  subcategory: null,
  severity,
  spanStart: null,
  spanEnd: null,
  comment: "",
});
const string = (words: number, errors: SampleError[], part: SampleString["part"] = "random") => ({
  id: String(words),
  part,
  source: "",
  target: "",
  words,
  estimate: null,
  checked: true,
  errors,
});

describe("scoreSample", () => {
  it("divides the points by the words of the random strings only", () => {
    const result = scoreSample(
      [string(1000, [error("major"), error("minor")]), string(50, [error("critical")], "risky")],
      { passMark: 98 },
    );
    expect(result).toMatchObject({
      score: 99.4,
      points: 6,
      allowed: 20,
      passed: true,
      lost: false,
    });
  });

  it("fails on a critical error, whatever the score is", () => {
    const result = scoreSample([string(10_000, [error("critical")])], { passMark: 95 });
    expect(result).toMatchObject({ score: 99.75, passed: false, lost: true });
  });

  it("still passes when the points are exactly the ones allowed", () => {
    const strings = [string(100, [error("minor"), error("minor")])];
    expect(scoreSample(strings, { passMark: 98 })).toMatchObject({ score: 98, passed: true });
    expect(scoreSample(strings, { passMark: 98.5 }).passed).toBe(false);
  });

  it("uses the project's own points and weights", () => {
    const rules = {
      passMark: 95,
      severityPoints: { major: 10 },
      dimensionWeights: { style: 0.5 },
    };
    expect(scoreSample([string(100, [error("major", "style")])], rules).points).toBe(5);
  });

  it("allows parts of a point when the project's weights cost them", () => {
    const strings = [string(90, [error("minor")])];
    expect(scoreSample(strings, { passMark: 99 }).allowed).toBe(0);
    expect(scoreSample(strings, { passMark: 99, severityPoints: { minor: 0.33 } })).toMatchObject({
      points: 0.33,
      allowed: 0.9,
      passed: true,
    });
  });

  it("has a score without any words", () => {
    expect(scoreSample([string(0, [])], { passMark: 95 }).score).toBe(100);
    expect(scoreSample([string(0, [error("minor")])], { passMark: 95 }).score).toBe(0);
  });
});
