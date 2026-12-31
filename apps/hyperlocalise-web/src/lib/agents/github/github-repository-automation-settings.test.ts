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
  branchMatchesAutomationPatterns,
  buildGithubRepoAutomationDispatchPayload,
  computeNextScheduledRunAt,
  DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
  mergeGithubRepositoryAutomationSettings,
  resolveNextRunAtForSettings,
  shouldRunAutomationForPushBranch,
  validateGithubRepositoryAutomationSettings,
} from "./github-repository-automation-settings";

describe("github repository automation settings", () => {
  it("uses safe defaults when no overrides exist", () => {
    expect(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS).toEqual({
      workflows: {
        pushSource: { enabled: false },
        pullTranslations: { enabled: false },
        validation: { enabled: false, blockOnFailure: true },
      },
      trigger: null,
      statusCheck: { enabled: false, mode: "blocking" },
    });
  });

  it("keeps a commit message that is left out, and goes back to ours when it is empty", () => {
    const merge = (
      base: typeof DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      commitMessage?: string,
    ) =>
      mergeGithubRepositoryAutomationSettings(base, {
        workflows: { pullTranslations: { enabled: true, commitMessage } },
      });

    const saved = merge(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS, "WEB-12 Texts");
    expect(saved.workflows.pullTranslations.commitMessage).toBe("WEB-12 Texts");
    expect(merge(saved).workflows.pullTranslations.commitMessage).toBe("WEB-12 Texts");
    expect(merge(saved, "").workflows.pullTranslations.commitMessage).toBeUndefined();
  });

  it("requires a trigger when any workflow is enabled", () => {
    expect(
      validateGithubRepositoryAutomationSettings({
        workflows: {
          pushSource: { enabled: true },
          pullTranslations: { enabled: false },
          validation: { enabled: false, blockOnFailure: true },
        },
        trigger: null,
        statusCheck: { enabled: false, mode: "blocking" },
      }),
    ).toBe("automation_trigger_required");
  });

  it("requires branch patterns for push triggers", () => {
    expect(
      validateGithubRepositoryAutomationSettings({
        workflows: {
          pushSource: { enabled: true },
          pullTranslations: { enabled: false },
          validation: { enabled: false, blockOnFailure: true },
        },
        trigger: { mode: "push", branches: [] },
        statusCheck: { enabled: false, mode: "blocking" },
      }),
    ).toBe("push_trigger_requires_branches");
  });

  it("matches branch glob patterns without crossing path separators", () => {
    expect(branchMatchesAutomationPatterns("main", ["main"])).toBe(true);
    expect(branchMatchesAutomationPatterns("release/1.2", ["release/*"])).toBe(true);
    expect(branchMatchesAutomationPatterns("release/1.2/beta", ["release/*"])).toBe(false);
    expect(branchMatchesAutomationPatterns("release/1.2/beta", ["release/**"])).toBe(true);
    expect(branchMatchesAutomationPatterns("feature/foo", ["release/*"])).toBe(false);
  });

  it("builds idempotent dispatch payloads for push triggers", () => {
    const settings = mergeGithubRepositoryAutomationSettings(
      DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      {
        workflows: {
          pushSource: { enabled: true },
          pullTranslations: { enabled: true },
          validation: { enabled: false },
        },
        trigger: { mode: "push", branches: ["main", "release/*"] },
      },
    );

    expect(shouldRunAutomationForPushBranch(settings, "release/2.0")).toBe(true);
    expect(
      buildGithubRepoAutomationDispatchPayload({
        configVersion: 3,
        githubInstallationRepositoryId: "repo-row-id",
        organizationId: "org-id",
        githubRepositoryId: "101",
        githubInstallationId: "987654",
        settings,
        pushBranch: "release/2.0",
      }),
    ).toEqual({
      configVersion: 3,
      githubInstallationRepositoryId: "repo-row-id",
      organizationId: "org-id",
      githubRepositoryId: "101",
      githubInstallationId: "987654",
      triggerMode: "push",
      workflows: {
        pushSource: true,
        pullTranslations: true,
        validation: false,
        validationBlockOnFailure: true,
        statusCheck: { enabled: false, mode: "blocking" },
      },
      pushBranch: "release/2.0",
    });
  });

  it("includes validation and status check behavior when enabled", () => {
    const settings = mergeGithubRepositoryAutomationSettings(
      DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      {
        workflows: {
          validation: { enabled: true, blockOnFailure: false },
        },
        statusCheck: { enabled: true, mode: "advisory" },
        trigger: { mode: "push", branches: ["main"] },
      },
    );

    const payload = buildGithubRepoAutomationDispatchPayload({
      configVersion: 1,
      githubInstallationRepositoryId: "repo-row-id",
      organizationId: "org-id",
      githubRepositoryId: "101",
      githubInstallationId: "987654",
      settings,
      pushBranch: "main",
    });

    expect(payload?.workflows.validationBlockOnFailure).toBe(false);
    expect(payload?.workflows.statusCheck).toEqual({ enabled: true, mode: "advisory" });
  });

  it("computes the next scheduled run in the future", () => {
    const from = new Date("2026-05-30T10:15:00.000Z");
    const next = computeNextScheduledRunAt(
      {
        mode: "scheduled",
        cadence: "daily",
        hourUtc: 12,
        timezone: "UTC",
      },
      from,
    );

    expect(next.toISOString()).toBe("2026-05-30T12:00:00.000Z");
    expect(
      resolveNextRunAtForSettings(
        mergeGithubRepositoryAutomationSettings(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS, {
          workflows: { validation: { enabled: true } },
          trigger: {
            mode: "scheduled",
            cadence: "hourly",
            hourUtc: 0,
            timezone: "UTC",
          },
        }),
        from,
      )?.toISOString(),
    ).toBe("2026-05-30T11:00:00.000Z");
  });

  it("schedules daily runs at the selected hour in the timezone", () => {
    const from = new Date("2026-05-30T14:00:00.000Z");
    const next = computeNextScheduledRunAt(
      {
        mode: "scheduled",
        cadence: "daily",
        hourUtc: 9,
        timezone: "America/New_York",
      },
      from,
    );

    expect(next.toISOString()).toBe("2026-05-31T13:00:00.000Z");
  });

  it("schedules daily UTC runs at hourUtc", () => {
    const from = new Date("2026-05-30T14:00:00.000Z");
    const next = computeNextScheduledRunAt(
      {
        mode: "scheduled",
        cadence: "daily",
        hourUtc: 9,
        timezone: "UTC",
      },
      from,
    );

    expect(next.toISOString()).toBe("2026-05-31T09:00:00.000Z");
  });

  it("schedules the first valid local hour when DST skips the selected time", () => {
    const from = new Date("2026-03-08T06:30:00.000Z");
    const next = computeNextScheduledRunAt(
      {
        mode: "scheduled",
        cadence: "daily",
        hourUtc: 2,
        timezone: "America/New_York",
      },
      from,
    );

    expect(next.toISOString()).toBe("2026-03-08T07:00:00.000Z");
  });

  it("runs once when the clock goes back and the selected hour comes twice", () => {
    const schedule = {
      mode: "scheduled",
      cadence: "daily",
      hourUtc: 1,
      timezone: "America/New_York",
    } as const;
    const first = computeNextScheduledRunAt(schedule, new Date("2026-11-01T04:30:00.000Z"));
    const second = computeNextScheduledRunAt(schedule, first);

    expect(first.toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(second.toISOString()).toBe("2026-11-02T06:00:00.000Z");
  });

  it("schedules weekly runs at the local weekday and hour", () => {
    const from = new Date("2026-01-05T02:00:00.000Z");
    const next = computeNextScheduledRunAt(
      {
        mode: "scheduled",
        cadence: "weekly",
        hourUtc: 1,
        timezone: "America/New_York",
        dayOfWeek: 1,
      },
      from,
    );

    expect(next.getTime()).toBeGreaterThan(from.getTime());
    expect(next.toISOString()).toBe("2026-01-05T06:00:00.000Z");
  });
});
