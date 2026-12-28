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

export const projectLevelsMessages = defineMessages({
  title: {
    defaultMessage: "Projects",
    id: "GUzCDeo333",
    description: "Title of the notification settings of each project",
  },
  description: {
    defaultMessage:
      "Hear less of one project without changing the others. Mentions only still brings the work given to you.",
    id: "lsDFqsVwdx",
    description: "Description of the notification settings of each project",
  },
  search: {
    defaultMessage: "Find a project",
    id: "TCuUJ4W7HB",
    description: "Name of the field that searches the projects in the notification settings",
  },
  all: {
    defaultMessage: "All",
    id: "WyNMBzTD/Y",
    description: "Notification setting of a project: hear of everything",
  },
  mentions: {
    defaultMessage: "Mentions only",
    id: "jeWzq7KOeW",
    description:
      "Notification setting of a project: hear only of mentions and of work given to you",
  },
  muted: {
    defaultMessage: "Muted",
    id: "xHGNTcdO7h",
    description: "Notification setting of a project: hear of nothing",
  },
  nothingFound: {
    defaultMessage: "No project matches your search.",
    id: "tuEWvddrfb",
    description: "Shown in the notification settings when no project name matches the search",
  },
});
