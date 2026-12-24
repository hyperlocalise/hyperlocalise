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
  invitationSentToast: {
    defaultMessage: "Invitation sent",
    id: "ph90oK4r7v",
    description: "Success toast after inviting a workspace member",
  },
  updateRoleFailed: {
    defaultMessage: "Couldn't update the role",
    id: "UlPKHypwNb",
    description: "Error when updating a member’s role fails",
  },
  roleUpdatedToast: {
    defaultMessage: "Role updated",
    id: "3c3ZHFWngv",
    description: "Success toast after updating a member’s role",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove the member",
    id: "TOqIl6FTDg",
    description: "Error when removing a workspace member fails",
  },
  invitationRevokedToast: {
    defaultMessage: "Invitation revoked",
    id: "/bDXY5b2qg",
    description: "Success toast after revoking a pending invitation",
  },
  memberRemovedToast: {
    defaultMessage: "Member removed",
    id: "VLSdATui0m",
    description: "Success toast after removing a workspace member",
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
  loading: {
    defaultMessage: "Loading members...",
    id: "cYAVUJiv07",
    description: "Loading state while fetching workspace members",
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
      "Invite teammates to assign localization ownership before work moves through the workspace.",
    id: "i0qX7/ht0A",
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
  filterRole: {
    defaultMessage: "Role",
    id: "uXYEgj6n3Z",
    description: "Label for the role filter on the workspace members list",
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
  projectsFailed: {
    defaultMessage: "Couldn't load · Try again",
    id: "NB0/0OerDE",
    description:
      "Button in a member's Projects cell when loading which projects members can open failed; clicking it loads them again",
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
    defaultMessage: "Show",
    id: "YEKSkQupAm",
    description:
      "Button in the Last active column header that loads when each member was last active",
  },
  showLastActiveLabel: {
    defaultMessage: "Show when each member was last active",
    id: "ZOL2LsWQQT",
    description:
      "Accessible name of the button that loads the Last active column on the Members page",
  },
  lastActiveFailed: {
    defaultMessage: "Couldn't load",
    id: "vBXR78ZrhG",
    description: "Shown in the Last active column header when loading last activity failed",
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
  updatingRole: {
    defaultMessage: "Updating...",
    id: "6TDcwIX1nJ",
    description: "Submit button label while a member role is being updated",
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
  emailLabel: {
    defaultMessage: "Email",
    id: "XbggbCCLjJ",
    description: "Label for the invite member email field",
  },
  emailPlaceholder: {
    defaultMessage: "name@company.com",
    id: "6IYfhafec6",
    description: "Placeholder for the invite member email field",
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
  sendInvitation: {
    defaultMessage: "Send invitation",
    id: "a/rFdmsZ+t",
    description: "Submit button to send a workspace invitation",
  },
  revokeDialogDescription: {
    defaultMessage: "{email} will no longer be able to accept this workspace invitation.",
    id: "Lod4vy7+T/",
    description: "Confirmation description when revoking a pending invitation",
  },
  removeDialogDescription: {
    defaultMessage: "{name} will lose access to this workspace.",
    id: "eF0J1/tgUY",
    description: "Confirmation description when removing a workspace member",
  },
});
