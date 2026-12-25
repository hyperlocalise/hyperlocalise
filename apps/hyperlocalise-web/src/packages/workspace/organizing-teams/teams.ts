"use client";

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
import type { IntlShape } from "@formatjs/intl";

import { resolveMessage } from "@/lib/app-i18n/resolve-message";

import { teamsSettingsViewModelMessages } from "./teams.messages";

export type TeamsSettingsIntl = Pick<IntlShape, "formatMessage">;

export type TeamRole = "manager" | "member";

type Team = {
  id: string;
  slug: string;
  name: string;
  /** An outside vendor's team, which sees only the work it is given. */
  isVendor: boolean;
  /** AI is off for every project the team owns. Never set for a vendor team, which owns none. */
  aiDisabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TeamSummaryRow = Team & { memberCount: number; currentUserRole: TeamRole | null };

export type TeamMemberRow = { workosUserId: string; email: string; role: TeamRole };

export type TeamDetail = Team & { organizationId: string; members: TeamMemberRow[] };

/** Someone in the workspace, who can join a team. */
export type OrganizationMemberDirectoryEntry = { workosUserId: string; email: string };

/** A project shared with a team beyond the ones it owns. */
export type TeamSharedProject = {
  grantId: string;
  projectId: string;
  projectName: string;
  locales: string[];
};

const teamRoleLabelMessages = {
  manager: teamsSettingsViewModelMessages.roleManager,
  member: teamsSettingsViewModelMessages.roleMember,
} as const;

const teamRoleDescriptionMessages = {
  manager: teamsSettingsViewModelMessages.roleManagerDescription,
  member: teamsSettingsViewModelMessages.roleMemberDescription,
} as const;

export function getTeamRoleLabel(role: TeamRole, intl?: TeamsSettingsIntl) {
  return resolveMessage(intl, teamRoleLabelMessages[role]);
}

const vendorTeamRoleDescriptionMessages = {
  manager: teamsSettingsViewModelMessages.vendorRoleManagerDescription,
  member: teamsSettingsViewModelMessages.vendorRoleMemberDescription,
} as const;

/** On a vendor team the role decides only who hands out the team's tasks. */
export function getTeamRoleDescription(
  role: TeamRole,
  intl?: TeamsSettingsIntl,
  isVendorTeam = false,
) {
  return resolveMessage(
    intl,
    (isVendorTeam ? vendorTeamRoleDescriptionMessages : teamRoleDescriptionMessages)[role],
  );
}

export function resolveTeamsListPageState(input: {
  teams: TeamSummaryRow[];
  canManageTeams: boolean;
}) {
  return {
    teams: input.teams,
    canCreateTeam: input.canManageTeams,
    canManageTeams: input.canManageTeams,
  };
}

export function resolveTeamDetailPageState(input: {
  team: TeamDetail | undefined;
  canManageTeams: boolean;
  currentUserWorkosId: string;
}) {
  const members = input.team?.members ?? [];
  const currentUserMembership = members.find(
    (member) => member.workosUserId === input.currentUserWorkosId,
  );
  const canManageMembers = input.canManageTeams || currentUserMembership?.role === "manager";

  return {
    team: input.team,
    members,
    canManageMembers,
    canManageTeams: input.canManageTeams,
    currentUserMembership,
  };
}

export function listAssignableMembers(input: {
  directory: OrganizationMemberDirectoryEntry[];
  members: TeamMemberRow[];
}) {
  const memberIds = new Set(input.members.map((member) => member.workosUserId));
  return input.directory.filter((entry) => !memberIds.has(entry.workosUserId));
}

export function canRemoveTeamMember(input: {
  member: TeamMemberRow;
  members: TeamMemberRow[];
  canManageMembers: boolean;
  /** A vendor team's manager only hands out its tasks; admins manage the team itself. */
  isVendorTeam?: boolean;
}) {
  if (!input.canManageMembers) {
    return false;
  }

  if (input.member.role !== "manager" || input.isVendorTeam) {
    return true;
  }

  return input.members.filter((member) => member.role === "manager").length > 1;
}

/**
 * Whether this person is the only manager of a vendor team. Removing them, or making them a
 * member, leaves the tasks the team holds with no one in it unseen until it has a manager again.
 */
export function isLastVendorTeamManager(input: {
  member: TeamMemberRow;
  members: TeamMemberRow[];
  isVendorTeam: boolean;
}) {
  return (
    input.isVendorTeam &&
    input.member.role === "manager" &&
    input.members.filter((member) => member.role === "manager").length === 1
  );
}

export function canUpdateTeamMemberRole(input: {
  member: TeamMemberRow;
  members: TeamMemberRow[];
  canManageMembers: boolean;
  /** A vendor team's manager only hands out its tasks; admins manage the team itself. */
  isVendorTeam?: boolean;
}) {
  if (!input.canManageMembers) {
    return false;
  }

  if (input.member.role !== "manager" || input.isVendorTeam) {
    return true;
  }

  return input.members.filter((member) => member.role === "manager").length > 1;
}
