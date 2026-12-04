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

export const teamDetailPageViewMessages = defineMessages({
  columnMember: {
    defaultMessage: "Member",
    id: "b7wwLWokOY",
    description: "Team members table column header for member email",
  },
  columnRole: {
    defaultMessage: "Role",
    id: "1XoRKevTzz",
    description: "Team members table column header for role",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "GRWKZQ9lbF",
    description: "Screen-reader label for the members table actions column",
  },
  actionsForMember: {
    defaultMessage: "Actions for {email}",
    id: "jletyEWDwl",
    description: "Accessible label for a team member row actions menu",
  },
  removeFromTeam: {
    defaultMessage: "Remove from team...",
    id: "BkNjvJSOTT",
    description: "Menu item to remove a member from the team",
  },
  changeRole: {
    defaultMessage: "Change role...",
    id: "LqnXxoT6He",
    description: "Menu item to change a team member’s role",
  },
  changeRoleTitle: {
    defaultMessage: "Change role",
    id: "smAw7U0xZ+",
    description: "Title of the change team member role dialog",
  },
  changeRoleDescription: {
    defaultMessage: "Choose a new team role for {email}.",
    id: "xZFAbDOIux",
    description: "Description of the change team member role dialog",
  },
  roleLabel: {
    defaultMessage: "Role",
    id: "vlvGY6fhsb",
    description: "Label for the team role select in the change role dialog",
  },
  updateRole: {
    defaultMessage: "Update role",
    id: "8Wsdxcak0K",
    description: "Confirm button to update a team member’s role",
  },
  updatingRole: {
    defaultMessage: "Updating...",
    id: "Gk7YcyvJlX",
    description: "Submit button label while a team member role is being updated",
  },
  backToTeams: {
    defaultMessage: "Back to teams",
    id: "wtUAi5KCmb",
    description: "Link back to the workspace teams list",
  },
  pageLabel: {
    defaultMessage: "Team",
    id: "SFMLZ4RNJi",
    description: "Eyebrow label above the team detail page title",
  },
  pageTitleFallback: {
    defaultMessage: "Team",
    id: "gI8N/Ms4so",
    description: "Fallback team detail page title while the team is loading",
  },
  editTeam: {
    defaultMessage: "Edit team",
    id: "cAGL69hzyh",
    description: "Button to open the edit team dialog on the detail page",
  },
  sectionLabel: {
    defaultMessage: "Team members",
    id: "3iZn32bnuU",
    description: "Accessible label for the team members section",
  },
  membersHeading: {
    defaultMessage: "Members",
    id: "ke25Z8UYMw",
    description: "Heading above the team members list",
  },
  membersDescription: {
    defaultMessage:
      "People assigned to this team can access its projects and jobs. Need someone new in the workspace? <invite>Invite a member</invite>.",
    id: "eKYKN2COzf",
    description: "Description under the members heading with an invite link",
  },
  addMember: {
    defaultMessage: "Add member",
    id: "+ImwzEWoEE",
    description: "Button to open the add team member dialog",
  },
  loading: {
    defaultMessage: "Loading team...",
    id: "JS3/JRN7Fy",
    description: "Loading state for the team detail page",
  },
  loadFailed: {
    defaultMessage: "Team failed to load.",
    id: "dWHXPEdP65",
    description: "Error heading when a team fails to load",
  },
  loadFailedFallback: {
    defaultMessage: "Refresh the page to try again.",
    id: "Hemunr1kUc",
    description: "Fallback error when a team fails to load without a message",
  },
  emptyTitle: {
    defaultMessage: "No members on this team",
    id: "CS4n4RFeFk",
    description: "Empty state title when a team has no members",
  },
  emptyDescription: {
    defaultMessage: "Add workspace members to start scoping projects and jobs to this team.",
    id: "KQDlfibJWf",
    description: "Empty state description when a team has no members",
  },
  youBadge: {
    defaultMessage: "You",
    id: "+RWDHuTqY1",
    description: "Badge marking the current user in the members list",
  },
  editTeamTitle: {
    defaultMessage: "Edit team",
    id: "McBaOEOgmY",
    description: "Title of the edit team dialog on the detail page",
  },
  editTeamDescription: {
    defaultMessage: "Update the team name or slug used for project scoping.",
    id: "9YjuTKjSna",
    description: "Description of the edit team dialog on the detail page",
  },
  removeMemberTitle: {
    defaultMessage: "Remove team member",
    id: "UqeBgW87bt",
    description: "Title of the remove team member confirmation dialog",
  },
  removeMemberDescription: {
    defaultMessage: "{email} will lose access to projects scoped to this team.",
    id: "Z6vGjRVdyz",
    description: "Remove member confirmation when the member email is known",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "Nx+ZrjUtj2",
    description: "Cancel button in the remove member dialog",
  },
  removeMemberConfirm: {
    defaultMessage: "Remove member",
    id: "N/k3pDV14E",
    description: "Confirm button to remove a team member",
  },
  vendorMembersDescription: {
    defaultMessage:
      "This is a vendor team. Its people see only the tasks given to them, and its Manager hands out the tasks given to the team. Joining it removes them from their other teams. Need someone new in the workspace? <invite>Invite a member</invite>.",
    id: "lEKf0oF5z/",
    description: "Description under the members heading of a vendor team, with an invite link",
  },
  removeVendorMemberDescription: {
    defaultMessage:
      "{email} will no longer be limited to their tasks: they get back what their role allows in the workspace, in no team.",
    id: "C2LMJrTr1L",
    description: "Confirmation when removing someone from a vendor team",
  },
  lastVendorManagerWarning: {
    defaultMessage:
      "They are this team's only manager. Tasks given to the team that no one in it has yet will wait unseen until the team has a manager again.",
    id: "s08zNUwVe0",
    description: "Warning when removing a vendor team's only manager, or making them a member",
  },
  sharedProjectsHeading: {
    defaultMessage: "Projects shared with this team",
    id: "ZYC75hT62S",
    description: "Heading for projects shared with a team through project access",
  },
  sharedProjectsDescription: {
    defaultMessage: "People in this team also work on these projects, in the languages shown.",
    id: "TPympW5p66",
    description: "Description for projects shared with a team",
  },
  sharedProjectsAllLanguages: {
    defaultMessage: "All languages",
    id: "NaWdv//f/h",
    description: "Shown when a project is shared with a team for every language",
  },
});
