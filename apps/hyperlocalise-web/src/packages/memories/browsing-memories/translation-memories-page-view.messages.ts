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
  createMemory: {
    defaultMessage: "Create translation memory",
    id: "xbQm33DNMy",
    description: "Button to open the create translation memory dialog",
  },
  importMemory: {
    defaultMessage: "Import file",
    id: "dTSzf7gu5D",
    description:
      "Button to create a translation memory by uploading a TMX, XLIFF, XLSX, or CSV file",
  },
  searchPlaceholder: {
    defaultMessage: "Search by translation memory, language, or project...",
    id: "HfSUroVdT6",
    description: "Placeholder for the translation memories search field",
  },
  nativeEmptyDescription: {
    defaultMessage:
      "Translation memories you create here stay available to every project you attach.",
    id: "QDJUYz7c+0",
    description: "Empty state description for workspace translation memories",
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
  providerLabel: {
    defaultMessage: "Provider",
    id: "1GUuDck/5O",
    description: "Label for the translation memory provider filter",
  },
  syncLabel: {
    defaultMessage: "Sync",
    id: "7lRnvA2tB9",
    description: "Label for the translation memory sync state filter",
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
  chooseTmsProjectTitle: {
    defaultMessage: "Choose a TMS project",
    id: "P1Kmf2k4/K",
    description: "Title prompting the user to select a TMS project for live memories",
  },
  chooseTmsProjectDescription: {
    defaultMessage:
      "{provider} lists translation memories by project. Choose a TMS project in the filters to see them here.",
    id: "ioQGx0tgj2",
    description: "Description prompting the user to select a TMS project for live memories",
  },
  emptyTitle: {
    defaultMessage: "No translation memories yet",
    id: "zQR9HH34IW",
    description: "Empty state title when the workspace has no translation memories",
  },
  firstRunTitle: {
    defaultMessage: "Translate each sentence once",
    id: "I+KCU85tdG",
    description: "Title of the explainer shown when the workspace has no translation memories",
  },
  emptyDescriptionCreate: {
    defaultMessage:
      "Create a translation memory, upload a TMX, XLIFF, XLSX, or CSV file, then assign it to the projects that should use it.",
    id: "634fP/rmeX",
    description: "Empty state description when the user can create translation memories",
  },
  emptyStepCreate: {
    defaultMessage: "Create or import",
    id: "fyA09irbo0",
    description: "First translation memory onboarding step",
  },
  emptyStepCreateHint: {
    defaultMessage:
      "Start with an empty translation memory or bring in a TMX, XLIFF, XLSX, or CSV export.",
    id: "wImZSue2oI",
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
    defaultMessage: "Search entries, filter by language or status, and remove outdated matches.",
    id: "bvZZMQ5nx2",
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
  importDialogTitle: {
    defaultMessage: "Create a translation memory from a file",
    id: "aAuaJq6WAs",
    description: "Title of the dialog that creates a translation memory by importing a file",
  },
  importDialogDescription: {
    defaultMessage: "You check the entries before they are added to the new TM.",
    id: "pX+cxXAr/7",
    description: "Description of the dialog that creates a translation memory by importing a file",
  },
  importNote: {
    defaultMessage: "You review the entries before anything is saved.",
    id: "mB24EonK5A",
    description: "Beside the button that creates a translation memory from a file",
  },
  importFileHint: {
    defaultMessage: "TMX, XLIFF, XLSX, or CSV · up to {maxMegabytes, number} MB",
    id: "7Vt0hlbBln",
    description: "Hint under the optional translation memory upload field",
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
    defaultMessage: "Marketing launch TM",
    id: "xZRf7PronW",
    description: "Placeholder for the translation memory name field",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "qU7FzWhWvd",
    description: "Label for the translation memory description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "When this translation memory should be used",
    id: "KB3T6Rocka",
    description: "Placeholder for the translation memory description field",
  },
});
