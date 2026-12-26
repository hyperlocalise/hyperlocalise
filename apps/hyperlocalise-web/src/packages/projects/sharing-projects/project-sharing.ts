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
/** What someone a project is shared with may do in it. */
export type ProjectGrantRole = "viewer" | "translator" | "reviewer" | "manager";

/** A project shared with a team or a person. */
export type ProjectGrant = {
  id: string;
  principal:
    | { kind: "team"; teamId: string; teamName: string }
    | {
        kind: "user";
        workosUserId: string;
        email: string;
        firstName?: string | null;
        lastName?: string | null;
      };
  role: ProjectGrantRole;
  /** Empty means every language of the project. */
  locales: string[];
};

/** Who a project belongs to, and who it is shared with. */
export type ProjectSharing = {
  grants: ProjectGrant[];
  owningTeam: { id: string; name: string } | null;
  /** Languages the owning team works on. Empty means every language. */
  owningTeamLocales: string[];
  targetLocales: string[];
};

/** One way someone reaches a project. */
export type ProjectAccessPath = {
  kind: "workspace_role" | "owning_team" | "direct_grant" | "team_grant";
  teamId?: string;
  teamName?: string;
  /** The role of a share, for shares only. */
  role?: ProjectGrantRole;
  /** Empty means every language. */
  locales: string[];
};

/** Someone who can see a project, and why. */
export type ProjectAccessPerson = {
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  access: ProjectAccessPath[];
};

/** The teams and people of a workspace that a project can be shared with. */
export type ProjectShareChoices = {
  teams: readonly { id: string; name: string; isVendor: boolean }[];
  people: readonly { workosUserId: string; email: string }[];
  isLoading: boolean;
};

/** A new share, or what a share is changed to. */
export type ProjectShare = {
  principalKind: "team" | "user";
  principalId: string;
  role: ProjectGrantRole;
  locales: string[];
};

export function grantPrincipalName(grant: ProjectGrant): string {
  if (grant.principal.kind === "team") {
    return grant.principal.teamName;
  }
  const fullName = [grant.principal.firstName, grant.principal.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return fullName || grant.principal.email;
}
