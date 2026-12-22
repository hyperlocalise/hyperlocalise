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

export const appShellCommandMenuMessages = defineMessages({
  goTo: {
    defaultMessage: "Go to",
    id: "7EQAshI2oj",
    description: "Command menu heading above links to the workspace's pages",
  },
  thisProject: {
    defaultMessage: "This project",
    id: "6KXhcZHfSq",
    description: "Command menu heading above links to pages of the project being viewed",
  },
  thisDomain: {
    defaultMessage: "This domain",
    id: "nDVLZdDPlZ",
    description: "Command menu heading above links to pages of the domain being viewed",
  },
  projects: {
    defaultMessage: "Projects",
    id: "ZI3FLwip1L",
    description: "Command menu heading above projects that match the search",
  },
  preferences: {
    defaultMessage: "Preferences",
    id: "TUZvEjYfzt",
    description: "Command menu heading above commands that change personal settings",
  },
  changeTheme: {
    defaultMessage: "Change theme…",
    id: "hQv6HQdlCv",
    description: "Command menu item that shows the light, dark and system themes",
  },
  theme: {
    defaultMessage: "Theme",
    id: "wh7QaZKZ5j",
    description: "Title of the command menu page that lists color themes",
  },
  themePlaceholder: {
    defaultMessage: "Choose a theme…",
    id: "2Hrupysqbs",
    description: "Search placeholder on the command menu page that lists color themes",
  },
  themeKeywords: {
    defaultMessage: "appearance, dark mode, light mode, color",
    id: "DG92SRK2nP",
    description:
      "Comma-separated words that also find the Change theme command. Translate to words people would type.",
  },
});
