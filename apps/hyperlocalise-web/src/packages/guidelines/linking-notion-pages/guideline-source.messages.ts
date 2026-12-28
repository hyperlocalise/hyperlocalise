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

export const guidelineSourceMessages = defineMessages({
  openInNotion: {
    defaultMessage: "Open “{title}” in Notion",
    id: "8XbM/kKgZX",
    description:
      "Accessible name of the link from a guideline to the Notion page it takes its text from",
  },
  untitled: {
    defaultMessage: "Untitled",
    id: "n2ruO1jmY0",
    description: "Stands in for the title of a Notion page that has none",
  },
  lastChecked: {
    defaultMessage: "Last checked {time}",
    id: "4LXrV9Dtzo",
    description:
      "Beside the link to a guideline's Notion page: when the page was last read. {time} is relative, such as 5 minutes ago",
  },
  lastRead: {
    defaultMessage: "Last read {time}",
    id: "6EBDZdka3E",
    description:
      "Beside the link to a guideline's Notion page that can't be read now: when it last could be. {time} is relative, such as 5 minutes ago",
  },
  incomplete: {
    defaultMessage: "Notion gave only part of this page, so the end of its text is missing.",
    id: "NZ7J7jMq2L",
    description: "Note on a guideline whose Notion page is too long for Notion to give in full",
  },
  notFound: {
    defaultMessage: "The page was deleted, or it is no longer shared with Hyperlocalise.",
    id: "xyoJhXY7HU",
    description: "Why a guideline's Notion page can't be read",
  },
  trashed: {
    defaultMessage: "The page is in the trash in Notion.",
    id: "nnKYGHAMTa",
    description: "Why a guideline's Notion page can't be read",
  },
  disconnected: {
    defaultMessage: "The Notion connection that read the page no longer works.",
    id: "XxjPqJpC2q",
    description: "Why a guideline's Notion page can't be read",
  },
  noText: {
    defaultMessage: "The page has no text. Images and databases can't be read as a guideline.",
    id: "VAvAclRpxh",
    description: "Why a Notion page can't be used as a guideline",
  },
  tooLarge: {
    defaultMessage: "The page is too long for a guideline.",
    id: "MlnDVFhFEZ",
    description: "Why a Notion page can't be used as a guideline",
  },
  unreadable: {
    defaultMessage: "The page can't be read.",
    id: "hHTFutw3KK",
    description: "Why a guideline's Notion page can't be used, when the reason is not known",
  },
});
