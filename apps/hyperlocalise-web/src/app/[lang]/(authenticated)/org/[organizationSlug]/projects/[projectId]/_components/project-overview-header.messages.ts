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

export const projectOverviewHeaderMessages = defineMessages({
  fallbackTitle: {
    defaultMessage: "Project overview",
    id: "a3gtVC//GL",
    description: "Project overview heading when the project failed to load",
  },
  fallbackName: {
    defaultMessage: "Project",
    id: "n8PLdD7hTN",
    description: "Project overview heading before the project name loads",
  },
  mobileTitle: {
    defaultMessage: "Project overview",
    id: "xek3M2UFlF",
    description: "Title of the compact project overview bar on narrow screens",
  },
  actions: {
    defaultMessage: "Actions",
    id: "PhIaF/Hc5i",
    description: "Opens the project actions sheet on narrow screens",
  },
  projectActions: {
    defaultMessage: "Project actions",
    id: "uCX8Xs4fFp",
    description: "Heading of the project actions sheet",
  },
  loadingProject: {
    defaultMessage: "Loading project…",
    id: "Chqz3Hok+l",
    description: "Shown under the project overview heading while the project loads",
  },
  loadError: {
    defaultMessage: "Couldn't load this project.",
    id: "eQz/4PxOgl",
    description: "Shown when project details fail to load",
  },
  retry: {
    defaultMessage: "Reload project",
    id: "sEhzQ8Q1Ag",
    description: "Retries loading the project",
  },
  localeRoute: {
    defaultMessage: "{source} → {count, plural, one {# language} other {# languages}}",
    id: "99aRkWlWO3",
    description: "Source language and number of target languages under the project name",
  },
  noSourceLanguage: {
    defaultMessage: "No source language",
    id: "mLRK9k89YD",
    description:
      "Read by screen readers for the dash that stands where a project has no source language",
  },
  sourceOnly: {
    defaultMessage: "Source · {source}",
    id: "jrUyxeIa8D",
    description: "Source language of a new project that has no target languages yet",
  },
  noFilesYet: {
    defaultMessage: "No files yet",
    id: "ITtQhWheUJ",
    description: "Shown under a new project's name before any source file is imported",
  },
  synced: {
    defaultMessage: "Synced {when}",
    id: "0ua3I7Xtlb",
    description: "When the project last synced, such as 'Synced 12m ago'",
  },
  lastSynced: {
    defaultMessage: "Last synced {when}",
    id: "A+790dJ4mU",
    description: "When a project whose latest sync failed last synced successfully",
  },
  switchBranchLabel: {
    defaultMessage: "Branch: {branch}. Switch branch",
    id: "X1s2wjZj2S",
    description: "Accessible label of the branch switcher under the project name",
  },
  searchBranches: {
    defaultMessage: "Search branches",
    id: "WRCsbNcMMg",
    description: "Search field in the branch switcher",
  },
  currentBranch: {
    defaultMessage: "Current",
    id: "SA6DyyTp8U",
    description: "Marks the branch the overview shows",
  },
  switchBranch: {
    defaultMessage: "Switch",
    id: "Dy45KokObx",
    description: "Hint on another branch in the branch switcher",
  },
  noBranches: {
    defaultMessage: "No branches match.",
    id: "J3LmU8Q7x4",
    description: "Shown when the branch search matches nothing",
  },
  manageBranches: {
    defaultMessage: "Manage branches",
    id: "GKmxtw/9ZC",
    description: "Link from the branch switcher to the branches page",
  },
  switchBranchItem: {
    defaultMessage: "Switch branch",
    id: "piijxz9wJR",
    description: "Project action that opens the branch switcher",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "kU7MzSSY2r",
    description: "Opens the project's content editor",
  },
  viewStrings: {
    defaultMessage: "View strings",
    id: "djAnhyblCY",
    description: "Opens the project's strings read-only",
  },
  viewFiles: {
    defaultMessage: "View files",
    id: "KUI+ktcoDC",
    description: "Opens the project's files",
  },
  createJob: {
    defaultMessage: "Create job",
    id: "HXjWr7cWRg",
    description: "Opens the create job dialog",
  },
  projectSettings: {
    defaultMessage: "Project settings",
    id: "+/AcJY7tZS",
    description: "Opens project settings",
  },
  viewOnlyHint: {
    defaultMessage: "Ask an admin for edit access to start jobs.",
    id: "QPmhp+10f6",
    description:
      "Follows 'View only.' under a project's title, for people who can look but not change it",
  },
});
