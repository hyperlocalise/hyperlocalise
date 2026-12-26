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
    defaultMessage: "Where String Context and chat look for this project's strings.",
    id: "rdGwLrYo85",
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
      "Couldn't load repositories. Check your GitHub, GitLab or Bitbucket connection.",
    id: "XAzjRR3Siq",
    description: "Repository picker message when connected repositories failed to load",
  },
  noMoreRepositories: {
    defaultMessage: "No other connected repositories",
    id: "JxOTRn1rJN",
    description: "Repository picker message when every connected repository is already linked",
  },
  loadFailed: {
    defaultMessage: "Couldn't load code repositories.",
    id: "cEN/PMAilQ",
    description: "Error shown when the project's code repositories failed to load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save code repositories.",
    id: "Bi7IG3drE/",
    description: "Error toast when saving the project's code repositories failed",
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
  atLimit: {
    defaultMessage: "A project can have up to {max} repositories. Remove one to add another.",
    id: "RnavOK0lWt",
    description: "Says why no more code repositories can be added to a project",
  },
  managerOnly: {
    defaultMessage: "Ask an admin or localization manager to change these repositories.",
    id: "733Q0WF2Ex",
    description:
      "Follows 'View only.' above a project's code repositories, for people who can't change them",
  },
  orderHelp: {
    defaultMessage:
      "Each search covers up to three: matching file patterns first, then this order.",
    id: "mZ8QdnmF7r",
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
