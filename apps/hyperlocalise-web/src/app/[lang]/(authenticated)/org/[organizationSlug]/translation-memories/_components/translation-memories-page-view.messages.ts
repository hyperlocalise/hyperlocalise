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

export const translationMemoriesPageViewMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Translation Memories",
    id: "zHmiYq4Tm1",
    description: "Translation memories page heading",
  },
  memoryCount: {
    defaultMessage: "{count, plural, one {# memory} other {# memories}}",
    id: "hIXJeNB+nI",
    description: "Status label showing how many translation memories exist",
  },
  createMemory: {
    defaultMessage: "Create memory",
    id: "elDbGHn1Tb",
    description: "Button to open the create translation memory dialog",
  },
  importMemory: {
    defaultMessage: "Import file",
    id: "dTSzf7gu5D",
    description:
      "Button to create a translation memory by uploading a TMX, XLIFF, XLSX, or CSV file",
  },
  searchLabel: {
    defaultMessage: "Search",
    id: "3zVs9fHVPp",
    description: "Label for the translation memories search field",
  },
  searchPlaceholder: {
    defaultMessage: "Name, project, or external ID...",
    id: "xYeE5w8BlW",
    description: "Placeholder for the translation memories search field",
  },
  nativeSectionTitle: {
    defaultMessage: "Hyperlocalise",
    id: "Vd8rri53Cw",
    description: "Heading for workspace translation memories",
  },
  nativeEmptyTitle: {
    defaultMessage: "No Hyperlocalise memories",
    id: "JnkMlPrbgO",
    description: "Empty state title for workspace translation memories",
  },
  externalEmptyTitle: {
    defaultMessage: "No {provider} memories",
    id: "3F7R48zqwN",
    description: "Empty state title for provider translation memories",
  },
  nativeEmptyDescription: {
    defaultMessage:
      "Hyperlocalise memories created here stay available to every project you attach.",
    id: "pj3dDbWu7o",
    description: "Empty state description for workspace translation memories",
  },
  sourceLabel: {
    defaultMessage: "Source",
    id: "/AcaMGSbw2",
    description: "Label for the translation memory source filter",
  },
  sourceAll: {
    defaultMessage: "All sources",
    id: "WWNLOhw0a6",
    description: "Source filter option for all translation memory sources",
  },
  sourceNative: {
    defaultMessage: "Workspace",
    id: "gUb6PUVMK5",
    description: "Source filter option for workspace-native translation memories",
  },
  sourceExternalTms: {
    defaultMessage: "Provider",
    id: "pT9uAzxhrd",
    description: "Source filter option for provider translation memories",
  },
  projectLabel: {
    defaultMessage: "Project",
    id: "/R/xwR7ZOR",
    description: "Label for the translation memory project filter",
  },
  projectAll: {
    defaultMessage: "All projects",
    id: "/X++ueXvVD",
    description: "Project filter option for all translation memories",
  },
  providerLabel: {
    defaultMessage: "Provider",
    id: "1GUuDck/5O",
    description: "Label for the translation memory provider filter",
  },
  providerAll: {
    defaultMessage: "All providers",
    id: "LhocbJWKLx",
    description: "Provider filter option for all TMS providers",
  },
  syncLabel: {
    defaultMessage: "Sync",
    id: "7lRnvA2tB9",
    description: "Label for the translation memory sync state filter",
  },
  syncAll: {
    defaultMessage: "All sync states",
    id: "SSDdQ9eeIj",
    description: "Sync filter option for all sync states",
  },
  syncSynced: {
    defaultMessage: "Synced",
    id: "qijGtvJg5o",
    description: "Sync filter option for synced translation memories",
  },
  syncStale: {
    defaultMessage: "Stale",
    id: "6QWIzhr7Co",
    description: "Sync filter option for stale translation memories",
  },
  syncSyncing: {
    defaultMessage: "Syncing",
    id: "VK45xdmq69",
    description: "Sync filter option for translation memories currently syncing",
  },
  syncError: {
    defaultMessage: "Sync error",
    id: "TKS/jcVkYV",
    description: "Sync filter option for translation memories with sync errors",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "pWWasO8LM0",
    description: "Button to reset translation memory list filters",
  },
  noFilterMatches: {
    defaultMessage: "No translation memories match your filters. <clear>Clear filters</clear>",
    id: "NanjjZ6X+o",
    description: "Empty filter state for translation memories, with a clear-filters action",
  },
  groupNoFilterMatches: {
    defaultMessage: "No translation memories in this group match your filters.",
    id: "wtCncBTW+a",
    description:
      "Translation memory table group state when filters hide every memory in that group",
  },
  chooseTmsProjectTitle: {
    defaultMessage: "Choose a TMS project",
    id: "P1Kmf2k4/K",
    description: "Title prompting the user to select a TMS project for live memories",
  },
  chooseTmsProjectDescription: {
    defaultMessage:
      "Select a project above to load live translation memories from your connected provider.",
    id: "6E7bAH/1Ep",
    description: "Description prompting the user to select a TMS project for live memories",
  },
  emptyTitle: {
    defaultMessage: "No translation memories yet",
    id: "zQR9HH34IW",
    description: "Empty state title when the workspace has no translation memories",
  },
  emptyTitleConnectProvider: {
    defaultMessage: "Connect a TMS provider",
    id: "kYuCdnk20K",
    description: "Empty state title when no TMS provider is connected",
  },
  emptyDescriptionCreate: {
    defaultMessage:
      "Create a workspace memory, upload a TMX, XLIFF, XLSX, or CSV file, then assign it to the projects that should use it.",
    id: "mqyHWf8x9m",
    description: "Empty state description when the user can create translation memories",
  },
  emptyStepCreate: {
    defaultMessage: "Create or import",
    id: "fyA09irbo0",
    description: "First translation memory onboarding step",
  },
  emptyStepCreateHint: {
    defaultMessage: "Start with an empty memory or bring in a TMX, XLIFF, XLSX, or CSV export.",
    id: "X8QPn33JB7",
    description: "How to create the first translation memory",
  },
  emptyStepAssign: {
    defaultMessage: "Assign projects",
    id: "K3E66z966D",
    description: "Second translation memory onboarding step",
  },
  emptyStepAssignHint: {
    defaultMessage: "Choose which projects can use this shared translation data.",
    id: "hwMtDyVL9s",
    description: "How to use a translation memory in projects",
  },
  emptyStepMaintain: {
    defaultMessage: "Review and clean up",
    id: "7KXkljwkZn",
    description: "Third translation memory onboarding step",
  },
  emptyStepMaintainHint: {
    defaultMessage: "Search entries, filter by locale or status, and remove outdated matches.",
    id: "tEm/CL8qqn",
    description: "How to maintain a translation memory",
  },
  emptyDescriptionWithProvider: {
    defaultMessage:
      "{provider} translation memories appear here after sync. Connect or resync from Integrations if you expected to see one.",
    id: "CkyeuxhCTF",
    description: "Empty state description when a TMS provider is connected but no memories exist",
  },
  emptyDescriptionWithoutProvider: {
    defaultMessage:
      "Connect Crowdin, Phrase, Smartling, or Lokalise from Integrations to sync translation memories into this workspace.",
    id: "w+rjynq1UP",
    description: "Empty state description when no TMS provider is connected",
  },
  paginationSummary: {
    defaultMessage: "Showing {pageStart}–{pageEnd} of {memoryTotal} translation memories",
    id: "CHjEMV0nUm",
    description: "Pagination summary for the translation memories list",
  },
  paginationPage: {
    defaultMessage: "Page {page} of {totalPages}",
    id: "KoWP5ExqQO",
    description: "Current page indicator for the translation memories list",
  },
  previousPage: {
    defaultMessage: "Previous",
    id: "v2L2WwyVJn",
    description: "Button to go to the previous page of translation memories",
  },
  nextPage: {
    defaultMessage: "Next",
    id: "Vs00Rn62Ft",
    description: "Button to go to the next page of translation memories",
  },
  createDialogTitle: {
    defaultMessage: "Create translation memory",
    id: "xmtAgPTe6t",
    description: "Title of the create translation memory dialog",
  },
  createDialogDescription: {
    defaultMessage:
      "Add a workspace memory. Upload a TMX, XLIFF, XLSX, or CSV file now, or add entries after creation.",
    id: "Cop2b/lcrK",
    description: "Description of the create translation memory dialog",
  },
  importFileLabel: {
    defaultMessage: "TMX, XLIFF, XLSX, or CSV file",
    id: "+QydTZDNeF",
    description: "Label for the optional translation memory upload field",
  },
  importFileHint: {
    defaultMessage: "Optional. TMX, XLIFF, XLSX, or CSV · up to {maxMegabytes, number} MB",
    id: "DL536OmYIt",
    description: "Hint under the optional translation memory upload field",
  },
  selectImportFile: {
    defaultMessage: "Choose a TMX, XLIFF, XLSX, or CSV file",
    id: "VQ3BIAM4/c",
    description: "Prompt inside the create translation memory file upload area",
  },
  selectedImportFile: {
    defaultMessage: "{filename} · {format}",
    id: "wKc4U9j256",
    description: "Selected translation memory import filename and format",
  },
  clearImportFile: {
    defaultMessage: "Remove file",
    id: "caNZDGtpcW",
    description: "Button to clear the selected translation memory import file",
  },
  importFileInvalid: {
    defaultMessage: "Choose a TMX, XLIFF, XLSX, or CSV file.",
    id: "LVOntDwtdE",
    description: "Validation error when the create-memory upload is not a supported format",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "LCZsgeJImu",
    description: "Label for the translation memory name field",
  },
  namePlaceholder: {
    defaultMessage: "Marketing launch memory",
    id: "z5UyTwc582",
    description: "Placeholder for the translation memory name field",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "qU7FzWhWvd",
    description: "Label for the translation memory description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "When this memory should be used",
    id: "FMJWoiFuqB",
    description: "Placeholder for the translation memory description field",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "wyGp5zCVTb",
    description: "Cancel button in the create translation memory dialog",
  },
});
