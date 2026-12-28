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
  mentionSomeone: {
    defaultMessage: "Mention someone",
    id: "JqOtCdX68L",
    description: "Button below a comment box that writes an @ and opens the list of people",
  },
  mentionEmpty: {
    defaultMessage: "No matching people or queries",
    id: "FvAGrigVuw",
    description: "Empty state when @ mention filter matches nothing",
  },
  mentionListName: {
    defaultMessage: "People and queries to mention",
    id: "jtdmcgn0Sp",
    description: "Name of the @ menu in the text editor, for screen readers",
  },
  mentionUsersSection: {
    defaultMessage: "Members",
    id: "tN5VUuIwgq",
    description: "Section header for people in the @ mention popover",
  },
  mentionGroupsSection: {
    defaultMessage: "Groups",
    id: "0fpRkbzlWC",
    description: "Section header for teams and everyone in the @ mention popover",
  },
  mentionEveryone: {
    defaultMessage: "Everyone",
    id: "9w7tU7PM4L",
    description:
      "Entry of the @ mention popover that mentions all people on the project. Also written into the comment, after an @",
  },
  mentionGroupPeople: {
    defaultMessage: "{count, plural, one {# person} other {# people}} on this project",
    id: "gMkyktgLlK",
    description: "Under a team or Everyone in the @ mention popover: how many people it notifies",
  },
  mentionIssuesSection: {
    defaultMessage: "Queries",
    id: "5FvKs5Im2K",
    description: "Section header for issues in the @ mention popover",
  },
  mentionAgent: {
    defaultMessage: "Agent",
    id: "+BIG9LZ8QO",
    description: "Badge beside an AI agent in the @ mention popover",
  },
});
