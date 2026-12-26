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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

const createWorkflowIssue = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ devTools: { createWorkflowIssue } }),
}));

import { runCreateIssueAction } from "./create-issue-action";

const STEP = {
  organizationId: "org_1",
  workosUserId: "user_1",
  tracker: "linear",
  destination: "LOC",
  title: "Checkout copy is late",
  description: "Two files are late.",
  priority: "high",
} as const;

function refuse(code: string, status: number | null, message = "Refused.") {
  createWorkflowIssue.mockRejectedValue(new GoSvcClientError({ code, status, message }));
}

describe("runCreateIssueAction", () => {
  beforeEach(() => {
    createWorkflowIssue.mockReset();
  });

  it("creates the issue as the person who set up the step", async () => {
    const issue = { identifier: "LOC-1", url: "https://linear.app/acme/issue/LOC-1" };
    createWorkflowIssue.mockResolvedValue({ issue });

    expect(await runCreateIssueAction(STEP)).toEqual({ ok: true, output: issue });
    const { tracker, ...body } = STEP;
    expect(createWorkflowIssue).toHaveBeenCalledWith(tracker, body, { signal: undefined });
  });

  it.each([
    ["missing_issue_tracker", { tracker: "" }],
    ["missing_issue_destination", { destination: "" }],
    ["missing_issue_title", { title: "" }],
    ["linear_not_connected", { workosUserId: undefined }],
  ] as const)("stops with %s before asking the tracker", async (code, change) => {
    expect(await runCreateIssueAction({ ...STEP, ...change })).toMatchObject({
      ok: false,
      error: { code },
    });
    expect(createWorkflowIssue).not.toHaveBeenCalled();
  });

  it.each(["jira_not_connected", "jira_pipes_needs_reauthorization", "jira_credentials_invalid"])(
    "says whose account to connect for %s",
    async (code) => {
      refuse(code, 400);
      expect(await runCreateIssueAction({ ...STEP, tracker: "jira" })).toEqual({
        ok: false,
        error: {
          code,
          message: expect.stringContaining(
            "Jira is not connected for the person who set up this step.",
          ),
        },
      });
    },
  );

  it("says that the person who set up the step lost access", async () => {
    refuse("forbidden", 403);
    expect(await runCreateIssueAction(STEP)).toMatchObject({
      ok: false,
      error: { code: "forbidden", message: expect.stringContaining("can no longer create") },
    });
  });

  it("gives the tracker's own reason", async () => {
    refuse("linear_team_not_found", 400, "Linear has no team with the key LOC.");
    expect(await runCreateIssueAction(STEP)).toEqual({
      ok: false,
      error: { code: "linear_team_not_found", message: "Linear has no team with the key LOC." },
    });
  });

  it.each(["network_error", "invalid_response", "issue_outcome_unknown"])(
    "asks a person to look when the outcome is unknown (%s)",
    async (code) => {
      refuse(code, null);
      expect(await runCreateIssueAction(STEP)).toMatchObject({
        ok: false,
        error: { code: "needs_attention", message: expect.stringContaining("may exist") },
      });
    },
  );

  it("lets a cancelled run stop", async () => {
    const abort = new DOMException("Aborted", "AbortError");
    createWorkflowIssue.mockRejectedValue(abort);
    await expect(runCreateIssueAction(STEP)).rejects.toBe(abort);
  });
});
