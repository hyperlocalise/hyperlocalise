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

export const teamDetailPageContentMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load the team details.",
    id: "/n6GDfdLKy",
    description: "Error loading team details",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the team.",
    id: "/4y8uVHblV",
    description: "Error updating team details",
  },
  addMemberFailed: {
    defaultMessage: "Couldn't add the member to the team.",
    id: "SJt9OSjEQI",
    description: "Error adding a member to a team",
  },
  roleUpdateFailed: {
    defaultMessage: "Couldn't update the team role.",
    id: "YNxGiqmP81",
    description: "Error updating a team member role",
  },
  removeMemberFailed: {
    defaultMessage: "Couldn't remove the member from the team.",
    id: "+HrKhMkGVe",
    description: "Error removing a member from a team",
  },
  teamUpdated: {
    defaultMessage: "Team updated",
    id: "p/PBwViDjv",
    description: "Toast after team details are updated from the detail page",
  },
  memberAdded: {
    defaultMessage: "Member added to team",
    id: "118lC+/u/6",
    description: "Toast after a member is added to a team",
  },
  roleUpdated: {
    defaultMessage: "Team role updated",
    id: "HGHGAGahop",
    description: "Toast after a team member’s role is updated",
  },
  memberRemoved: {
    defaultMessage: "Member removed from team",
    id: "jd3LwSKaUe",
    description: "Toast after a member is removed from a team",
  },
});
