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

export const teamsPageContentMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load teams.",
    id: "U/H8XQTiFw",
    description: "Error loading teams",
  },
  createFailed: {
    defaultMessage: "Couldn't create the team.",
    id: "5MhfnEE67c",
    description: "Error creating a team",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the team.",
    id: "8T0YPjil7a",
    description: "Error updating a team",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the team.",
    id: "6shdvi5rPH",
    description: "Error deleting a team",
  },
  teamCreated: {
    defaultMessage: "Team created",
    id: "FgWgulEUlJ",
    description: "Toast after a team is created successfully",
  },
  teamUpdated: {
    defaultMessage: "Team updated",
    id: "BxEHMhUBpO",
    description: "Toast after a team is updated successfully",
  },
  teamDeleted: {
    defaultMessage: "Team deleted",
    id: "QZh18oy2Qs",
    description: "Toast after a team is deleted successfully",
  },
});
