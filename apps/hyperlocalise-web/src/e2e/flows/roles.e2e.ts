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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";
import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  loginWithRole,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { localIds } from "../helpers/library-fixture";
import { type GoSvcMethod, openMembersPage, orgRequest, readMembership } from "../helpers/members";
import { uiText } from "../helpers/ui-text";

const ADMIN_ONLY_SETTINGS = ["/settings/billing", "/settings/webhooks", "/settings/activity-logs"];

const ROLES = [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
  "member",
] as const satisfies readonly OrganizationMembershipRole[];
type Role = (typeof ROLES)[number];

const MANAGERS: Role[] = ["admin", "localization_manager"];

/** The names of a workspace's teams, projects, glossaries and memories. */
async function readNamedRows(organizationId: string) {
  const [teams, projects, glossaries, memories] = await Promise.all([
    db
      .select({ name: schema.teams.name })
      .from(schema.teams)
      .where(eq(schema.teams.organizationId, organizationId)),
    db
      .select({ name: schema.projects.name })
      .from(schema.projects)
      .where(eq(schema.projects.organizationId, organizationId)),
    db
      .select({ name: schema.glossaries.name })
      .from(schema.glossaries)
      .where(eq(schema.glossaries.organizationId, organizationId)),
    db
      .select({ name: schema.memories.name })
      .from(schema.memories)
      .where(eq(schema.memories.organizationId, organizationId)),
  ]);
  return new Set([...teams, ...projects, ...glossaries, ...memories].map(({ name }) => name));
}

/** Whether the workspace has a team, project, glossary or memory with this name. */
async function hasNamedRow(organizationId: string, name: string) {
  return (await readNamedRows(organizationId)).has(name);
}

type RoleAction = {
  name: string;
  /** The roles go-svc lets do it. Every other role is refused with 403. */
  allowed: readonly Role[];
  method: GoSvcMethod;
  path: string;
  /** The body to send, named with `tag` so the row it makes can be found. */
  body?: (tag: string) => unknown;
  /** Whether the row the action makes exists, for an action that makes one. */
  made?: (organization: EmulatorIdentity, organizationId: string, tag: string) => Promise<boolean>;
};

/**
 * What each role may do, through the same go-svc routes the app calls. A write that is allowed
 * makes its row; a refused one makes nothing. Keep in step with internal/authz/authz.go.
 */
const ROLE_ACTIONS: readonly RoleAction[] = [
  {
    name: "list members",
    allowed: ROLES,
    method: "GET",
    path: "/members",
  },
  {
    name: "invite a member",
    allowed: MANAGERS,
    method: "POST",
    path: "/members",
    body: (tag) => ({ email: `e2e-${tag}@example.test`, role: "translator" }),
    made: async (organization, _organizationId, tag) =>
      (await readMembership(organization.organizationSlug, `e2e-${tag}@example.test`)) !==
      undefined,
  },
  {
    name: "create a team",
    allowed: MANAGERS,
    method: "POST",
    path: "/teams",
    body: (tag) => ({ name: `E2E team ${tag}` }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E team ${tag}`),
  },
  {
    name: "create a project",
    allowed: [...MANAGERS, "developer"],
    method: "POST",
    path: "/projects",
    body: (tag) => ({
      name: `E2E project ${tag}`,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E project ${tag}`),
  },
  {
    name: "create a workspace glossary",
    allowed: MANAGERS,
    method: "POST",
    path: "/glossaries",
    body: (tag) => ({ name: `E2E glossary ${tag}`, sourceLocale: "en-US" }),
    made: (_organization, organizationId, tag) =>
      hasNamedRow(organizationId, `E2E glossary ${tag}`),
  },
  {
    name: "create a translation memory",
    allowed: MANAGERS,
    method: "POST",
    path: "/translation-memories",
    body: (tag) => ({ name: `E2E memory ${tag}` }),
    made: (_organization, organizationId, tag) => hasNamedRow(organizationId, `E2E memory ${tag}`),
  },
  {
    name: "read the activity log",
    allowed: MANAGERS,
    method: "GET",
    path: "/activity-logs",
  },
];

describe("role-based access", () => {
  useE2eBrowser();

  // @journey people.role
  it("keeps a translator out of admin settings and hides admin actions", async () => {
    const page = getE2ePage();
    const identity = await loginWithRole(page, "translator");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    for (const suffix of ADMIN_ONLY_SETTINGS) {
      await page.goto(e2eUrl(orgPath(suffix)), { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForURL(
        (url) =>
          url.pathname === "/auth/access-denied" &&
          url.searchParams.get("reason") === "insufficient-permissions",
        { timeout: 30_000 },
      );
      await page.getByTestId("page-access-denied").waitFor({ state: "visible", timeout: 30_000 });
    }

    await openPage(page, orgPath("/settings/members"), "page-members");
    // The current user's row shows "Name · You" in one line, so match the row, not a "You" element.
    await page
      .getByRole("row")
      .filter({ hasText: identity.email })
      .filter({ hasText: `· ${uiText(membersPageContentMessages.youBadge)}` })
      .waitFor({ state: "visible" });
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
        .count(),
    ).toBe(0);

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await waitForSettledPage(page);
    expect(
      await page
        .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
        .count(),
    ).toBe(0);
  }, 180_000);

  // @journey people.role
  it("lets a localization manager open workspace settings", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginWithRole(page, "localization_manager");
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    await openPage(page, orgPath("/settings/members"), "page-members");
    await page
      .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/glossaries"), "page-glossaries");
    await page
      .getByRole("button", { name: uiText(glossariesPageViewMessages.createGlossary) })
      .first()
      .waitFor({
        state: "visible",
      });
  }, 180_000);

  // @journey people.role
  it("lets each role do only what it may, through the API and on the Members page", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const { organizationId } = await localIds(admin);

    const people = new Map<Role, EmulatorIdentity>([["admin", admin]]);
    for (const role of ROLES) {
      if (role === "admin") continue;
      const person = await provisionWorkspaceMember(admin, role);
      // In the team that holds new projects, so a refused project is the role's doing alone.
      const { userId } = await localIds(person);
      await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
      people.set(role, person);
    }

    const outcomes: string[] = [];
    const expected: string[] = [];
    for (const role of ROLES) {
      const person = people.get(role)!;
      await page.context().clearCookies();
      await loginAsIdentity(page, person);
      const authorization = await openMembersPage(page, person);

      // The Members page offers Invite to the roles that may invite, and to no one else.
      await waitForSettledPage(page);
      const invite = page.getByRole("button", {
        name: uiText(membersPageContentMessages.inviteMember),
      });
      expect((await invite.count()) > 0, `${role} sees Invite`).toBe(MANAGERS.includes(role));

      for (const action of ROLE_ACTIONS) {
        const tag = `${role}-${randomUUID().slice(0, 8)}`;
        const allowed = action.allowed.includes(role);
        const response = await orgRequest(
          authorization,
          admin.organizationSlug,
          action.method,
          action.path,
          action.body?.(tag),
        );
        const made = action.made ? await action.made(admin, organizationId, tag) : allowed;
        const succeeded = response.status >= 200 && response.status < 300;
        outcomes.push(
          `${role} ${action.name}: ${succeeded ? "allowed" : response.status} ${made ? "made" : "none"}`,
        );
        expected.push(`${role} ${action.name}: ${allowed ? "allowed made" : "403 none"}`);
      }
    }
    // One comparison of the whole table, so a failure lists every row that is wrong at once.
    expect(outcomes).toEqual(expected);
  }, 420_000);
});
