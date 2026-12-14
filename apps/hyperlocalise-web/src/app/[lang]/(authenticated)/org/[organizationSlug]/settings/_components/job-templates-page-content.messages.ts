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

export const jobTemplatesPageContentMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Job templates",
    id: "qxHYEHmYzN",
    description: "Title of the job templates settings page",
  },
  pageDescription: {
    defaultMessage:
      "Saved chains of post-edit and proofread steps. Apply one when you create a job to make a task for each step, each opening when the one before it is done.",
    id: "Pl7OnBCYYo",
    description: "Description of the job templates settings page",
  },
  addButton: {
    defaultMessage: "New template",
    id: "xRUTqZ73Ma",
    description: "Button that opens the dialog to make a job template",
  },
  showArchived: {
    defaultMessage: "Show archived",
    id: "pGpVtBIz4Q",
    description: "Switch that also lists archived job templates",
  },
  emptyManager: {
    defaultMessage: "No job templates yet. Start from MTPE or TEP and adjust the steps.",
    id: "yq6MdCpYKN",
    description: "Empty state of the job templates page for members who can make them",
  },
  emptyMember: {
    defaultMessage: "No job templates yet. Ask an admin or localization manager to add one.",
    id: "rrRnxPTIk8",
    description: "Empty state of the job templates page for members who can't make them",
  },
  loadFailed: {
    defaultMessage: "Couldn't load job templates.",
    id: "AO+nPI5mVk",
    description: "Error shown when the job templates list fails to load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the job template.",
    id: "T7e6tdlFAg",
    description: "Error shown when saving a job template fails",
  },
  nameTaken: {
    defaultMessage: "Another job template already has this name.",
    id: "lLCAPaErIg",
    description: "Error shown when a job template name is already used",
  },
  saved: {
    defaultMessage: "Job template saved",
    id: "UKyCtJwWeA",
    description: "Toast shown after a job template is saved",
  },
  archiveFailed: {
    defaultMessage: "Couldn't archive the job template.",
    id: "sHr1VV4PEo",
    description: "Error shown when archiving a job template fails",
  },
  restoreFailed: {
    defaultMessage: "Couldn't restore the job template.",
    id: "ZuMgDHrBWj",
    description: "Error shown when restoring a job template fails",
  },
  archived: {
    defaultMessage: "Job template archived",
    id: "0QBlgfKns0",
    description: "Toast shown after a job template is archived",
  },
  restored: {
    defaultMessage: "Job template restored",
    id: "I+PeN4mU7S",
    description: "Toast shown after a job template is restored",
  },
  archivedBadge: {
    defaultMessage: "Archived",
    id: "1m/Al9xSIU",
    description: "Badge on an archived job template",
  },
  aiHeadBadge: {
    defaultMessage: "Starts with AI translation",
    id: "23pjoVxoLJ",
    description: "Badge on a job template that starts with an AI translation job",
  },
  revision: {
    defaultMessage: "Revision {revision}",
    id: "nZG58Bes9E",
    description: "A job template's revision number, which goes up on every save",
  },
  stepTranslate: {
    defaultMessage: "Translate",
    id: "er43oNbgka",
    description: "Name of a translate step in a job template's step summary",
  },
  stepPostEdit: {
    defaultMessage: "Post-edit",
    id: "lIIUq1g7DO",
    description: "Name of a post-edit step in a job template's step summary",
  },
  stepProofread: {
    defaultMessage: "Proofread",
    id: "kNHhSX01ha",
    description: "Name of a proofread step in a job template's step summary",
  },
  stepsSummaryLabel: {
    defaultMessage: "Steps",
    id: "g57T8fxX19",
    description: "Accessible label of a job template's ordered step summary",
  },
  edit: {
    defaultMessage: "Edit",
    id: "28e9PKwimc",
    description: "Button that opens a job template for editing",
  },
  view: {
    defaultMessage: "View",
    id: "9asUT2zpbY",
    description: "Button that opens a job template read-only",
  },
  archive: {
    defaultMessage: "Archive",
    id: "7LCkiy30MD",
    description: "Button that archives a job template so it can't be applied",
  },
  restore: {
    defaultMessage: "Restore",
    id: "5LC6fAsJdt",
    description: "Button that restores an archived job template",
  },
});
