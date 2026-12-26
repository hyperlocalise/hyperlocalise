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

export const addTeamMemberDialogMessages = defineMessages({
  title: {
    defaultMessage: "Add team member",
    id: "Rnm9kBTKL/",
    description: "Title of the add team member dialog",
  },
  description: {
    defaultMessage:
      "Assign an existing workspace member to this team. People must already belong to the workspace before they can join a team.",
    id: "RWjNPOBQ+S",
    description: "Description of the add team member dialog",
  },
  everyoneAlreadyOnTeam: {
    defaultMessage: "Everyone in this workspace is already on the team.",
    id: "PXpU01XAii",
    description: "Empty state when no assignable members remain",
  },
  memberLabel: {
    defaultMessage: "Members",
    id: "wpOl30TV6R",
    description: "Label for the member select in the add team member dialog",
  },
  roleLabel: {
    defaultMessage: "Role",
    id: "VaaPQXovs9",
    description: "Label for the team role select",
  },
  addMember: {
    defaultMessage: "{count, plural, =0 {Add member} one {Add member} other {Add # members}}",
    id: "Bznhqz63sa",
    description: "Submit button to add a member to the team",
  },
  vendorDescription: {
    defaultMessage:
      "This is a vendor team. The person will see only the tasks given to them, or as its Manager the team's tasks too, and will be removed from their other teams.",
    id: "P7qMEBwvFk",
    description: "Description of the add team member dialog for a vendor team",
  },
  search: {
    defaultMessage: "Search by email",
    id: "BFK90Qnt0x",
    description: "Search field of the Add team member dialog",
  },
  nobodyFound: {
    defaultMessage: "Nobody found",
    id: "q+bv/FODIv",
    description: "Shown in the Add team member dialog when the search finds nobody",
  },
  people: {
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    id: "pIg23GV1pv",
    description: "Beside the buttons of the Add team member dialog: how many people are chosen",
  },
  failed: {
    defaultMessage: "Couldn't add {count, plural, one {# person} other {# people}} to the team",
    id: "YzwUYHtZzv",
    description: "Shown in the Add team member dialog when some or all people couldn't be added",
  },
});
