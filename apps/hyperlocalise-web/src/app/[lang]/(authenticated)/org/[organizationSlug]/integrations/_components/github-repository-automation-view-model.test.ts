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
  addBranchPattern,
  createAutomationFormStateFromSettings,
  formatAutomationNextRunAt,
  formStateToAutomationSettings,
  mapAutomationApiErrorToFieldErrors,
  validateAutomationFormState,
} from "./github-repository-automation-view-model";
import { DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS } from "@/lib/agents/github/github-repository-automation-settings";
import { getIntlShape } from "@/lib/app-i18n/intl";
import type { IntlShape } from "react-intl";

const intl = getIntlShape("en") as IntlShape;

describe("github-repository-automation-view-model", () => {
  it("maps stored settings into form state", () => {
    const form = createAutomationFormStateFromSettings({
      ...DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      workflows: {
        pushSource: { enabled: true, projectId: "project-1" },
        pullTranslations: { enabled: false },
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
      triggerMode: "push",
      pushBranches: ["main"],
      statusCheckEnabled: true,
      statusCheckMode: "blocking",
    });

    expect(settings).toMatchObject({
      workflows: {
        pullTranslations: { enabled: true, projectId: "project-2" },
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

  it("formats the next scheduled run with its UTC zone", () => {
    const formatted = formatAutomationNextRunAt("2026-10-30T09:05:00.000Z", intl);

    expect(formatted).toContain("2026");
    expect(formatted).toContain("UTC");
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
