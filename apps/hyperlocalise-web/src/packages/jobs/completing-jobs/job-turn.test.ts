"use client";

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

import { jobTurn } from "./job-turn";

const clear = { untranslatedStrings: 0, mustFixFindings: 0, openQueries: 0 };
const mine = {
  status: "waiting_for_review",
  isMine: true,
  isUnanswered: false,
  canRetry: false,
  checks: clear,
};

describe("jobTurn", () => {
  it("is ready once nothing stops Mark done", () => {
    expect(jobTurn(mine)).toBe("ready");
    expect(jobTurn({ ...mine, checks: { ...clear, openQueries: 1 } })).toBe("needsYou");
    expect(jobTurn({ ...mine, checks: undefined })).toBe("needsYou");
  });

  it("asks the owner for an answer, also before the task opens", () => {
    expect(jobTurn({ ...mine, status: "queued", isUnanswered: true })).toBe("needsYou");
    expect(jobTurn({ ...mine, status: "queued" })).toBeNull();
  });

  it("leaves other people's work alone", () => {
    expect(jobTurn({ ...mine, isMine: false })).toBeNull();
    expect(jobTurn({ ...mine, status: "succeeded" })).toBeNull();
  });

  it("asks whoever may retry a failed job", () => {
    const failed = { ...mine, status: "failed", isMine: false, checks: undefined };
    expect(jobTurn({ ...failed, canRetry: true })).toBe("needsYou");
    expect(jobTurn(failed)).toBeNull();
  });
});
