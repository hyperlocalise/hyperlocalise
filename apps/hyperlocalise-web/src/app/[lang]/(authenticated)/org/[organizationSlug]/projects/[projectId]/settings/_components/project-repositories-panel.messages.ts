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
"use client";

import { defineMessages } from "react-intl";

export const projectRepositoriesPanelMessages = defineMessages({
  title: {
    defaultMessage: "Code repositories",
    id: "uRjXIQO0hY",
    description: "Heading of the project settings section that links code repositories",
  },
  description: {
    defaultMessage:
      "Repositories where this project's strings are used. String Context and chat search them in this order.",
    id: "3pLB1R1klv",
    description: "Description of the code repositories settings section",
  },
  addRepository: {
    defaultMessage: "Add repository",
    id: "fbUmmA4qqW",
    description: "Button that opens the picker to link a code repository to the project",
  },
  searchRepositories: {
    defaultMessage: "Search repositories",
    id: "EPAz92zH9i",
    description: "Placeholder of the search box in the repository picker",
  },
  repositoriesUnavailable: {
    defaultMessage:
      "Repositories couldn't be loaded. Check your GitHub, GitLab or Bitbucket connection.",
    id: "nqfLsE5dAN",
    description: "Repository picker message when connected repositories failed to load",
  },
  noMoreRepositories: {
    defaultMessage: "No other connected repositories",
    id: "JxOTRn1rJN",
    description: "Repository picker message when every connected repository is already linked",
  },
  loadFailed: {
    defaultMessage: "Code repositories couldn't be loaded.",
    id: "Zih4JSsZQU",
    description: "Error shown when the project's code repositories failed to load",
  },
  saveFailed: {
    defaultMessage: "Code repositories couldn't be saved.",
    id: "/LDSK/IFaK",
    description: "Error toast when saving the project's code repositories failed",
  },
  saved: {
    defaultMessage: "Code repositories saved",
    id: "p8kpoQg2mL",
    description: "Toast after the project's code repositories were saved",
  },
  emptyTitle: {
    defaultMessage: "No repositories linked yet",
    id: "IPjG9EWFvQ",
    description: "Title of the empty state of the code repositories section",
  },
  emptyWorkspaceFallback: {
    defaultMessage:
      "Until you add one, String Context searches the workspace's {count, plural, one {enabled GitHub repository} other {# enabled GitHub repositories}}: {repositories}.",
    id: "R1p2hUOFJQ",
    description:
      "Empty state text naming the workspace GitHub repositories used when the project links none",
  },
  emptyNoFallback: {
    defaultMessage:
      "Add the repositories that use this project's strings so translators get context on where each string appears.",
    id: "LSQbs4v00E",
    description:
      "Empty state text when the project links no repositories and the workspace has none enabled",
  },
  searchedFirst: {
    defaultMessage: "Searched first",
    id: "nHrUiStp91",
    description: "Badge on the repository String Context searches first",
  },
  moveUp: {
    defaultMessage: "Move {repository} up",
    id: "jPVRXcJx1z",
    description:
      "Accessible label of the button that moves a repository earlier in the search order",
  },
  moveDown: {
    defaultMessage: "Move {repository} down",
    id: "DK6hsvFzB3",
    description: "Accessible label of the button that moves a repository later in the search order",
  },
  remove: {
    defaultMessage: "Remove {repository}",
    id: "a9e5v/ly+w",
    description: "Accessible label of the button that unlinks a repository from the project",
  },
  labelPlaceholder: {
    defaultMessage: "Label, e.g. iOS",
    id: "chX0jXZR01",
    description: "Placeholder of the short name field of a linked repository",
  },
  labelAria: {
    defaultMessage: "Label for {repository}",
    id: "wAJ6LJLl98",
    description: "Accessible label of the short name field of a linked repository",
  },
  pathHintPlaceholder: {
    defaultMessage: "Files searched here first, e.g. ios/**, *.strings",
    id: "+v0qWp+3IF",
    description: "Placeholder of the path pattern field of a linked repository",
  },
  pathHintAria: {
    defaultMessage: "File patterns for {repository}",
    id: "K4uHyf08n7",
    description: "Accessible label of the path pattern field of a linked repository",
  },
  orderHelp: {
    defaultMessage:
      "Each lookup searches up to three repositories: those whose file patterns match the string's file first, then the rest in this order.",
    id: "Run0L9Gk24",
    description: "Help text under the list of linked repositories explaining search order",
  },
  discard: {
    defaultMessage: "Discard",
    id: "UX7eNcsoui",
    description: "Button that discards unsaved repository changes",
  },
  save: {
    defaultMessage: "Save repositories",
    id: "9ecsIPjr69",
    description: "Button that saves the project's code repositories",
  },
});
