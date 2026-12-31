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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS } from "@/lib/agents/github/github-repository-automation-settings";

import {
  addBranchPattern,
  createAutomationFormStateFromSettings,
  formatAutomationNextRunAt,
  formStateToAutomationSettings,
  mapAutomationApiErrorToFieldErrors,
  validateAutomationFormState,
} from "./github-repository-automation-view-model";

const intl = createIntl({ locale: "en", messages: {} });

describe("github-repository-automation-view-model", () => {
  it("maps stored settings into form state", () => {
    const form = createAutomationFormStateFromSettings({
      ...DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      workflows: {
        pushSource: { enabled: true, projectId: "project-1" },
        pullTranslations: { enabled: false, commitMessage: "WEB-12 Texts" },
        validation: { enabled: true, blockOnFailure: false },
      },
      trigger: {
        mode: "push",
        branches: ["main", "release/*"],
      },
      statusCheck: { enabled: true, mode: "advisory" },
    });

    expect(form).toMatchObject({
      pushSourceEnabled: true,
      pushSourceProjectId: "project-1",
      pullTranslationsCommitMessage: "WEB-12 Texts",
      validationEnabled: true,
      triggerMode: "push",
      pushBranches: ["main", "release/*"],
      statusCheckEnabled: true,
      statusCheckMode: "advisory",
    });
  });

  it("requires a trigger when workflows are enabled", () => {
    const errors = validateAutomationFormState(intl, {
      ...createAutomationFormStateFromSettings(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS),
      pushSourceEnabled: true,
      pushSourceProjectId: "project-1",
      triggerMode: "none",
    });

    expect(errors.trigger).toBeTruthy();
  });

  it("serializes push trigger settings for save", () => {
    const settings = formStateToAutomationSettings({
      ...createAutomationFormStateFromSettings(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS),
      pullTranslationsEnabled: true,
      pullTranslationsProjectId: "project-2",
      pullTranslationsCommitMessage: " WEB-12 Texts ",
      triggerMode: "push",
      pushBranches: ["main"],
      statusCheckEnabled: true,
      statusCheckMode: "blocking",
    });

    expect(settings).toMatchObject({
      workflows: {
        pullTranslations: {
          enabled: true,
          projectId: "project-2",
          commitMessage: "WEB-12 Texts",
        },
      },
      trigger: {
        mode: "push",
        branches: ["main"],
      },
      statusCheck: { enabled: true, mode: "blocking" },
    });
  });

  it("maps API validation codes to field errors", () => {
    expect(mapAutomationApiErrorToFieldErrors(intl, "push_trigger_requires_branches")).toEqual({
      pushBranches: expect.stringContaining("branch pattern"),
    });
  });

  it("deduplicates branch patterns and enforces limits", () => {
    const first = addBranchPattern(intl, [], "main");
    const duplicate = addBranchPattern(intl, first.branches, "main");

    expect(first.branches).toEqual(["main"]);
    expect(duplicate.error).toMatch(/already listed/i);
  });

  it("formats the next scheduled run in the person's time zone", () => {
    const tokyo = createIntl({ locale: "en", messages: {}, timeZone: "Asia/Tokyo" });
    expect(formatAutomationNextRunAt("2030-10-30T09:05:00.000Z", tokyo)?.replace(/\s/g, " ")).toBe(
      "Oct 30, 2030, 6:05 PM",
    );
  });

  it("leaves out a missing or unreadable next run", () => {
    expect(formatAutomationNextRunAt(null, intl)).toBeNull();
    expect(formatAutomationNextRunAt("not a date", intl)).toBeNull();
  });

  it("rejects invalid weekly day-of-week values", () => {
    const errors = validateAutomationFormState(intl, {
      ...createAutomationFormStateFromSettings(DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS),
      pushSourceEnabled: true,
      pushSourceProjectId: "project-1",
      triggerMode: "scheduled",
      scheduledCadence: "weekly",
      scheduledDayOfWeek: 7,
    });

    expect(errors.scheduledDayOfWeek).toBeTruthy();
  });
});
