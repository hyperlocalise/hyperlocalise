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

import { differentReviewerColumns, normalizeDifferentReviewer } from "./different-reviewer";

describe("normalizeDifferentReviewer", () => {
  it("reads the older yes/no setting as the previous step", () => {
    expect(normalizeDifferentReviewer(true)).toBe("previous");
    expect(normalizeDifferentReviewer(false)).toBe("none");
    expect(normalizeDifferentReviewer(undefined)).toBe("none");
    expect(normalizeDifferentReviewer(null)).toBe("none");
  });

  it("keeps the three modes", () => {
    expect(normalizeDifferentReviewer("none")).toBe("none");
    expect(normalizeDifferentReviewer("previous")).toBe("previous");
    expect(normalizeDifferentReviewer("all_earlier")).toBe("all_earlier");
  });
});

describe("differentReviewerColumns", () => {
  it("sets both columns for every earlier step", () => {
    expect(differentReviewerColumns("all_earlier", "job_1")).toEqual({
      excludeAfterJobOwner: true,
      excludeAllEarlierOwners: true,
    });
  });

  it("sets only the previous-step column for the previous step", () => {
    expect(differentReviewerColumns("previous", "job_1")).toEqual({
      excludeAfterJobOwner: true,
      excludeAllEarlierOwners: false,
    });
    expect(differentReviewerColumns(true, "job_1")).toEqual({
      excludeAfterJobOwner: true,
      excludeAllEarlierOwners: false,
    });
  });

  it("excludes nobody for a task that comes after nothing", () => {
    expect(differentReviewerColumns("all_earlier", undefined)).toEqual({
      excludeAfterJobOwner: false,
      excludeAllEarlierOwners: false,
    });
  });
});
