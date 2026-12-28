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
  countAutomations,
  filterAutomations,
  resolveAutomationProjectLabel,
  type AutomationFilters,
} from "./tracked-automation";
import { trackedAutomations } from "./tracked-automations.fixture";

describe("filterAutomations", () => {
  const projectNames = new Map([["project-1", "Marketing Site"]]);
  const filter = (filters: Partial<AutomationFilters>, names?: typeof projectNames) =>
    filterAutomations(
      trackedAutomations,
      { status: "all", type: "all", query: "", ...filters },
      names,
    ).map(({ id }) => id);

  it("counts and filters by status, type, project and name", () => {
    expect(countAutomations(trackedAutomations)).toEqual({
      all: 4,
      active: 2,
      paused: 1,
      draft: 1,
    });
    expect(filter({ status: "draft" })).toEqual(["release-check"]);
    expect(filter({ type: "agent" })).toEqual(["validate", "weekly-sync", "checklist"]);
    expect(filter({ query: "  RELEASE " })).toEqual(["release-check", "checklist"]);
    expect(filter({ projectId: "project-1" })).toEqual(["validate", "checklist"]);
    expect(filter({ projectId: null })).toEqual(["release-check"]);
  });

  it("matches the search against project names too", () => {
    expect(filter({ query: "marketing" }, projectNames)).toEqual(["validate", "checklist"]);
    expect(filter({ query: "marketing" })).toEqual([]);
  });
});

describe("resolveAutomationProjectLabel", () => {
  const projectNames = new Map([["project-1", "Marketing Site"]]);

  it("names the project when it is known", () => {
    expect(resolveAutomationProjectLabel({ projectId: "project-1" }, projectNames)).toEqual({
      kind: "project",
      name: "Marketing Site",
    });
  });

  it("reads an automation without a project as the workspace's, even while names load", () => {
    expect(resolveAutomationProjectLabel({ projectId: null }, projectNames)).toEqual({
      kind: "workspace",
    });
    expect(resolveAutomationProjectLabel({ projectId: null }, undefined)).toEqual({
      kind: "workspace",
    });
  });

  it("waits for names, then marks a project it cannot find as unknown", () => {
    expect(resolveAutomationProjectLabel({ projectId: "project-1" }, undefined)).toEqual({
      kind: "loading",
    });
    expect(resolveAutomationProjectLabel({ projectId: "deleted" }, projectNames)).toEqual({
      kind: "unknown",
    });
  });
});
