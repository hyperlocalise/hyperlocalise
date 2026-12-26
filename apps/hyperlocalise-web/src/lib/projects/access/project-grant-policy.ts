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
import { hasCapability, type OrganizationCapability } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";

/**
 * A project access grant shares one project with a team or a person, with a role and the
 * languages it covers. A grant only narrows: what someone may do through it is what their
 * workspace role allows AND what the grant role allows, in the grant's languages only.
 *
 * Keep in step with apps/go-svc/project-access.go.
 */
export const PROJECT_GRANT_ROLES = ["viewer", "translator", "reviewer", "manager"] as const;

export type ProjectGrantRole = (typeof PROJECT_GRANT_ROLES)[number];

export type ProjectGrantAction = "read" | "edit" | "approve" | "manage";

const GRANT_ROLE_ACTIONS: Record<ProjectGrantRole, ReadonlySet<ProjectGrantAction>> = {
  viewer: new Set(["read"]),
  translator: new Set(["read", "edit"]),
  reviewer: new Set(["read", "edit", "approve"]),
  manager: new Set(["read", "edit", "approve", "manage"]),
};

/** The workspace capability each action also needs: the role ceiling. */
const ACTION_CAPABILITY: Record<ProjectGrantAction, OrganizationCapability> = {
  read: "projects:read",
  edit: "jobs:write",
  approve: "reviews:approve",
  manage: "projects:write",
};

export function isProjectGrantRole(value: unknown): value is ProjectGrantRole {
  return typeof value === "string" && (PROJECT_GRANT_ROLES as readonly string[]).includes(value);
}

/** Whether a grant role, under this workspace role, allows the action at all. */
export function grantAllows(
  workspaceRole: OrganizationMembershipRole,
  grantRole: ProjectGrantRole,
  action: ProjectGrantAction,
): boolean {
  return (
    GRANT_ROLE_ACTIONS[grantRole].has(action) &&
    hasCapability(workspaceRole, ACTION_CAPABILITY[action])
  );
}

export type ProjectGrantEntry = {
  role: ProjectGrantRole;
  /** Empty means every language of the project. */
  locales: readonly string[];
};

/**
 * What a person may do on a project they reach only through grants. Several grants (their own
 * and their teams') add up. `null` locales means every language.
 */
export type ProjectGrantScope = {
  actions: Record<ProjectGrantAction, { allLocales: boolean; locales: ReadonlySet<string> }>;
};

export function buildProjectGrantScope(
  workspaceRole: OrganizationMembershipRole,
  grants: readonly ProjectGrantEntry[],
): ProjectGrantScope {
  const actions = {} as ProjectGrantScope["actions"];
  for (const action of ["read", "edit", "approve", "manage"] as const) {
    let allLocales = false;
    const locales = new Set<string>();
    for (const grant of grants) {
      if (!grantAllows(workspaceRole, grant.role, action)) {
        continue;
      }
      if (grant.locales.length === 0) {
        allLocales = true;
      } else {
        for (const locale of grant.locales) {
          locales.add(locale);
        }
      }
    }
    actions[action] = { allLocales, locales };
  }
  return { actions };
}

/** Whether the scope allows the action for one language. */
export function grantScopeAllowsLocale(
  scope: ProjectGrantScope,
  action: ProjectGrantAction,
  locale: string,
): boolean {
  const entry = scope.actions[action];
  return entry.allLocales || entry.locales.has(locale);
}

/**
 * Whether the scope allows the action for every one of these languages. An action that names
 * no language (an empty list) needs the action on every language of the project.
 */
export function grantScopeAllowsLocales(
  scope: ProjectGrantScope,
  action: ProjectGrantAction,
  locales: readonly string[],
): boolean {
  const entry = scope.actions[action];
  if (entry.allLocales) {
    return true;
  }
  if (locales.length === 0) {
    return false;
  }
  return locales.every((locale) => entry.locales.has(locale));
}

/** Whether the scope allows the action for at least one language. */
export function grantScopeAllowsAny(scope: ProjectGrantScope, action: ProjectGrantAction) {
  const entry = scope.actions[action];
  return entry.allLocales || entry.locales.size > 0;
}

/**
 * An owning team limited to some languages still changes the project as a whole (source
 * files, settings, jobs) when the workspace role allows it. The limit is on which languages
 * they read, translate and approve.
 */
export function keepOwningTeamManagement(
  workspaceRole: OrganizationMembershipRole,
  scope: ProjectGrantScope,
): ProjectGrantScope {
  if (!hasCapability(workspaceRole, ACTION_CAPABILITY.manage)) {
    return scope;
  }
  return {
    actions: { ...scope.actions, manage: { allLocales: true, locales: new Set<string>() } },
  };
}
