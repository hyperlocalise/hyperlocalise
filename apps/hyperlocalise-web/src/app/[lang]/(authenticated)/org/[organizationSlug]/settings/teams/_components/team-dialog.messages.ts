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

export const teamDialogMessages = defineMessages({
  nameLabel: {
    defaultMessage: "Name",
    id: "a74JhYiAwS",
    description: "Label for the team name field",
  },
  namePlaceholder: {
    defaultMessage: "Team name",
    id: "WLSeZl1y2K",
    description: "Shown in the empty name field of the team dialog",
  },
  slugLabel: {
    defaultMessage: "Slug",
    id: "V9wej2JTKV",
    description: "Label for the team slug field",
  },
  slugPlaceholder: {
    defaultMessage: "localization",
    id: "KHmNU2OTMW",
    description: "Placeholder for the team slug field",
  },
  slugDescription: {
    defaultMessage:
      "Used in URLs and project scoping. Lowercase letters, numbers, and hyphens only.",
    id: "zg0fvgxUv4",
    description: "Helper text under the team slug field",
  },
  createTeam: {
    defaultMessage: "Create team",
    id: "NkvwsDHwcu",
    description: "Submit button to create a team",
  },
  saveChanges: {
    defaultMessage: "Save changes",
    id: "+HZaUMLm0i",
    description: "Submit button to save team edits",
  },
  typeLabel: {
    defaultMessage: "Team type",
    id: "kbSK23kHnI",
    description:
      "Names the field that says if a new team is of the workspace itself or of an outside vendor",
  },
  typeSearch: {
    defaultMessage: "Search team types",
    id: "w6GSldCYzu",
    description: "Search field above the two types a new team can have",
  },
  ownTeam: {
    defaultMessage: "Internal team",
    id: "vwbvg2LESu",
    description: "Type of a new team: people of the workspace itself, not of a vendor",
  },
  ownTeamDetail: {
    defaultMessage: "People you work with",
    id: "b35lRCzzP7",
    description: "A word after the team type Internal team that says who is in it",
  },
  vendorTeam: {
    defaultMessage: "Vendor team",
    id: "JZFRVLhh22",
    description: "Type of a new team: people of an outside vendor",
  },
  vendorTeamDetail: {
    defaultMessage: "Agency or freelancer",
    id: "qhpVZuasZL",
    description: "A few words after the team type Vendor team that say who is in it",
  },
  vendorWarning: {
    defaultMessage:
      "People here see only the tasks given to them, and a Manager also sees the team's tasks. They leave their other teams when they join. A vendor team can't be changed back later.",
    id: "MlfcrbBYG+",
    description: "Warning in the dialog that creates a team, once it is a vendor team",
  },
});
