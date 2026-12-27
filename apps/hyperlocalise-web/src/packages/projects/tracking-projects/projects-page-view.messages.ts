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

export const projectsPageViewMessages = defineMessages({
  viewLabel: {
    defaultMessage: "View",
    id: "bsLhx1FaYZ",
    description: "Name of the switch between the list and the table of projects",
  },
  viewList: {
    defaultMessage: "List",
    id: "FxQ2ihim5j",
    description: "Shows the projects as a list",
  },
  viewTable: {
    defaultMessage: "Table",
    id: "VxYklRlT++",
    description: "Shows the projects as a table with the workspace's own fields as columns",
  },
  noProjectsInTable: {
    defaultMessage: "No projects match your search.",
    id: "fHwdAmB8zz",
    description: "Shown in the table of projects when no project is left",
  },
  pinned: {
    defaultMessage: "Pinned",
    id: "PpGEAzc9VV",
    description: "Heading of the projects the person keeps at the top of their list",
  },
  pinFailed: {
    defaultMessage: "Couldn't pin the project",
    id: "GrsUQCmWJT",
    description: "Error when keeping a project at the top of the list fails",
  },
  unpinFailed: {
    defaultMessage: "Couldn't unpin the project",
    id: "30erpovcfI",
    description: "Error when a pinned project can't be put back in its place",
  },
  recentlyOpened: {
    defaultMessage: "Recently opened",
    id: "ra0EyftjV0",
    description: "Heading above the recently opened projects strip",
  },
  saveTemplateFailed: {
    defaultMessage: "Couldn't save the template.",
    id: "snmIqSC5Jq",
    description: "Error when saving a project as a template fails",
  },
  templateSaved: {
    defaultMessage: "Template saved",
    id: "D7cAGsgkka",
    description:
      "Shown for two seconds in a project's row after it was saved as a template. Keep it short: there is little room on a phone.",
  },
  createProjectFailed: {
    defaultMessage: "Couldn't create the project",
    id: "Si0nh1N/h+",
    description: "Fallback error when creating a project fails",
  },
  updateProjectFailed: {
    defaultMessage: "Couldn't update the project",
    id: "KHkLi+AMqz",
    description: "Fallback error when updating a project fails",
  },
  projectCreated: {
    defaultMessage: "Project created",
    id: "Us7/RzqK7P",
    description:
      "Toast after a project is created while a search or a filter hides it from the list",
  },
  projectCopied: {
    defaultMessage: "Project copied",
    id: "h3fBfBykKg",
    description:
      "Toast after a new project was made with another project's settings while a search or a filter hides it from the list",
  },
  copyProjectFailed: {
    defaultMessage: "Couldn't copy the project.",
    id: "drRnCaaZtu",
    description: "Fallback error when copying a project fails",
  },
  copyProjectTitle: {
    defaultMessage: "Copy project",
    id: "JOPSegtNxE",
    description: "Title of the dialog that copies a project",
  },
  copyProjectDescription: {
    defaultMessage:
      "The new project gets the settings, translation memories and glossaries of {projectName}. Files, translations, jobs and connections are not copied.",
    id: "/dBYn6k0bq",
    description: "Description of the dialog that copies a project",
  },
  copyProjectName: {
    defaultMessage: "{projectName} (copy)",
    id: "33/qw/V6ar",
    description: "Name suggested for the copy of a project",
  },
  editProjectTitle: {
    defaultMessage: "Edit project",
    id: "lySN7MFYwz",
    description: "Title of the edit project dialog",
  },
  createProjectTitle: {
    defaultMessage: "Create project",
    id: "DFNppqOCak",
    description: "Title of the create project dialog",
  },
  editProjectDescription: {
    defaultMessage: "Update the metadata stored with this project.",
    id: "GeD3IIa8Fg",
    description: "Description of the edit project dialog",
  },
  createProjectDescription: {
    defaultMessage: "Add a project to track localization work and shared translation guidance.",
    id: "5nqOLfQ5J8",
    description: "Description of the create project dialog",
  },
  tmsFallbackName: {
    defaultMessage: "TMS",
    id: "aKIe8yWjB3",
    description: "Fallback label when no TMS provider name is available",
  },
  createNativeProject: {
    defaultMessage: "Create native project",
    id: "zKYGdX/fFA",
    description: "Secondary button to create a Hyperlocalise-native project",
  },
  createProject: {
    defaultMessage: "Create project",
    id: "mjXFArSK6C",
    description: "Primary button to create a project",
  },
  tmsProjectsTitle: {
    defaultMessage: "{providerName} projects",
    id: "c3ROZAXotz",
    description: "Section title for live TMS provider projects",
  },
  tmsProjectsDescription: {
    defaultMessage:
      "Live projects fetched from your connected TMS provider, ordered by recent activity.",
    id: "prJEYrujJH",
    description: "Section description for live TMS provider projects",
  },
  hyperlocaliseProjectsTitle: {
    defaultMessage: "Hyperlocalise projects",
    id: "JRvnN6Kkq8",
    description: "Section title for native Hyperlocalise projects",
  },
  hyperlocaliseProjectsDescription: {
    defaultMessage: "Projects created and managed in this workspace.",
    id: "BHCGhKF/Fb",
    description: "Section description for native Hyperlocalise projects",
  },
  connectTmsTitle: {
    defaultMessage: "TMS projects",
    id: "jNNp9OLKEA",
    description: "Section title prompting the user to connect a TMS provider",
  },
  connectTmsDescription: {
    defaultMessage: "Connect a TMS provider to browse live provider projects here.",
    id: "oU0PK0wDMT",
    description: "Section description prompting the user to connect a TMS provider",
  },
  connectProvider: {
    defaultMessage: "Connect a provider",
    id: "hfzLE9ZrP4",
    description: "Button linking to integrations to connect a TMS provider",
  },
  pageTitle: {
    defaultMessage: "Projects",
    id: "WE7a6RlfNZ",
    description: "Projects page heading",
  },
  searchLabel: {
    defaultMessage: "Search",
    id: "M09MwVsnwY",
    description: "Label for the projects search field",
  },
  searchPlaceholder: {
    defaultMessage: "Search projects…",
    id: "OUDcVk0AHJ",
    description: "Placeholder for the projects search field",
  },
  otherProjects: {
    defaultMessage: "Other projects",
    id: "4q1oDhTCiQ",
    description: "Heading of the projects that are not pinned, below the pinned ones",
  },
  filterAll: {
    defaultMessage: "All",
    id: "F25y8G/ydQ",
    description: "Tab to show all project sources",
  },
  filterHyperlocalise: {
    defaultMessage: "Hyperlocalise",
    id: "b/Vd04dNDW",
    description: "Tab to show only Hyperlocalise-native projects",
  },
  noSearchResults: {
    defaultMessage: "No projects match your search. <clear>Clear search</clear>",
    id: "2/tGcgvmb8",
    description: "Empty state when the project search returns no results, with clear action",
  },
});
