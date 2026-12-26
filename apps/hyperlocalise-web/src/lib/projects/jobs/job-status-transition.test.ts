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

import { canTransitionJobStatus, isTerminalJobStatus } from "./job-status-transition";

describe("job status transitions", () => {
  it.each([
    ["queued", "running"],
    ["queued", "waiting_for_review"],
    ["running", "succeeded"],
    ["running", "failed"],
    ["waiting_for_review", "succeeded"],
    ["waiting_for_review", "cancelled"],
  ] as const)("allows %s to transition to %s", (from, to) => {
    expect(canTransitionJobStatus(from, to)).toBe(true);
  });

  it.each([
    ["queued", "succeeded"],
    ["running", "queued"],
    ["waiting_for_review", "running"],
    ["succeeded", "running"],
    ["failed", "queued"],
    ["cancelled", "running"],
  ] as const)("rejects %s to %s", (from, to) => {
    expect(canTransitionJobStatus(from, to)).toBe(false);
  });

  it("does not treat a repeated status as a transition", () => {
    expect(canTransitionJobStatus("running", "running")).toBe(false);
  });

  it.each(["succeeded", "failed", "cancelled"] as const)(
    "keeps terminal status %s closed",
    (status) => {
      expect(isTerminalJobStatus(status)).toBe(true);
    },
  );
});
