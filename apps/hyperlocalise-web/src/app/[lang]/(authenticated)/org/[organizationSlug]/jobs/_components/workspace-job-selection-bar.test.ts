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
// @vitest-environment happy-dom

import { describe, expect, it } from "vite-plus/test";

import { summarizeBulkJobResults } from "./workspace-job-selection-bar";
import { workspaceJobSelectionBarMessages as messages } from "./workspace-job-selection-bar.messages";

describe("summarizeBulkJobResults", () => {
  it("gives each reason a job failed its own message", () => {
    const summary = summarizeBulkJobResults("update", [
      { id: "a", outcome: "updated" },
      { id: "b", outcome: "failed", error: "job_finished" },
      { id: "c", outcome: "failed", error: "job_finished" },
      { id: "d", outcome: "failed", error: "job_not_found" },
      { id: "e", outcome: "failed", error: "assignee_not_assignable" },
      { id: "f", outcome: "failed", error: "provider_job_not_updatable" },
      { id: "g", outcome: "failed", error: "something_new" },
    ]);
    expect(summary.changedIds).toEqual(["a"]);
    expect(summary.skipped).toEqual([
      [messages.cancelSkipped, 2],
      [messages.notFoundSkipped, 1],
      [messages.ownerSkipped, 1],
      [messages.tmsSkipped, 1],
      [messages.updateSkipped, 1],
    ]);
  });

  it("reads job_action_unavailable by action", () => {
    const failed = [{ id: "a", outcome: "failed" as const, error: "job_action_unavailable" }];
    expect(summarizeBulkJobResults("cancel", failed).skipped).toEqual([
      [messages.cancelSkipped, 1],
    ]);
    expect(summarizeBulkJobResults("delete", failed).skipped).toEqual([
      [messages.deleteSkipped, 1],
    ]);
    expect(summarizeBulkJobResults("dismiss_failures", failed).skipped).toEqual([
      [messages.dismissSkipped, 1],
    ]);
  });

  it("counts the later tasks a cascade cancelled once, leaving out ticked ones", () => {
    const summary = summarizeBulkJobResults("cancel", [
      { id: "a", outcome: "cancelled", cancelledLaterJobIds: ["b", "x", "y"] },
      { id: "b", outcome: "cancelled", cancelledLaterJobIds: [] },
      { id: "c", outcome: "cancelled", cancelledLaterJobIds: ["y"] },
    ]);
    expect(summary.changedIds).toEqual(["a", "b", "c"]);
    expect(summary.laterCount).toBe(2);
    expect(summary.skipped).toEqual([]);
  });
});
