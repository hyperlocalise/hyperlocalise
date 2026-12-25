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

export const mentioningMessages = defineMessages({
  mentionEmpty: {
    defaultMessage: "No matching people or issues",
    id: "Kw73KEGJmb",
    description: "Empty state when @ mention filter matches nothing",
  },
  mentionListName: {
    defaultMessage: "People and issues to mention",
    id: "Di7rClauwB",
    description: "Name of the @ menu in the text editor, for screen readers",
  },
  mentionUsersSection: {
    defaultMessage: "Users",
    id: "GqfMhL6Yw/",
    description: "Section header for people in the @ mention popover",
  },
  mentionIssuesSection: {
    defaultMessage: "Issues",
    id: "BOD7YPsYm8",
    description: "Section header for issues in the @ mention popover",
  },
  mentionAgent: {
    defaultMessage: "Agent",
    id: "+BIG9LZ8QO",
    description: "Badge beside an AI agent in the @ mention popover",
  },
});
