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

export const issueDetailPanelMessages = defineMessages({
  customFields: {
    defaultMessage: "Fields",
    id: "cDkzx9mRfm",
    description: "Heading over the fields a project added to its queries, in the query side panel",
  },
  sheetTitle: {
    defaultMessage: "Query details",
    id: "VeM5Ba6NHL",
    description: "Title for the issue detail drawer",
  },
  loading: {
    defaultMessage: "Loading query…",
    id: "Z35+lIUu0s",
    description: "Loading state while fetching a single issue",
  },
  loadError: {
    defaultMessage: "Couldn't load this query.",
    id: "JscLGXbsq/",
    description: "Error state when single issue fetch fails",
  },
  notFound: {
    defaultMessage: "Couldn't find this query.",
    id: "7se9jzjbK9",
    description: "Error when issue detail returns not found",
  },
  copiedIssueId: {
    defaultMessage: "Query ID copied",
    id: "nfG61Mecoy",
    description: "Toast after copying the human-readable issue ID",
  },
  saved: {
    defaultMessage: "Saved",
    id: "iGoxhCxQNO",
    description: "Toast after saving an issue field",
  },
  fieldTitle: {
    defaultMessage: "Title",
    id: "4RE0bnosRR",
    description: "Label for issue title field",
  },
  fieldDescription: {
    defaultMessage: "Description",
    id: "Mubi5jvzbc",
    description: "Label for issue description field",
  },
  comment: {
    defaultMessage: "Comment",
    id: "v7WnS1g8NF",
    description: "Button at the bottom of a query on a phone that goes to the field for a comment",
  },
  properties: {
    defaultMessage: "Properties",
    id: "qEePlc/k96",
    description: "Heading above the fields of a query, under its status panel",
  },
  fieldStatus: {
    defaultMessage: "Status",
    id: "UirP0XHash",
    description: "Label for issue status field",
  },
  fieldType: {
    defaultMessage: "Type",
    id: "Cow2splN/1",
    description: "Label for issue type field",
  },
  fieldPriority: {
    defaultMessage: "Priority",
    id: "MwxM6cb/1r",
    description: "Label for issue priority field",
  },
  fieldAssignee: {
    defaultMessage: "Assignee",
    id: "e1ZCr/FmBQ",
    description: "Label for issue assignee field",
  },
  assigneeUnassigned: {
    defaultMessage: "Unassigned",
    id: "UfX+B2NG5i",
    description: "Option for clearing issue assignee",
  },
  fieldTemplate: {
    defaultMessage: "Template",
    id: "nBWhU6jbvc",
    description: "Label for the read-only issue template provenance field",
  },
  fieldLocale: {
    defaultMessage: "Language",
    id: "osro3TVFUf",
    description: "Label for issue target locale field",
  },
  linkedContext: {
    defaultMessage: "Linked string",
    id: "CPX3MSYhG+",
    description: "Section heading for the translation string linked to an issue",
  },
  fieldKey: {
    defaultMessage: "Key",
    id: "awnc3dv3Xw",
    description: "Label for translation key on an issue",
  },
  fieldSourceText: {
    defaultMessage: "Source text",
    id: "syMBsg2OBf",
    description: "Label for source text on an issue",
  },
  fieldSegmentId: {
    defaultMessage: "String",
    id: "Uuo8DFJ3Js",
    description: "Label for CAT segment id on an issue",
  },
  fieldLink: {
    defaultMessage: "Link kind",
    id: "RBrBoi9ilw",
    description: "Label for issue link kind",
  },
  unlinkString: {
    defaultMessage: "Unlink string",
    id: "2J9DBNioHN",
    description: "Button to unlink the translation string from an issue",
  },
  fieldOwnerNote: {
    defaultMessage: "Owner note",
    id: "Nw/qZUdZvV",
    description: "Label for issue owner note field",
  },
  fieldOwnerNotePlaceholder: {
    defaultMessage: "Add a note for the query owner…",
    id: "18k8aQcH+T",
    description: "Placeholder for the owner note textarea",
  },
  updateFailed: {
    defaultMessage: "Couldn't save changes.",
    id: "GTnA2MDazW",
    description: "Toast when issue detail update fails",
  },
  titleRequired: {
    defaultMessage: "Title cannot be empty.",
    id: "kx356lhAw5",
    description: "Toast when saving issue details with an empty title",
  },
  unsavedChangesTitle: {
    defaultMessage: "Unsaved changes",
    id: "f5viDmb9eZ",
    description: "Title for unsaved changes confirmation when closing issue details",
  },
  unsavedChangesDescription: {
    defaultMessage:
      "You have unsaved edits on this query. Save them before closing, or discard them.",
    id: "34Dh1NFz19",
    description: "Description for unsaved changes confirmation when closing issue details",
  },
  unsavedChangesSave: {
    defaultMessage: "Save",
    id: "xEznmg3kZB",
    description: "Save and close button on unsaved changes dialog",
  },
  unsavedChangesDiscard: {
    defaultMessage: "Discard",
    id: "xa11NKAkvz",
    description: "Discard changes and close button on unsaved changes dialog",
  },
  unsavedChangesKeepEditing: {
    defaultMessage: "Keep editing",
    id: "uNxjflTYdv",
    description: "Cancel close and keep editing button on unsaved changes dialog",
  },
  loadColumnsError: {
    defaultMessage: "Couldn't load custom fields.",
    id: "XXlbHLNz5A",
    description: "Error when issue sheet columns fail to load on issue detail",
  },
  collapseSidebar: {
    defaultMessage: "Collapse properties",
    id: "eaNtS/5vOt",
    description: "Aria label to collapse the issue detail properties sidebar",
  },
  expandSidebar: {
    defaultMessage: "Expand properties",
    id: "a59gdX+rmW",
    description: "Aria label to expand the issue detail properties sidebar",
  },
  queryActions: {
    defaultMessage: "Query actions",
    id: "hE2eacuTWG",
    description: "Aria label for the query detail overflow menu",
  },
  deleteQuery: {
    defaultMessage: "Delete",
    id: "vtHGSYCgki",
    description: "Menu item to delete the current query",
  },
  deleteConfirmTitle: {
    defaultMessage: "Delete {identifier}?",
    id: "Yj3HYWnavE",
    description: "Title for query delete confirmation",
  },
  deleteConfirmDescription: {
    defaultMessage:
      "“{title}” goes away with its comments and links. The translation it is about stays as it is.",
    id: "5PUvdwDgPH",
    description: "Description for query delete confirmation",
  },
  deleteConfirmAction: {
    defaultMessage: "Delete query",
    id: "2k73FMO+Ok",
    description: "Confirm button to delete a query",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete this query",
    id: "hvScBs2dVn",
    description: "Error in the question that deletes a query",
  },
  deleted: {
    defaultMessage: "Query deleted",
    id: "NEzvK9axzr",
    description: "Toast after a query is deleted",
  },
});
