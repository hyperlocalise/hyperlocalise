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
  getJobProviderActionAvailability,
  isJobProviderActionAvailable,
} from "@/lib/providers/jobs/job-provider-actions";

describe("job provider actions", () => {
  it("enables crowdin translate and review actions", () => {
    const actions = getJobProviderActionAvailability("crowdin");
    const translate = actions.find((action) => action.id === "translate_with_agent");
    const review = actions.find((action) => action.id === "review_with_agent");

    expect(translate).toMatchObject({ visible: true, enabled: true });
    expect(review).toMatchObject({ visible: true, enabled: true });
    expect(isJobProviderActionAvailable("crowdin", "translate_with_agent")).toBe(true);
    expect(isJobProviderActionAvailable("crowdin", "review_with_agent")).toBe(true);
    expect(actions.map((action) => action.id)).not.toContain("run_qa_checks");
    expect(actions.map((action) => action.id)).not.toContain("fix_qa_issues");
  });

  it("shows phrase comment write-back as disabled when no pusher exists", () => {
    const actions = getJobProviderActionAvailability("phrase");
    const commentAction = actions.find((action) => action.id === "leave_provider_comment");

    expect(commentAction).toMatchObject({
      visible: true,
      enabled: false,
    });
    expect(commentAction?.disabledReason).toContain("does not support writing comments");
    expect(isJobProviderActionAvailable("phrase", "leave_provider_comment")).toBe(false);
  });

  it("enables comment write-back for crowdin", () => {
    const commentAction = getJobProviderActionAvailability("crowdin").find(
      (action) => action.id === "leave_provider_comment",
    );

    expect(commentAction).toMatchObject({ visible: true, enabled: true });
    expect(isJobProviderActionAvailable("crowdin", "leave_provider_comment")).toBe(true);
  });

  // go-svc starts agent runs and keeps this as its own table (`providerJobActions` in
  // apps/go-svc/project-org-job-agent-run-start.go). Change both when a connector changes.
  it("offers every action on every TMS, except comments on Phrase", () => {
    const unavailable = ["crowdin", "smartling", "phrase", "lokalise"].flatMap((provider) =>
      getJobProviderActionAvailability(provider)
        .filter((action) => !isJobProviderActionAvailable(provider, action.id))
        .map((action) => `${provider}:${action.id}`),
    );
    expect(unavailable).toEqual(["phrase:leave_provider_comment"]);
    expect(
      getJobProviderActionAvailability("crowdin").map((action) => [action.id, action.agentRunKind]),
    ).toEqual([
      ["translate_with_agent", "translate"],
      ["review_with_agent", "review"],
      ["leave_provider_comment", "comment_only"],
      ["push_approved_changes", "translate"],
    ]);
  });

  it("returns no visible actions for unknown providers", () => {
    const actions = getJobProviderActionAvailability("unknown-provider");
    expect(actions.every((action) => !action.visible)).toBe(true);
  });
});
