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
  accessAllowsIssueEdit,
  accessAllowsProjectManagement,
} from "@/api/routes/mcp/mcp-locale-access";
import {
  buildProjectGrantScope,
  keepOwningTeamManagement,
} from "@/lib/projects/access/project-grant-policy";
import type { ProjectAccessLevel } from "@/lib/projects/access/project-grant-scope";

const FULL: ProjectAccessLevel = { kind: "full" };

function frenchTeamAccess(role: "translator" | "localization_manager"): ProjectAccessLevel {
  return {
    kind: "grant",
    scope: keepOwningTeamManagement(
      role,
      buildProjectGrantScope(role, [{ role: "manager", locales: ["fr-FR"] }]),
    ),
  };
}

describe("accessAllowsProjectManagement", () => {
  it("allows full access and a manager whose team is limited to some languages", () => {
    expect(accessAllowsProjectManagement(FULL)).toBe(true);
    expect(accessAllowsProjectManagement(frenchTeamAccess("localization_manager"))).toBe(true);
  });

  it("refuses a translator whose team is limited to some languages", () => {
    expect(accessAllowsProjectManagement(frenchTeamAccess("translator"))).toBe(false);
  });
});

describe("accessAllowsIssueEdit", () => {
  it("holds a limited team to its languages", () => {
    const access = frenchTeamAccess("translator");
    expect(accessAllowsIssueEdit(access, "fr-FR")).toBe(true);
    expect(accessAllowsIssueEdit(access, " fr-FR ")).toBe(true);
    expect(accessAllowsIssueEdit(access, "es-ES")).toBe(false);
    expect(accessAllowsIssueEdit(FULL, "es-ES")).toBe(true);
  });

  it("lets anyone who can edit a language change an issue without one", () => {
    expect(accessAllowsIssueEdit(frenchTeamAccess("translator"), null)).toBe(true);
    const viewer: ProjectAccessLevel = {
      kind: "grant",
      scope: buildProjectGrantScope("translator", [{ role: "viewer", locales: [] }]),
    };
    expect(accessAllowsIssueEdit(viewer, null)).toBe(false);
  });
});
