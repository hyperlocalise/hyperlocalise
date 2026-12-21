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
  searchAudiences: {
    defaultMessage: "Search audiences",
    id: "Gb/Tg00YMb",
    description: "Accessible label and placeholder for the audience search on the Releases page",
  },
  searchFlags: {
    defaultMessage: "Search flags",
    id: "wnL58but8R",
    description: "Accessible label and placeholder for the flag search on the Releases page",
  },
  columnName: {
    defaultMessage: "Name",
    id: "zwkAllKwci",
    description: "Releases page table column header for a resource name",
  },
  columnKey: {
    defaultMessage: "Key",
    id: "oBVTRQfle4",
    description: "Releases page flags table column header for the flag key",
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
  columnDescription: {
    defaultMessage: "Description",
    id: "ugAz6KPh0v",
    description: "Releases page table column header for a resource description",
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
  flagKindExperiment: {
    defaultMessage: "Experiment",
    id: "O/syZLjV1P",
    description: "Type of a Hyperlab flag driven by an experiment",
  },
  flagKindConfig: {
    defaultMessage: "Config",
    id: "rwhToDVTZO",
    description: "Type of a Hyperlab flag that holds a configuration value",
  },
  noDescription: {
    defaultMessage: "No description",
    id: "79oyMz9IKX",
    description: "Placeholder in the Releases page tables when a resource has no description",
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
  audiencesEmptyTitle: {
    defaultMessage: "No audiences yet",
    id: "8HujfpvNIB",
    description: "First-use title on the Releases page audiences tab",
  },
  audiencesEmptyDescription: {
    defaultMessage: "Create an audience to target experiments at specific locales, apps or users.",
    id: "6bH93nzLzc",
    description: "First-use guidance on the Releases page audiences tab",
  },
  flagsEmptyTitle: {
    defaultMessage: "No flags yet",
    id: "DGDBGJU/FP",
    description: "First-use title on the Releases page flags tab",
  },
  flagsEmptyDescription: {
    defaultMessage: "Flags let your apps read experiment variants and configuration values.",
    id: "3wpTxsn+1l",
    description: "First-use guidance on the Releases page flags tab",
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
  activityLatestOnly: {
    defaultMessage:
      "Shows when each distribution was created, last released, moved, rotated and revoked.",
    id: "pDWsLzy2hH",
    description: "Note on the Releases page activity tab about which events are listed",
  },
  activityCreated: {
    defaultMessage: "{name} was created",
    id: "rmslE3/5oJ",
    description: "Releases activity entry when a distribution was created",
  },
  activityReleased: {
    defaultMessage: "{name} was released",
    id: "gz2qw+/DqV",
    description: "Releases activity entry when a distribution was released",
  },
  activityReleaseFailed: {
    defaultMessage: "A release of {name} failed",
    id: "SiUdS+TxKf",
    description: "Releases activity entry when a distribution release failed",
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
});
