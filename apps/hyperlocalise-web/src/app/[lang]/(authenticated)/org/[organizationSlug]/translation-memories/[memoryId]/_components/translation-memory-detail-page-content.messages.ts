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

export const translationMemoryDetailPageContentMessages = defineMessages({
  loadMemoryFailed: {
    defaultMessage: "Unable to load memory",
    id: "bM4e1lioLc",
    description: "Fallback error when a translation memory fails to load",
  },
  loadEntriesFailed: {
    defaultMessage: "Unable to load entries",
    id: "62pAZqbZzL",
    description: "Fallback error when translation memory entries fail to load",
  },
  loadProjectsFailed: {
    defaultMessage: "Unable to load projects",
    id: "CdzuFVCOvh",
    description: "Fallback error when projects fail to load on the translation memory detail page",
  },
  saveEntryFailed: {
    defaultMessage: "Unable to save entry",
    id: "sMpopGaY+v",
    description: "Fallback error when saving a translation memory entry fails",
  },
  deleteEntryFailed: {
    defaultMessage: "Unable to delete entry",
    id: "qJTopaPNOi",
    description: "Fallback error when deleting a translation memory entry fails",
  },
  importEntriesFailed: {
    defaultMessage: "Unable to import entries",
    id: "6mapr/tpq/",
    description: "Fallback error when importing translation memory entries fails",
  },
  assignProjectFailed: {
    defaultMessage: "Unable to assign project",
    id: "BJVuvQezV6",
    description: "Fallback error when assigning a project to a translation memory fails",
  },
  removeProjectFailed: {
    defaultMessage: "Unable to remove project",
    id: "6/4F992ZiW",
    description: "Fallback error when removing a project from a translation memory fails",
  },
  entryUpdated: {
    defaultMessage: "Entry updated",
    id: "xo9RGrjKoZ",
    description: "Toast after a translation memory entry is updated successfully",
  },
  entryAdded: {
    defaultMessage: "Entry added",
    id: "gjDGAMSpNL",
    description: "Toast after a translation memory entry is added successfully",
  },
  entryDeleted: {
    defaultMessage: "Entry deleted",
    id: "m1KcvYGLt0",
    description: "Toast after a translation memory entry is deleted successfully",
  },
  entriesImported: {
    defaultMessage: "Imported {count, plural, one {# entry} other {# entries}}",
    id: "maIW2Vhxp8",
    description: "Toast after translation memory entries are imported from a file",
  },
  projectAssigned: {
    defaultMessage: "Project assigned",
    id: "vNt29KgOjZ",
    description: "Toast after a project is assigned to a translation memory",
  },
  projectRemoved: {
    defaultMessage: "Project removed",
    id: "HQcx54morj",
    description: "Toast after a project is removed from a translation memory",
  },
  loading: {
    defaultMessage: "Loading memory...",
    id: "NIQqFjDS2n",
    description: "Loading state on the translation memory detail page",
  },
  notFound: {
    defaultMessage: "Translation memory not found.",
    id: "oNrNYjWrTm",
    description: "Empty state when a translation memory cannot be found",
  },
  backToList: {
    defaultMessage: "Translation memories",
    id: "p/sianUEpZ",
    description: "Back link from translation memory detail to the list page",
  },
  moreActions: {
    defaultMessage: "More translation memory actions",
    id: "f/Vobm5joW",
    description: "Accessible label for the translation memory actions menu",
  },
  importHistory: {
    defaultMessage: "Import/export history",
    id: "Lvrd1itzcD",
    description: "Menu item that opens translation memory import and export history",
  },
  importAction: {
    defaultMessage: "Import",
    id: "5XGfxQ1JbC",
    description: "Menu item that opens translation memory import",
  },
  importTmxAction: {
    defaultMessage: "Import TMX or CSV",
    id: "WlcETQs82X",
    description: "Empty-state button that opens translation memory TMX or CSV import",
  },
  exportAction: {
    defaultMessage: "Export",
    id: "Gk/3MqKNQh",
    description: "Menu item that opens translation memory export",
  },
  sourceWorkspace: {
    defaultMessage: "Workspace",
    id: "6qYMXPCPow",
    description: "Badge for a native workspace translation memory",
  },
  sourceProvider: {
    defaultMessage: "Provider",
    id: "7XjHYDDsku",
    description: "Badge for a provider-managed translation memory",
  },
  entryCount: {
    defaultMessage: "{count, plural, one {# entry} other {# entries}}",
    id: "Duyn8rtSfS",
    description: "How many entries the translation memory holds, in the page header",
  },
  noLocaleCoverage: {
    defaultMessage: "No locales recorded",
    id: "h6Fr6KBFhO",
    description: "Fallback when translation memory has no locale coverage",
  },
  projectUsageCount: {
    defaultMessage: "Used by {count, plural, one {# project} other {# projects}}",
    id: "E4QWr+WPf1",
    description: "Button showing how many projects use the translation memory",
  },
  entriesTitle: {
    defaultMessage: "Entries",
    id: "v9fZNKaoQo",
    description: "Section title for translation memory entries",
  },
  entriesDescription: {
    defaultMessage: "Add aligned source and target examples manually or import CSV/TMX files.",
    id: "/enSUmEMs6",
    description: "Section description for translation memory entries",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "8dycmh+dlE",
    description: "Label for the source locale field on a translation memory entry form",
  },
  targetLocaleLabel: {
    defaultMessage: "Target locale",
    id: "A24FO+oAD8",
    description: "Label for the target locale field on a translation memory entry form",
  },
  sourceTextLabel: {
    defaultMessage: "Source text",
    id: "O3OXLAres/",
    description: "Label for the source text field on a translation memory entry form",
  },
  targetTextLabel: {
    defaultMessage: "Target text",
    id: "pFVKHpG8Q4",
    description: "Label for the target text field on a translation memory entry form",
  },
  updateEntry: {
    defaultMessage: "Update entry",
    id: "mbBE7MN8aB",
    description: "Button to save edits to an existing translation memory entry",
  },
  addEntry: {
    defaultMessage: "Add entry",
    id: "Zb2NG5FzSq",
    description: "Button to add a new translation memory entry",
  },
  cancelAddEntry: {
    defaultMessage: "Cancel",
    id: "5jk6z2ASrH",
    description: "Button to close the add translation memory entry dialog",
  },
  addEntryDialogTitle: {
    defaultMessage: "Add entry",
    id: "Y9WqHw/9nv",
    description: "Title for the dialog that adds a translation memory entry",
  },
  addEntryDialogDescription: {
    defaultMessage: "Save an aligned source and target example to this memory.",
    id: "F9qtJj6l6D",
    description: "Description for the dialog that adds a translation memory entry",
  },
  cancelEdit: {
    defaultMessage: "Cancel edit",
    id: "Rlnuzntk1P",
    description: "Button to cancel editing a translation memory entry",
  },
  editEntry: {
    defaultMessage: "Edit",
    id: "fnnzeRJcnZ",
    description: "Button to edit a translation memory entry",
  },
  deleteEntry: {
    defaultMessage: "Delete",
    id: "4mAN6mkTxq",
    description: "Button to delete a translation memory entry",
  },
  noEntries: {
    defaultMessage: "No entries yet.",
    id: "nYl8yPSIEu",
    description: "Empty state when a translation memory has no entries",
  },
  localePair: {
    defaultMessage: "{sourceLocale} → {targetLocale}",
    id: "BjVwBrTuYP",
    description: "Locale pair shown under a translation memory entry",
  },
  assignedProjectsTitle: {
    defaultMessage: "Assigned projects",
    id: "4JNFWAJU6o",
    description: "Section title for projects assigned to a translation memory",
  },
  assignedProjectsDescription: {
    defaultMessage: "This memory is used only by the projects listed here.",
    id: "ww1ZEpMIQj",
    description: "Section description for projects assigned to a translation memory",
  },
  selectProjectPlaceholder: {
    defaultMessage: "Select project",
    id: "6Rp9Bt8T/L",
    description: "Placeholder for the project selector on the translation memory detail page",
  },
  assignToProject: {
    defaultMessage: "Assign to project",
    id: "RtWhSzVewJ",
    description: "Button to assign a project to a translation memory",
  },
  removeProject: {
    defaultMessage: "Remove",
    id: "VLmrLDJXnd",
    description: "Button to remove a project from a translation memory",
  },
  noProjectsAssigned: {
    defaultMessage: "No projects assigned yet.",
    id: "Fqhf+2LVu/",
    description: "Empty state when no projects are assigned to a translation memory",
  },
  projectWritableLabel: {
    defaultMessage: "Writes approved translations",
    id: "J3oEORjYal",
    description:
      "Switch label: the project writes its approved translations and job drafts into this translation memory",
  },
  projectWritableBadge: {
    defaultMessage: "Read and write",
    id: "qxVyNPyGr2",
    description:
      "Badge for a project that writes its approved translations into this translation memory",
  },
  projectReadOnlyBadge: {
    defaultMessage: "Read only",
    id: "rPtTPQzPYi",
    description: "Badge for a project that only searches this translation memory",
  },
  projectWritableUpdated: {
    defaultMessage: "Project access updated",
    id: "+lhAds3SeO",
    description: "Toast after switching whether a project writes to a translation memory",
  },
  projectWritableUpdateFailed: {
    defaultMessage: "Unable to update project access",
    id: "q841cWMfjE",
    description:
      "Fallback error when switching whether a project writes to a translation memory fails",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "gqX6kNMJvE",
    description:
      "Button in the translation memory header showing how many languages it covers; opens the list",
  },
  languagesTitle: {
    defaultMessage: "Languages in this memory",
    id: "16glCqvt/9",
    description: "Title of the popover listing every language a translation memory covers",
  },
  manageProjects: {
    defaultMessage: "Manage projects",
    id: "lZst8aPnNu",
    description: "Menu item that opens the projects using a translation memory",
  },
  deleteMemory: {
    defaultMessage: "Delete memory",
    id: "E7y8jtjVUR",
    description: "Menu item and confirm button that delete a translation memory",
  },
  confirmDeleteMemoryTitle: {
    defaultMessage: "Delete this translation memory?",
    id: "mTFS3bx9ZS",
    description: "Title of the dialog that confirms deleting a translation memory",
  },
  confirmDeleteMemoryDescription: {
    defaultMessage:
      "{memoryName} and its {count, plural, one {# entry} other {# entries}} will be deleted, and projects will stop using it. This cannot be undone.",
    id: "YDCJe/+V44",
    description: "Body of the dialog that confirms deleting a translation memory",
  },
  cancelDeleteMemory: {
    defaultMessage: "Cancel",
    id: "JxDIcADEGb",
    description: "Button that closes the delete translation memory dialog without deleting",
  },
  memoryDeleted: {
    defaultMessage: "Translation memory deleted",
    id: "dTpPiEXj9E",
    description: "Toast after a translation memory is deleted",
  },
  deleteMemoryFailed: {
    defaultMessage: "Unable to delete translation memory",
    id: "NgR2pR+0+a",
    description: "Fallback error when deleting a translation memory fails",
  },
});
