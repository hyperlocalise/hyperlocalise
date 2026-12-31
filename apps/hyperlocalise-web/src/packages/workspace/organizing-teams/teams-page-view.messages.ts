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

export const teamsPageViewMessages = defineMessages({
  searchPlaceholder: {
    defaultMessage: "Search teams…",
    id: "n2NWNSJXaH",
    description: "Placeholder of the search above the list of teams",
  },
  columnTeam: {
    defaultMessage: "Team",
    id: "h11M7dgCU3",
    description: "Teams table column header for team name",
  },
  columnSlug: {
    defaultMessage: "Slug",
    id: "JBzesbmAoL",
    description: "Teams table column header for team slug",
  },
  columnYourRole: {
    defaultMessage: "Your role",
    id: "bpqqgx/kva",
    description: "Teams table column header for the current user’s role",
  },
  columnMembers: {
    defaultMessage: "Members",
    id: "zZs7tzKcIn",
    description: "Teams table column header for member count",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "3rELHi7DJJ",
    description: "Screen-reader label for the teams table actions column",
  },
  actionsForTeam: {
    defaultMessage: "Actions for {teamName}",
    id: "vLcCxwUDbQ",
    description: "Accessible label for a team row actions menu",
  },
  openTeam: {
    defaultMessage: "Open team",
    id: "LqefsWsyri",
    description: "Menu item to open a team detail page",
  },
  editTeam: {
    defaultMessage: "Edit team...",
    id: "jNzAYm1gdg",
    description: "Menu item to open the edit team dialog",
  },
  manageMembers: {
    defaultMessage: "Manage members...",
    id: "waagTqlJ5r",
    description: "Menu item to manage team members",
  },
  deleteTeamMenu: {
    defaultMessage: "Delete team...",
    id: "inv55FPnya",
    description: "Menu item to open the delete team confirmation",
  },
  pageTitle: {
    defaultMessage: "Teams",
    id: "sGkYArMEbA",
    description: "Teams page title",
  },
  createTeam: {
    defaultMessage: "Create team",
    id: "kf0aB8NC11",
    description: "Button to open the create team dialog",
  },
  sectionLabel: {
    defaultMessage: "Workspace teams",
    id: "9n4esczT5X",
    description: "Accessible label for the teams list section",
  },
  loadFailed: {
    defaultMessage: "Couldn't load teams.",
    id: "vEX+c7kDlD",
    description: "Error heading when teams fail to load",
  },
  loadFailedFallback: {
    defaultMessage: "Refresh the page to try again.",
    id: "QHSMConoTh",
    description: "Fallback error when teams fail to load without a message",
  },
  emptyTitle: {
    defaultMessage: "No teams yet",
    id: "XzH5GON6Rv",
    description: "Empty state title when the workspace has no teams",
  },
  emptyDescription: {
    defaultMessage:
      "Create a team to group workspace members and scope project access. Invite people on the <members>Members</members> page first if your workspace is still empty.",
    id: "vUbrtmWuOu",
    description: "Empty state description with a link to the members page",
  },
  noRole: {
    defaultMessage: "No role",
    id: "kmzDYNXiJg",
    description:
      "Read by screen readers for the dash that stands where the current user has no role on a team",
  },
  createTeamTitle: {
    defaultMessage: "Create team",
    id: "41LGUaV8nc",
    description: "Title of the create team dialog",
  },
  createTeamDescription: {
    defaultMessage: "Teams group workspace members and scope which projects they can access.",
    id: "gesmb9XaV+",
    description: "Description of the create team dialog",
  },
  editTeamTitle: {
    defaultMessage: "Edit team",
    id: "YeNii+JHGo",
    description: "Title of the edit team dialog on the teams list page",
  },
  editTeamDescription: {
    defaultMessage: "Update the team name or slug used across the workspace.",
    id: "n+YVQESgnK",
    description: "Description of the edit team dialog on the teams list page",
  },
  deleteTeamTitle: {
    defaultMessage: "Delete {teamName}?",
    id: "swD+fOc+Bf",
    description: "Title of the delete team confirmation dialog",
  },
  deleteTeamDescription: {
    defaultMessage: "Its people stay in the workspace and lose the access that came with the team.",
    id: "7eYBS3uiph",
    description: "Delete team confirmation when the team name is known",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "g1PbE9rfHL",
    description: "Cancel button in the delete team dialog",
  },
  deleteTeamConfirm: {
    defaultMessage: "Delete team",
    id: "Yy3NR/q4ik",
    description: "Confirm button to delete a team",
  },
  vendorTeam: {
    defaultMessage: "Vendor",
    id: "ZRezwcaCoI",
    description: "Badge beside a team's name in the team list when it is an outside vendor's team",
  },
  deleteVendorTeamDescription: {
    defaultMessage:
      "Its people are no longer limited to their jobs: they get back what their role allows in the workspace, in no team. Jobs given to the team that no one in it has yet become unassigned.",
    id: "OuDZzR//bJ",
    description: "Delete team confirmation for a vendor team",
  },
});
