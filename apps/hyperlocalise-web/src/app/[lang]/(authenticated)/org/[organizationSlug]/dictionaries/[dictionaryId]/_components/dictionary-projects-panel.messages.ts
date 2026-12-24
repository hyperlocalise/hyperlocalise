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

export const dictionaryProjectsPanelMessages = defineMessages({
  title: {
    defaultMessage: "Used in projects",
    id: "ofy6jo9qZ2",
    description: "Heading of the projects a dictionary is assigned to",
  },
  help: {
    defaultMessage: "Spellcheck accepts these words in the projects listed here.",
    id: "Yz0XIZnv0D",
    description: "Help under the Used in projects heading",
  },
  priority: {
    defaultMessage: "Priority {rank} of {count}",
    id: "+VeKqpCwEP",
    description: "Where this dictionary comes in a project's list of dictionaries",
  },
  priorityHelp: {
    defaultMessage:
      "Priority sets which dictionary gets words added from the editor. Change the order in each project's settings.",
    id: "uC1mGu0BoW",
    description: "Explains dictionary priority under the project list",
  },
  empty: {
    defaultMessage: "Not used in any project yet.",
    id: "RDmD3SdCP9",
    description: "Shown when a dictionary is not assigned to any project",
  },
  loadFailed: {
    defaultMessage: "Couldn't load assigned projects.",
    id: "5RQFoH2exR",
    description:
      "Shown instead of the projects a dictionary is assigned to when they failed to load",
  },
  assignableLoadFailed: {
    defaultMessage: "Couldn't load the projects you can assign.",
    id: "wcQy9m9wkp",
    description:
      "Shown instead of the Assign project button when the workspace's projects failed to load",
  },
  assignableLoading: {
    defaultMessage: "Loading projects…",
    id: "sSLj6mw+AL",
    description: "Shown in the assign menu while the projects load",
  },
  noProjects: {
    defaultMessage: "No projects yet",
    id: "pOZnb11dIj",
    description: "Assign menu title when the workspace has no projects",
  },
  remove: {
    defaultMessage: "Remove from {name}",
    id: "4/M9+HLGL7",
    description: "Accessible label of the button that removes the dictionary from a project",
  },
  assign: {
    defaultMessage: "Assign project",
    id: "+rFv7Mo3Qo",
    description: "Opens the menu of projects to assign the dictionary to",
  },
  search: {
    defaultMessage: "Search projects",
    id: "q+0qdxnD9Q",
    description: "Placeholder of the project search in the assign menu",
  },
  localeCount: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "VyPFml4OXe",
    description: "How many locales a project has, in the assign menu",
  },
  noMatch: {
    defaultMessage: "No project matches.",
    id: "GfobsRU26Q",
    description: "Assign menu empty state when the search finds nothing",
  },
  noOtherProjects: {
    defaultMessage: "No other projects",
    id: "LZt0ZbyLDr",
    description: "Assign menu empty state when every project already uses the dictionary",
  },
  noOtherProjectsHelp: {
    defaultMessage: "Every project in this workspace already uses this dictionary.",
    id: "ZIhrjZUNQ9",
    description: "Explains the No other projects state",
  },
  noProjectsHelp: {
    defaultMessage: "This workspace has no projects yet.",
    id: "9HkEpNEgPW",
    description: "Assign menu empty state when the workspace has no projects",
  },
  createProject: {
    defaultMessage: "Create project",
    id: "3z0ajTtLUN",
    description: "Link to the Projects page from the assign menu",
  },
  confirmTitle: {
    defaultMessage: "Remove from {name}?",
    id: "GPtA6wyRi1",
    description: "Title of the dialog that confirms removing a dictionary from a project",
  },
  confirmDescription: {
    defaultMessage:
      "Spellcheck in {project} will start flagging the {count, plural, one {# word} other {# words}} in {dictionary} again. The dictionary and its words are kept, and you can assign it again anytime.",
    id: "LNERXPigsj",
    description: "Explains what removing a dictionary from a project does",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "iKgGOUeSsY",
    description: "Keeps the dictionary in the project",
  },
  confirm: {
    defaultMessage: "Remove from project",
    id: "Kj1Ezpx4YR",
    description: "Removes the dictionary from the project",
  },
});
