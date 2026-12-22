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

export const releasesOverviewMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Releases",
    id: "/6PHq0TbLM",
    description: "Heading of the project Releases page",
  },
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
  scopeProject: {
    defaultMessage: "This project",
    id: "j8WyejJVaR",
    description: "Badge on a Releases page tab whose data belongs only to the current project",
  },
  scopeWorkspace: {
    defaultMessage: "Workspace",
    id: "9DkOumVWz0",
    description:
      "Badge on a Releases page tab whose data is shared by every project in the workspace",
  },
  workspaceScopeNote: {
    defaultMessage:
      "Experiments, audiences and flags are shared by every project in this workspace. Changes here affect all of them.",
    id: "/t4cY2svgt",
    description: "Note on the Releases page explaining that Hyperlab resources are workspace-wide",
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
  accessDeniedTitle: {
    defaultMessage: "You don't have access to this section",
    id: "C5CqwORM0c",
    description: "Title shown on a Releases page section the member is not allowed to view",
  },
  accessDeniedDescription: {
    defaultMessage: "Ask a workspace admin for access.",
    id: "y0nE7U3AQm",
    description: "Description shown on a Releases page section the member is not allowed to view",
  },
  featureDisabledTitle: {
    defaultMessage: "Hyperlab is not turned on for this workspace",
    id: "TbLWJuzW3b",
    description: "Title shown on Releases page Hyperlab tabs when the feature is off",
  },
  featureDisabledDescription: {
    defaultMessage:
      "Experiments, audiences and flags come with Hyperlab. Learn what it does and how to turn it on.",
    id: "jekXQnxGcw",
    description: "Description shown on Releases page Hyperlab tabs when the feature is off",
  },
  learnMore: {
    defaultMessage: "Learn about Hyperlab",
    id: "MdL8x2L4p0",
    description: "Link from a Releases page tab to the Hyperlab introduction",
  },
  loadError: {
    defaultMessage: "We couldn't load this section.",
    id: "3ehAN/aCWv",
    description: "Error title for a Releases page section that failed to load",
  },
  loadErrorDescription: {
    defaultMessage: "Your current releases are not affected. Try again.",
    id: "dP+XQub+5g",
    description: "Error description for a Releases page section that failed to load",
  },
  retry: {
    defaultMessage: "Try again",
    id: "PnCg3NLRjK",
    description: "Button that reloads a Releases page section after an error",
  },
  noMatchesTitle: {
    defaultMessage: "No matches",
    id: "PfIJy2GQOf",
    description: "Title shown when the Releases page filters match nothing",
  },
  noMatchesDescription: {
    defaultMessage: "Try another search or clear the filters.",
    id: "MX0G4+cLo3",
    description: "Description shown when the Releases page filters match nothing",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "ffklsD9zc7",
    description: "Button that resets the filters on the Releases page",
  },
  paginationLabel: {
    defaultMessage: "Pagination",
    id: "o3p71/uZL5",
    description: "Accessible label for the Releases page pagination controls",
  },
  paginationSummary: {
    defaultMessage: "{start}–{end} of {total}",
    id: "e1B3gUK8Pv",
    description: "Range of rows shown on the current page of a Releases page table",
  },
  previousPage: {
    defaultMessage: "Previous page",
    id: "2ZgeAgNXl3",
    description: "Button that shows the previous page of a Releases page table",
  },
  nextPage: {
    defaultMessage: "Next page",
    id: "TXSylA6G5j",
    description: "Button that shows the next page of a Releases page table",
  },
  searchExperiments: {
    defaultMessage: "Search experiments",
    id: "AeNx1msKO4",
    description: "Accessible label and placeholder for the experiment search on the Releases page",
  },
  columnName: {
    defaultMessage: "Name",
    id: "zwkAllKwci",
    description: "Releases page table column header for a resource name",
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
  activityEmptyTitle: {
    defaultMessage: "No release activity yet",
    id: "DqKaV8mPZn",
    description: "First-use title on the Releases page activity tab",
  },
  activityEmptyDescription: {
    defaultMessage: "Creating, releasing, moving and revoking distributions will show up here.",
    id: "Y3wCvMEa1j",
    description: "First-use guidance on the Releases page activity tab",
  },
  activityCreated: {
    defaultMessage: "{name} was created",
    id: "rmslE3/5oJ",
    description: "Releases activity entry when a distribution was created",
  },
  activityRevoked: {
    defaultMessage: "{name} was revoked",
    id: "rawGR3qzR1",
    description: "Releases activity entry when a distribution was revoked",
  },
  activityMoved: {
    defaultMessage: "{name} moved to another destination",
    id: "jBI6kw4nRd",
    description: "Releases activity entry when a distribution moved to another destination",
  },
  activityRotated: {
    defaultMessage: "The hash of {name} was rotated",
    id: "ljoXkGCA2x",
    description: "Releases activity entry when a distribution's public hash was rotated",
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
});
