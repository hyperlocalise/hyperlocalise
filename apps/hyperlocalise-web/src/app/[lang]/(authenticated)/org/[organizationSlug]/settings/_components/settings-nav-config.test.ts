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
  buildSettingsItemHref,
  filterVisibleSettingsNavGroups,
  resolveActiveSettingsNavItem,
  settingsNavGroups,
} from "./settings-nav-config";

describe("settings nav config", () => {
  it("groups all destinations in sidebar order", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, [
      "projects:read",
      "billing:read",
      "activity_logs:read",
      "integrations:read",
      "experiments:read",
      "api_keys:read",
    ]);

    expect(visible.map(({ id, items }) => [id, items.map((item) => item.id)])).toEqual([
      ["personal", ["account", "preferences"]],
      [
        "workspace",
        [
          "general",
          "members",
          "project-templates",
          "job-templates",
          "custom-fields",
          "billing",
          "activity-logs",
        ],
      ],
      ["integrations-features", ["integrations", "ai-engine", "domains", "hyperlab"]],
      ["developer", ["api-keys", "webhooks"]],
    ]);
  });

  it("shows open items without extra capabilities", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, []);

    expect(visible.map((group) => group.id)).toEqual([
      "personal",
      "workspace",
      "integrations-features",
      "developer",
    ]);
    expect(visible.flatMap((group) => group.items.map((item) => item.id))).toEqual([
      "account",
      "preferences",
      "general",
      "members",
      "ai-engine",
      "domains",
      "api-keys",
    ]);
  });

  it("keeps gated items behind their read capabilities", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, [
      "api_keys:read",
      "billing:read",
      "activity_logs:read",
      "integrations:read",
      "experiments:read",
    ]);

    expect(visible.flatMap((group) => group.items.map((item) => item.id))).toEqual([
      "account",
      "preferences",
      "general",
      "members",
      "billing",
      "activity-logs",
      "integrations",
      "ai-engine",
      "domains",
      "hyperlab",
      "api-keys",
      "webhooks",
    ]);
  });

  it("shows notification emails to those who may change the workspace", () => {
    const ids = (capabilities: Parameters<typeof filterVisibleSettingsNavGroups>[1]) =>
      filterVisibleSettingsNavGroups(settingsNavGroups, capabilities).flatMap((group) =>
        group.items.map((item) => item.id),
      );

    expect(ids(["workspace:update"])).toContain("notification-emails");
    expect(ids(["projects:read"])).not.toContain("notification-emails");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/notification-emails", "acme")).toBe(
      "notification-emails",
    );
  });

  it("shows sign-in and user sync to admins only", () => {
    const ids = (capabilities: Parameters<typeof filterVisibleSettingsNavGroups>[1]) =>
      filterVisibleSettingsNavGroups(settingsNavGroups, capabilities).flatMap((group) =>
        group.items.map((item) => item.id),
      );

    expect(ids(["workspace:manage"])).toContain("sign-in");
    expect(ids(["projects:read"])).not.toContain("sign-in");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/sign-in", "acme")).toBe("sign-in");
  });

  it("shows Integrations to reviewers, who connect their own Linear account there", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, ["reviews:approve"]);

    expect(visible.flatMap((group) => group.items.map((item) => item.id))).toContain(
      "integrations",
    );
  });

  it("shows project templates to every workspace member", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, ["projects:read"]);

    expect(visible.flatMap((group) => group.items.map((item) => item.id))).toContain(
      "project-templates",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/project-templates", "acme")).toBe(
      "project-templates",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/integrations/storage", "acme")).toBe(
      "integrations",
    );
  });

  it("shows job templates to every workspace member", () => {
    const visible = filterVisibleSettingsNavGroups(settingsNavGroups, ["projects:read"]);

    expect(visible.flatMap((group) => group.items.map((item) => item.id))).toContain(
      "job-templates",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/custom-fields", "acme")).toBe(
      "custom-fields",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/job-templates", "acme")).toBe(
      "job-templates",
    );
  });

  it("builds settings destinations under the settings layout", () => {
    expect(buildSettingsItemHref("acme", "members")).toBe("/org/acme/settings/members");
    expect(buildSettingsItemHref("acme", "integrations")).toBe("/org/acme/settings/integrations");
    expect(buildSettingsItemHref("acme", "ai-engine")).toBe("/org/acme/settings/ai-engine");
    expect(buildSettingsItemHref("acme", "domains")).toBe("/org/acme/settings/domains");
    expect(buildSettingsItemHref("acme", "hyperlab")).toBe("/org/acme/settings/hyperlab");
    expect(buildSettingsItemHref("acme", "")).toBe("/org/acme/settings");
  });

  it("resolves the active settings nav item from the pathname", () => {
    expect(resolveActiveSettingsNavItem("/org/acme/settings", "acme")).toBe("general");
    expect(resolveActiveSettingsNavItem("/en/org/acme/settings/billing", "acme")).toBe("billing");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/activity-logs", "acme")).toBe(
      "activity-logs",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/members", "acme")).toBe("members");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/members/permissions", "acme")).toBe(
      "members",
    );
    expect(resolveActiveSettingsNavItem("/en/org/acme/settings/teams/team_1", "acme")).toBe(
      "members",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/integrations", "acme")).toBe(
      "integrations",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/integrations", "acme")).toBe("integrations");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/ai-engine", "acme")).toBe("ai-engine");
    expect(resolveActiveSettingsNavItem("/org/acme/ai-engine", "acme")).toBe("ai-engine");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/domains", "acme")).toBe("domains");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/linked-domains", "acme")).toBe(
      "domains",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/domains", "acme")).toBe("domains");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/hyperlab", "acme")).toBe("hyperlab");
    expect(resolveActiveSettingsNavItem("/org/acme/hyperlab", "acme")).toBe("hyperlab");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/account", "acme")).toBe("account");
    expect(resolveActiveSettingsNavItem("/org/acme/settings/preferences", "acme")).toBe(
      "preferences",
    );
    expect(resolveActiveSettingsNavItem("/org/acme/settings/api-keys", "acme")).toBe("api-keys");
  });
});
