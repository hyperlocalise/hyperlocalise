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
import { defineMessages } from "react-intl";

export const membersPageContentMessages = defineMessages({
  viewCount: {
    defaultMessage: "{label} {count}",
    id: "+THSd23yuO",
    description:
      "View above the list of members, a role with how many people have it, such as Admin 2",
  },
  searchPlaceholder: {
    defaultMessage: "Name or email…",
    id: "8OA5ioxhYs",
    description: "Placeholder of the search above the list of members",
  },
  loading: {
    defaultMessage: "Loading members...",
    id: "cYAVUJiv07",
    description: "Loading state while fetching workspace members",
  },
  loadFailed: {
    defaultMessage: "Couldn't load members",
    id: "rgP3OHBUzx",
    description: "Error when the workspace members list request fails",
  },
  inviteFailed: {
    defaultMessage: "Couldn't invite the member",
    id: "A9XWTLMYaY",
    description: "Error when inviting a workspace member fails",
  },
  invitationSent: {
    defaultMessage: "Invitation sent",
    id: "T1HKIKXN4I",
    description:
      "Shown for two seconds beside a new person after they were invited to the workspace",
  },
  updateRoleFailed: {
    defaultMessage: "Couldn't update the role",
    id: "UlPKHypwNb",
    description: "Error when updating a member’s role fails",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove the member",
    id: "TOqIl6FTDg",
    description: "Error when removing a workspace member fails",
  },
  invitationRevoked: {
    defaultMessage: "Invitation revoked",
    id: "zSNe09JWtH",
    description: "Shown for two seconds beside a person whose invitation was revoked",
  },
  pageTitle: {
    defaultMessage: "Members",
    id: "2+En/9xBc0",
    description: "Workspace members page heading",
  },
  inviteMember: {
    defaultMessage: "Invite member",
    id: "eW2eLsJu8K",
    description: "Button to open the invite member dialog",
  },
  rolePermissions: {
    defaultMessage: "Role permissions",
    id: "wmiAe9jqdo",
    description: "Link from the members page to the role permission matrix",
  },
  sectionAriaLabel: {
    defaultMessage: "Workspace members",
    id: "zl55Vhhf0L",
    description: "Accessible label for the workspace members list section",
  },
  loadErrorTitle: {
    defaultMessage: "Couldn't load members.",
    id: "6Zm+CuaGbZ",
    description: "Error title when the members list fails to load",
  },
  loadErrorFallback: {
    defaultMessage: "Refresh the page to try again.",
    id: "5YusqFJjvU",
    description: "Fallback error guidance when loading members fails",
  },
  emptyTitle: {
    defaultMessage: "No workspace members yet",
    id: "ePmyaYpkGS",
    description: "Empty state title when the workspace has no members",
  },
  emptyDescription: {
    defaultMessage:
      "Invite members to assign localization ownership before work moves through the workspace.",
    id: "ml5LyPdP9B",
    description: "Empty state description for the workspace members list",
  },
  columnMember: {
    defaultMessage: "Member",
    id: "/01Ugx/idi",
    description: "Column header for member name and email",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "XeOh0cpTI1",
    description: "Column header for membership status",
  },
  columnRole: {
    defaultMessage: "Role",
    id: "eUfRa6PSO+",
    description: "Column header for membership role",
  },
  allRoles: {
    defaultMessage: "All roles",
    id: "UE+tzC2kbP",
    description: "Option that shows all workspace members regardless of role",
  },
  columnProjects: {
    defaultMessage: "Projects",
    id: "WbmAp210eZ",
    description: "Column header for how many projects a workspace member can see",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "ju36qLHiNc",
    description:
      "Projects cell for an admin or localization manager: their role shows them every project",
  },
  projectCount: {
    defaultMessage: "{count, plural, =0 {No projects} one {# project} other {# projects}}",
    id: "veClv7xhmN",
    description:
      "Projects cell: how many projects a workspace member can see. Opens the list of them",
  },
  projectCountLabel: {
    defaultMessage:
      "{count, plural, =0 {No projects} one {# project} other {# projects}}. Show what {name} can see",
    id: "RdZt/rnG4l",
    description: "Accessible label of the project count button in a member row",
  },
  columnLastActive: {
    defaultMessage: "Last active",
    id: "tuEkMjFcSy",
    description: "Column header for when a workspace member last did something in the workspace",
  },
  noRecentActivity: {
    defaultMessage: "No recent activity",
    id: "bQj6fnCeNw",
    description:
      "Shown in the Last active column for a member with no activity in the last 180 days",
  },
  showLastActive: {
    defaultMessage: "Show last active",
    id: "NhaacRXQ0G",
    description:
      "Button above the list of workspace members that adds a column with when each member was last active",
  },
  noProjects: {
    defaultMessage: "No projects",
    id: "Sw4nk3nAKF",
    description:
      "Read by screen readers for the dash that stands where a member can open no projects",
  },
  lastActiveFailed: {
    defaultMessage: "Couldn't load last active. Try again",
    id: "qiepF0m9cI",
    description:
      "Button above the list of workspace members, after loading when each member was last active failed",
  },
  viewContributions: {
    defaultMessage: "View contributions",
    id: "8ElbnL6kgd",
    description: "Member row menu item that opens Reports, Contributors, filtered to this member",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "T0J/dVp/Dp",
    description: "Column header for member row actions",
  },
  youBadge: {
    defaultMessage: "You",
    id: "OUBWr2tI7F",
    description: "Badge shown next to the current user’s member row",
  },
  actionsForMember: {
    defaultMessage: "Actions for {name}",
    id: "pW1y7yrfkU",
    description: "Accessible label for a workspace member row actions menu",
  },
  changeRole: {
    defaultMessage: "Change role...",
    id: "Y9Z2OL0Qj9",
    description: "Menu item to change a workspace member’s role",
  },
  changeRoleTitle: {
    defaultMessage: "Change role",
    id: "rCXudWBslO",
    description: "Title of the change member role dialog",
  },
  changeRoleDescription: {
    defaultMessage: "Choose a new workspace role for {name}.",
    id: "WmIEZ/nBLI",
    description: "Description of the change member role dialog",
  },
  updateRole: {
    defaultMessage: "Update role",
    id: "5Ftr9lj7RM",
    description: "Confirm button to update a workspace member’s role",
  },
  revokeInvitationMenu: {
    defaultMessage: "Revoke invitation...",
    id: "LeQu4ZEOkJ",
    description: "Menu item to revoke a pending workspace invitation",
  },
  leaveWorkspaceMenu: {
    defaultMessage: "Leave workspace…",
    id: "n+wQ7BXYlc",
    description:
      "Menu item on the signed-in person's own row on the members page that opens the dialog for leaving the workspace",
  },
  removeMemberMenu: {
    defaultMessage: "Remove member...",
    id: "acDR5UQdFA",
    description: "Menu item to remove a workspace member",
  },
  revokeInvitation: {
    defaultMessage: "Revoke invitation",
    id: "S6HxrO1rRD",
    description: "Tooltip and dialog action to revoke a pending invitation",
  },
  removeMember: {
    defaultMessage: "Remove member",
    id: "hAjH8+r2iy",
    description: "Tooltip and dialog action to remove a workspace member",
  },
  inviteDialogTitle: {
    defaultMessage: "Invite member",
    id: "oQnxh21y9E",
    description: "Title of the invite member dialog",
  },
  inviteDialogDescription: {
    defaultMessage:
      "Send an invitation by email. They join after accepting through your identity provider.",
    id: "VzdHtrwQej",
    description: "Description of the invite member dialog",
  },
  roleLabel: {
    defaultMessage: "Role",
    id: "rcANTRobpQ",
    description: "Label for the invite member role field",
  },
  teamLabel: {
    defaultMessage: "Team",
    id: "8Dn6LPaujp",
    description: "Label for the invite member team field",
  },
  teamDescription: {
    defaultMessage: "Invited members are added to this team so they can access projects.",
    id: "CE4Mjxv5Pv",
    description: "Help text for the invite member team field",
  },
  teamEmptyFallback: {
    defaultMessage:
      "No teams are listed yet. The default team will be created automatically when you send the invitation.",
    id: "PR5FHHiklX",
    description: "Help text when the workspace has no teams to select during invite",
  },
  teamsLoadFailed: {
    defaultMessage: "Couldn't load teams",
    id: "TkmH68xdjx",
    description: "Error when the teams list request fails for the invite dialog",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "R1l6Bs+7Ss",
    description: "Cancel button in members dialogs",
  },
  revokeTitle: {
    defaultMessage: "Revoke the invitation for {email}?",
    id: "f8PDcugFKQ",
    description: "Question before a pending workspace invitation is revoked",
  },
  revokeDialogDescription: {
    defaultMessage: "The link in their email stops working.",
    id: "hLi/8wwHji",
    description: "What revoking a pending workspace invitation does",
  },
  revokeWarning: {
    defaultMessage: "To let them join later, you need to invite them again.",
    id: "BkPVF+Waop",
    description: "Warning in the question before a workspace invitation is revoked",
  },
  removeTitle: {
    defaultMessage: "Remove {name}?",
    id: "Uks8o5WiBc",
    description: "Question before someone is removed from the workspace",
  },
  removeDialogDescription: {
    defaultMessage: "They lose access to this workspace and its projects.",
    id: "rnvFW0C0UM",
    description: "What removing a workspace member does",
  },
  removeWarning: {
    defaultMessage: "To bring them back, you need to invite them again.",
    id: "fIvRiqRzm4",
    description: "Warning in the question before a workspace member is removed",
  },
});
