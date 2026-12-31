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

export const releasesOverviewMessages = defineMessages({
  tabsLabel: {
    defaultMessage: "Release sections",
    id: "G3zq26gr15",
    description: "Accessible label for the tab list on the project Releases page",
  },
  tabDistributions: {
    defaultMessage: "Distributions",
    id: "rsCDcbgMbQ",
    description: "Releases page tab for this project's CDN distributions",
  },
  tabExperiments: {
    defaultMessage: "Experiments",
    id: "Bx5bih4XJA",
    description: "Releases page tab for workspace Hyperlab experiments",
  },
  tabAudiences: {
    defaultMessage: "Audiences",
    id: "oPkMHLmwyn",
    description: "Releases page tab for workspace Hyperlab audiences",
  },
  tabFlags: {
    defaultMessage: "Flags",
    id: "bIDkrUPUAk",
    description: "Releases page tab for workspace Hyperlab flags",
  },
  tabActivity: {
    defaultMessage: "Activity",
    id: "JzIaBL68SG",
    description: "Releases page tab for this project's release activity",
  },
  openInHyperlab: {
    defaultMessage: "Open in Hyperlab",
    id: "AmJC0QayOF",
    description: "Link from the Releases page to the workspace Hyperlab page for the same resource",
  },
  unsupportedTitle: {
    defaultMessage: "Releases are available for native projects",
    id: "2qVyF8f+mR",
    description: "Title shown on the Releases page of a project synced from an external TMS",
  },
  unsupportedDescription: {
    defaultMessage:
      "This project is managed in an external TMS, so its translations are delivered from there. Shared experiments, audiences and flags are still available in Hyperlab.",
    id: "tS6P7M9Gjj",
    description: "Explanation shown on the Releases page of a project synced from an external TMS",
  },
  searchExperiments: {
    defaultMessage: "Search experiments",
    id: "AeNx1msKO4",
    description: "Accessible label and placeholder for the experiment search on the Releases page",
  },
  columnKind: {
    defaultMessage: "Type",
    id: "LKiYvE4A0g",
    description: "Releases page table column header for the resource type",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "X0+nXcnkXe",
    description: "Releases page experiments table column header for the status",
  },
  columnRollout: {
    defaultMessage: "Rollout",
    id: "vLnJFwS5ef",
    description: "Releases page experiments table column header for the rollout percentage",
  },
  columnUpdated: {
    defaultMessage: "Updated",
    id: "j+YgWi2E24",
    description: "Releases page table column header for the last update time",
  },
  rolloutValue: {
    defaultMessage: "{value}%",
    id: "U3+gkc/N5d",
    description: "Rollout percentage of an experiment on the Releases page",
  },
  experimentKindToggle: {
    defaultMessage: "Toggle",
    id: "J5DqYBMwem",
    description: "Type of a Hyperlab experiment that turns a change on or off",
  },
  experimentKindAb: {
    defaultMessage: "A/B test",
    id: "5iz52ViP4a",
    description: "Type of a Hyperlab experiment that compares variants",
  },
  experimentsEmptyTitle: {
    defaultMessage: "No experiments yet",
    id: "CL1H4bdMB9",
    description: "First-use title on the Releases page experiments tab",
  },
  experimentsEmptyDescription: {
    defaultMessage:
      "Run an experiment to compare translations or roll out a release to part of your audience.",
    id: "VVdz7flnbh",
    description: "First-use guidance on the Releases page experiments tab",
  },
  createInHyperlab: {
    defaultMessage: "Create in Hyperlab",
    id: "P5SCdVgODD",
    description: "Button on an empty Releases page tab that opens Hyperlab to create a resource",
  },
  experimentScopeLabel: {
    defaultMessage: "Show experiments of",
    id: "kO58YkAGgC",
    description: "Label of the select that limits experiments to this project",
  },
  experimentScopeProject: {
    defaultMessage: "This project",
    id: "1CHaHb6Qd8",
    description: "Option: experiments whose versions link one of this project's distributions",
  },
  experimentScopeWorkspace: {
    defaultMessage: "All workspace experiments",
    id: "oHrGHHIO+U",
    description: "Option: every experiment in the workspace, flag-only ones included",
  },
  usesThisProject: {
    defaultMessage: "Uses this project",
    id: "7+25/5YnOb",
    description: "Badge on an experiment that delivers strings from the current project",
  },
  experimentSpansProjects: {
    defaultMessage: "Uses distributions from {count, plural, one {# project} other {# projects}}",
    id: "6RmG3MUeGs",
    description: "Note under an experiment whose versions use distributions of several projects",
  },
  projectExperimentsEmptyTitle: {
    defaultMessage: "No experiments use this project yet",
    id: "oN33mIBNn4",
    description:
      "Title on the Releases page when the workspace has experiments but none use this project's distributions",
  },
  projectExperimentsEmptyDescription: {
    defaultMessage:
      "An experiment shows here when one of its versions uses a distribution from this project. Experiments that only use flags are under all workspace experiments.",
    id: "oDVXaTtFgA",
    description:
      "Explains on the Releases page which experiments belong to a project, when there are none",
  },
  showWorkspaceExperiments: {
    defaultMessage: "Show all workspace experiments",
    id: "pZV2prEBX4",
    description: "Button that shows every experiment in the workspace instead of this project's",
  },
  viewCount: {
    defaultMessage: "{view} {count, number}",
    id: "R5hj5U4N31",
    description:
      'Name of a list on the Releases page, with how many things it has, such as "Flags 6"',
  },
  experimentsNote: {
    defaultMessage: "Experiments belong to the whole workspace. Change them in Hyperlab.",
    id: "Rb+YdrZYyv",
    description: "Note above the experiments on a project's Releases page",
  },
  audiencesNote: {
    defaultMessage:
      "Audiences belong to the whole workspace. A change here reaches every project that uses them.",
    id: "JCOg2aeRd2",
    description: "Note above the audiences on a project's Releases page",
  },
  flagsNote: {
    defaultMessage:
      "Flags belong to the whole workspace. A change here reaches every project that uses them.",
    id: "j+15mL0MxU",
    description: "Note above the flags on a project's Releases page",
  },
  columnExperiment: {
    defaultMessage: "Experiment",
    id: "qiHDKYN9fp",
    description: "Releases page table column header for the name of an experiment",
  },
  experimentsTableLabel: {
    defaultMessage: "Experiments",
    id: "EysCBbJxlZ",
    description: "Accessible name of the table of experiments on the Releases page",
  },
});
