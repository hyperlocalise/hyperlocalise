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
  buildProjectGrantScope,
  grantScopeAllowsAny,
  grantScopeAllowsLocale,
  grantScopeAllowsLocales,
  isProjectGrantRole,
  keepOwningTeamManagement,
} from "@/lib/projects/access/project-grant-policy";

describe("buildProjectGrantScope", () => {
  it("limits a translator grant to its languages", () => {
    const scope = buildProjectGrantScope("translator", [
      { role: "translator", locales: ["fr-FR"] },
    ]);
    expect(grantScopeAllowsLocale(scope, "edit", "fr-FR")).toBe(true);
    expect(grantScopeAllowsLocale(scope, "edit", "de-DE")).toBe(false);
    expect(grantScopeAllowsAny(scope, "approve")).toBe(false);
    expect(grantScopeAllowsAny(scope, "manage")).toBe(false);
  });

  it("never gives more than the workspace role", () => {
    const scope = buildProjectGrantScope("translator", [{ role: "manager", locales: [] }]);
    expect(grantScopeAllowsLocale(scope, "edit", "fr-FR")).toBe(true);
    expect(grantScopeAllowsAny(scope, "approve")).toBe(false);
    expect(grantScopeAllowsAny(scope, "manage")).toBe(false);

    const member = buildProjectGrantScope("member", [{ role: "reviewer", locales: [] }]);
    expect(grantScopeAllowsAny(member, "read")).toBe(true);
    expect(grantScopeAllowsAny(member, "edit")).toBe(false);
  });

  it("adds up several grants", () => {
    const scope = buildProjectGrantScope("reviewer", [
      { role: "translator", locales: ["fr-FR"] },
      { role: "reviewer", locales: ["de-DE"] },
    ]);
    expect(grantScopeAllowsLocales(scope, "edit", ["fr-FR", "de-DE"])).toBe(true);
    expect(grantScopeAllowsLocale(scope, "approve", "de-DE")).toBe(true);
    expect(grantScopeAllowsLocale(scope, "approve", "fr-FR")).toBe(false);
  });

  it("needs every language for an action that names none", () => {
    const some = buildProjectGrantScope("admin", [{ role: "manager", locales: ["fr-FR"] }]);
    expect(grantScopeAllowsLocales(some, "manage", [])).toBe(false);
    const all = buildProjectGrantScope("admin", [{ role: "manager", locales: [] }]);
    expect(grantScopeAllowsLocales(all, "manage", [])).toBe(true);
  });

  it("allows nothing without grants", () => {
    const scope = buildProjectGrantScope("admin", []);
    expect(grantScopeAllowsAny(scope, "read")).toBe(false);
  });
});

describe("isProjectGrantRole", () => {
  it("accepts only grant roles", () => {
    expect(isProjectGrantRole("reviewer")).toBe(true);
    expect(isProjectGrantRole("admin")).toBe(false);
    expect(isProjectGrantRole(undefined)).toBe(false);
  });
});

describe("keepOwningTeamManagement", () => {
  it("keeps project-wide management for an owning team limited to some languages", () => {
    const scope = keepOwningTeamManagement(
      "developer",
      buildProjectGrantScope("developer", [{ role: "manager", locales: ["fr-FR"] }]),
    );
    expect(grantScopeAllowsLocales(scope, "manage", [])).toBe(true);
    expect(grantScopeAllowsLocale(scope, "edit", "fr-FR")).toBe(true);
    expect(grantScopeAllowsLocale(scope, "edit", "de-DE")).toBe(false);
    expect(grantScopeAllowsLocale(scope, "read", "de-DE")).toBe(false);
  });

  it("gives nothing the workspace role does not allow", () => {
    const scope = keepOwningTeamManagement(
      "translator",
      buildProjectGrantScope("translator", [{ role: "manager", locales: ["fr-FR"] }]),
    );
    expect(grantScopeAllowsAny(scope, "manage")).toBe(false);
    expect(grantScopeAllowsAny(scope, "approve")).toBe(false);
    expect(grantScopeAllowsLocale(scope, "edit", "fr-FR")).toBe(true);
  });
});
