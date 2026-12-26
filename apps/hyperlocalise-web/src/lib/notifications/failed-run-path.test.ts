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

import { failedRunPath } from "./failed-run-path";

describe("failedRunPath", () => {
  it("opens the run in its workflow", () => {
    expect(
      failedRunPath("acme", { issueTitle: "Sync", visualWorkflowId: "wf_1", runId: "run_1" }),
    ).toBe("/org/acme/automations/visual-workflows/wf_1?run=run_1");
  });

  it("opens the run in the history of its automation", () => {
    expect(
      failedRunPath("acme", { issueTitle: "Sync", automationId: "auto_1", runId: "run_1" }),
    ).toBe("/org/acme/automations/auto_1?tab=history&run=run_1");
  });

  it("has nothing to open without either", () => {
    expect(failedRunPath("acme", { issueTitle: "Sync" })).toBeNull();
  });
});
