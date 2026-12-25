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

export const notionPagePickerMessages = defineMessages({
  search: {
    defaultMessage: "Search by title, or paste a link to a page",
    id: "uqjhbTCOew",
    description: "Search field for Notion pages",
  },
  untitled: {
    defaultMessage: "Untitled",
    id: "n2ruO1jmY0",
    description: "Stands in for the title of a Notion page that has none",
  },
  edited: {
    defaultMessage: "Edited {time}",
    id: "747pc1vdpv",
    description:
      "Under a Notion page to choose: when it was last edited. {time} is relative, such as 5 minutes ago",
  },
  showMore: {
    defaultMessage: "Show more",
    id: "jvCPF9KxRV",
    description: "Button under the list of Notion pages that loads more of them",
  },
  loadFailed: {
    defaultMessage: "Couldn't load your Notion pages",
    id: "F4ePIw0BmS",
    description: "Shown in place of the list of Notion pages",
  },
  noPages: {
    defaultMessage: "No pages found",
    id: "/M/3meDDLe",
    description: "Title when no Notion page fits the search, or none is shared",
  },
  noPagesHint: {
    defaultMessage:
      "Only pages shared with Hyperlocalise show here. In Notion, open the page, then add Hyperlocalise under Connections.",
    id: "09cJeygaTh",
    description: "Tells people how to make a Notion page appear in the list",
  },
  connectTitle: {
    defaultMessage: "Connect Notion first",
    id: "BU/PmySgeE",
    description: "Title when the person has no Notion connection",
  },
  reconnectTitle: {
    defaultMessage: "Connect Notion again",
    id: "38VBC39PJh",
    description: "Title when the person's Notion connection has stopped working",
  },
  connectHint: {
    defaultMessage: "Hyperlocalise reads the pages through your own Notion account.",
    id: "xBN3dpv+f3",
    description: "Why a Notion connection is needed to choose pages",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "vFo76U7svs",
    description: "Button to the page where people connect Notion",
  },
  searchDatabases: {
    defaultMessage: "Search by title, or paste a link to a database",
    id: "gCx1MovA+s",
    description: "Search field for Notion databases",
  },
  loadDatabasesFailed: {
    defaultMessage: "Couldn't load your Notion databases",
    id: "PMQk8eOx/W",
    description: "Shown in place of the list of Notion databases",
  },
  noDatabases: {
    defaultMessage: "No databases found",
    id: "1K+fU6WrGe",
    description: "Title when no Notion database fits the search, or none is shared",
  },
  noDatabasesHint: {
    defaultMessage:
      "Only databases shared with Hyperlocalise show here. In Notion, open the database as a page, then add Hyperlocalise under Connections.",
    id: "kaePoB/4LR",
    description: "Tells people how to make a Notion database appear in the list",
  },
});
