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

import { workspaceUpdatePath } from "./workspace-update-path";

describe("workspaceUpdatePath", () => {
  const payload = { contentSyncId: "sync_1" };

  it.each([
    ["project_due_soon", "/org/acme/projects/project_1"],
    ["project_overdue", "/org/acme/projects/project_1"],
    ["ai_credit_low", "/org/acme/settings/billing#plan-usage"],
    ["ai_credit_used_up", "/org/acme/settings/billing#plan-usage"],
    ["auto_topup_failed", "/org/acme/settings/billing#plan-usage"],
    ["plan_change_requested", "/org/acme/settings/billing#available-plans"],
    ["webhook_stopped", "/org/acme/settings/webhooks"],
    ["content_sync_failed", "/org/acme/projects/project_1/sync/sync_1"],
    ["run_failed", null],
  ])("opens %s at %s", (type, path) => {
    expect(workspaceUpdatePath("acme", { type, projectId: "project_1", payload })).toBe(path);
  });

  it("opens nothing for a project it doesn't know", () => {
    expect(
      workspaceUpdatePath("acme", { type: "project_overdue", projectId: "", payload: {} }),
    ).toBeNull();
  });
});
