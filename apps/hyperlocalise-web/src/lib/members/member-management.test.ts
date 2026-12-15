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
  assignableRolesForActor,
  canActorAssignRole,
  canActorManageTarget,
  formatMemberDisplayName,
  getMembershipStatusLabel,
  getRoleBadgeClassName,
  getRoleBadgeVariant,
  getRoleLabel,
  memberRowCapabilities,
} from "./member-management";

describe("member-management", () => {
  it("formats a member display name from profile fields or email", () => {
    expect(
      formatMemberDisplayName({
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
      }),
    ).toBe("Ada Lovelace");
    expect(
      formatMemberDisplayName({
        firstName: null,
        lastName: null,
        email: "ada@example.com",
      }),
    ).toBe("ada@example.com");
  });

  it("labels membership status for the members UI", () => {
    expect(getMembershipStatusLabel("invited")).toBe("Pending");
    expect(getMembershipStatusLabel("active")).toBe("Active");
  });

  it("exposes localization role labels from WorkOS definitions", () => {
    expect(getRoleLabel("localization_manager")).toBe("Localization manager");
    expect(getRoleLabel("translator")).toBe("Translator");
  });

  it("maps roles to member table badge variants", () => {
    expect(getRoleBadgeVariant("admin")).toBe("outline");
    expect(getRoleBadgeVariant("member")).toBe("outline");
    expect(getRoleBadgeClassName("admin")).toContain("bg-success-muted");
    expect(getRoleBadgeClassName("localization_manager")).toContain("bg-muted");
    expect(getRoleBadgeClassName("reviewer")).toContain("bg-transparent");
  });

  it("lets admins assign every role including admin", () => {
    expect(assignableRolesForActor("admin")).toContain("admin");
    expect(canActorAssignRole("admin", "translator")).toBe(true);
    expect(canActorManageTarget("admin", "localization_manager", "reviewer")).toBe(true);
  });

  it("lets localization managers assign non-admin roles only", () => {
    expect(assignableRolesForActor("localization_manager")).not.toContain("admin");
    expect(canActorAssignRole("localization_manager", "reviewer")).toBe(true);
    expect(canActorAssignRole("localization_manager", "admin")).toBe(false);
    expect(canActorManageTarget("localization_manager", "admin")).toBe(false);
    expect(canActorManageTarget("localization_manager", "reviewer", "translator")).toBe(true);
  });

  it("denies member management affordances for read-only members", () => {
    expect(assignableRolesForActor("member")).toEqual([]);
    expect(
      memberRowCapabilities({
        actorRole: "member",
        targetRole: "translator",
        isCurrentUser: false,
      }),
    ).toEqual({ canUpdateRole: false, canRemove: false });
  });

  it("hides self-management actions for the signed-in user", () => {
    expect(
      memberRowCapabilities({
        actorRole: "admin",
        targetRole: "admin",
        isCurrentUser: true,
      }),
    ).toEqual({ canUpdateRole: false, canRemove: false });
  });
});
