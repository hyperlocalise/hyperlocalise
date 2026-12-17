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
import { and, eq, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";

import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { membersSettingsViewModelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-settings-view-model.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { organizationPath } from "../constants";
import { openDialog, openPage, waitForSettledPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiPattern, uiText } from "./ui-text";

const GO_SVC_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
const MENU_OPEN_ATTEMPTS = 3;
const MENU_OPEN_TIMEOUT_MS = 5_000;

const ROLE_LABELS = {
  admin: membersSettingsViewModelMessages.roleAdmin,
  localization_manager: membersSettingsViewModelMessages.roleLocalizationManager,
  developer: membersSettingsViewModelMessages.roleDeveloper,
  reviewer: membersSettingsViewModelMessages.roleReviewer,
  translator: membersSettingsViewModelMessages.roleTranslator,
  member: membersSettingsViewModelMessages.roleMember,
} satisfies Record<OrganizationMembershipRole, unknown>;

/**
 * Opens the Members page and returns the `Authorization` header it sent to go-svc, so a test can
 * send the requests the page does not offer, as this person.
 */
export async function openMembersPage(page: Page, identity: EmulatorIdentity) {
  const membersPath = `/v1/orgs/${identity.organizationSlug}/members`;
  const [request] = await Promise.all([
    page.waitForRequest(
      (candidate) =>
        candidate.method() === "GET" && new URL(candidate.url()).pathname === membersPath,
      { timeout: 60_000 },
    ),
    openPage(
      page,
      organizationPath(identity.organizationSlug, "/settings/members"),
      "page-members",
    ),
  ]);
  const { authorization } = await request.allHeaders();
  if (!authorization) {
    throw new Error("The Members page sent no Authorization header to go-svc");
  }
  return authorization;
}

/** Calls a go-svc members route of this workspace and returns the status and JSON answer. */
export async function membersRequest(
  authorization: string,
  organizationSlug: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  suffix = "",
  body?: unknown,
) {
  const headers: Record<string, string> = { Authorization: authorization };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(
    new URL(`/v1/orgs/${organizationSlug}/members${suffix}`, GO_SVC_URL),
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
  );
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
  };
}

/** The row of the Members page that shows this email address. */
export function memberRow(page: Page, email: string) {
  return page.getByRole("row").filter({ hasText: email });
}

/** A role in a role picker. Its name starts with the role and goes on with what it may do. */
export function roleOption(page: Page, role: OrganizationMembershipRole) {
  return page.getByRole("option", {
    name: new RegExp(`^${escapeRegExp(uiText(ROLE_LABELS[role]))}`),
  });
}

/** Opens a select and picks an option. */
async function chooseOption(trigger: Locator, option: Locator) {
  await trigger.click();
  await option.click();
  await option.waitFor({ state: "hidden" });
}

/** Sends an invitation from the Members page, which must be open. */
export async function inviteMember(
  page: Page,
  input: { email: string; role: OrganizationMembershipRole; teamName?: string },
) {
  const dialog = await openInviteDialog(page);
  await dialog.getByRole("textbox").fill(input.email);
  await chooseOption(dialog.getByRole("combobox").first(), roleOption(page, input.role));
  if (input.teamName) {
    await chooseOption(
      dialog.getByRole("combobox").nth(1),
      page.getByRole("option", { name: input.teamName, exact: true }),
    );
  }
  await dialog
    .getByRole("button", { name: uiText(membersPageContentMessages.sendInvitation) })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await memberRow(page, input.email).waitFor({ state: "visible", timeout: 30_000 });
}

/** Opens the invite dialog on the Members page. */
export async function openInviteDialog(page: Page) {
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) }).first(),
    uiText(membersPageContentMessages.inviteDialogTitle),
  );
}

/**
 * Opens the actions menu of a member's row. The trigger renders before the page hydrates, and a
 * click that lands before then does nothing.
 */
export async function openMemberMenu(page: Page, email: string) {
  await waitForSettledPage(page);
  const trigger = memberRow(page, email).getByRole("button", {
    name: uiPattern(membersPageContentMessages.actionsForMember),
  });
  const menu = page.getByRole("menu");
  for (let attempt = 0; attempt < MENU_OPEN_ATTEMPTS; attempt += 1) {
    await trigger.click();
    try {
      await menu.waitFor({ state: "visible", timeout: MENU_OPEN_TIMEOUT_MS });
      return menu;
    } catch {
      // Retry below.
    }
  }
  await menu.waitFor({ state: "visible", timeout: MENU_OPEN_TIMEOUT_MS });
  return menu;
}

/** Changes a member's role from the Members page, which must be open. */
export async function changeMemberRole(
  page: Page,
  email: string,
  role: OrganizationMembershipRole,
) {
  const menu = await openMemberMenu(page, email);
  await menu.getByRole("menuitem", { name: uiText(membersPageContentMessages.changeRole) }).click();
  const dialog = page.getByRole("dialog", {
    name: uiText(membersPageContentMessages.changeRoleTitle),
  });
  await dialog.waitFor({ state: "visible" });
  await chooseOption(dialog.getByRole("combobox"), roleOption(page, role));
  await dialog.getByRole("button", { name: uiText(membersPageContentMessages.updateRole) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
}

/** Removes a member from the workspace on the Members page, which must be open. */
export async function removeMember(page: Page, email: string) {
  const menu = await openMemberMenu(page, email);
  await menu
    .getByRole("menuitem", { name: uiText(membersPageContentMessages.removeMemberMenu) })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(membersPageContentMessages.removeMember),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog
    .getByRole("button", { name: uiText(membersPageContentMessages.removeMember), exact: true })
    .click();
  // The dialog hides the page behind it from role lookups until it closes.
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await memberRow(page, email).waitFor({ state: "hidden", timeout: 30_000 });
}

/** Revokes a pending invitation from the Members page, which must be open. */
export async function revokeInvitation(page: Page, email: string) {
  const menu = await openMemberMenu(page, email);
  await menu
    .getByRole("menuitem", { name: uiText(membersPageContentMessages.revokeInvitationMenu) })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(membersPageContentMessages.revokeInvitation),
  });
  await dialog.waitFor({ state: "visible" });
  await dialog
    .getByRole("button", { name: uiText(membersPageContentMessages.revokeInvitation), exact: true })
    .click();
  // The dialog hides the page behind it from role lookups until it closes.
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
  await memberRow(page, email).waitFor({ state: "hidden", timeout: 30_000 });
}

/**
 * The membership of the person with this email in a workspace: their role, whether they have
 * accepted, and their user row. `undefined` when there is none.
 */
export async function readMembership(organizationSlug: string, email: string) {
  const [membership] = await db
    .select({
      role: schema.organizationMemberships.role,
      workosMembershipId: schema.organizationMemberships.workosMembershipId,
      userId: schema.users.id,
      workosUserId: schema.users.workosUserId,
    })
    .from(schema.organizationMemberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.organizationMemberships.userId))
    .innerJoin(
      schema.organizations,
      eq(schema.organizations.id, schema.organizationMemberships.organizationId),
    )
    .where(
      and(
        eq(schema.organizations.slug, organizationSlug),
        sql`lower(${schema.users.email}) = ${email.toLowerCase()}`,
      ),
    )
    .limit(1);
  if (!membership) {
    return undefined;
  }
  return {
    role: membership.role,
    accepted: Boolean(membership.workosMembershipId),
    userId: membership.userId,
    workosUserId: membership.workosUserId,
  };
}

/** The names of the teams a person is in. */
export async function readTeamNames(userId: string) {
  const rows = await db
    .select({ name: schema.teams.name })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.teamMemberships.teamId))
    .where(eq(schema.teamMemberships.userId, userId));
  return rows.map(({ name }) => name).sort();
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
