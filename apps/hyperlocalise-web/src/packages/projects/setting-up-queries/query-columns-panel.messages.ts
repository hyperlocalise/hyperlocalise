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

export const projectIssueColumnsSettingsMessages = defineMessages({
  title: {
    defaultMessage: "Issue columns",
    id: "ng9pGPnTZ/",
    description: "Heading for the project issue columns settings section",
  },
  description: {
    defaultMessage:
      "Configure fields shown on issues in this project. Hidden fields keep their values.",
    id: "Nywsookzn6",
    description: "Description for the project issue columns settings section",
  },
  systemTitle: {
    defaultMessage: "System",
    id: "BgwxUGlOoU",
    description: "Heading for core system issue fields",
  },
  systemDescription: {
    defaultMessage: "These fields are always available on issues.",
    id: "CE2lOIg1r+",
    description: "Description for core system issue fields",
  },
  builtInTitle: {
    defaultMessage: "Built-in",
    id: "od4AanOJNW",
    description: "Heading for seeded built-in issue columns",
  },
  customTitle: {
    defaultMessage: "Custom",
    id: "pEbaKtKcj3",
    description: "Heading for user-created custom issue columns",
  },
  builtInBadge: {
    defaultMessage: "Built-in",
    id: "BoSN5gM5EB",
    description: "Badge for built-in issue columns",
  },
  customBadge: {
    defaultMessage: "Custom",
    id: "JHFSIHw0S8",
    description: "Badge for custom issue columns",
  },
  loading: {
    defaultMessage: "Loading columns...",
    id: "1XhleWdrNP",
    description: "Loading state for issue columns settings",
  },
  loadError: {
    defaultMessage: "Couldn't load issue columns.",
    id: "Yk4DavuPqB",
    description: "Error state when issue columns fail to load",
  },
  emptyCustom: {
    defaultMessage: "No custom columns yet.",
    id: "5jQwn2vYQM",
    description: "Empty state when the project has no custom columns",
  },
  addColumn: {
    defaultMessage: "Add column",
    id: "bc/4smjeQZ",
    description: "Button to add a custom issue column",
  },
  edit: {
    defaultMessage: "Edit",
    id: "EpiTyVUsBG",
    description: "Button that opens the dialog that changes a query column",
  },
  editColumn: {
    defaultMessage: "Edit {column}",
    id: "/Pe6RDehCV",
    description: "Accessible label of the button that opens the dialog that changes a query column",
  },
  show: {
    defaultMessage: "Show",
    id: "PIElwfqIXr",
    description: "Accessibility label to show a hidden issue column",
  },
  hide: {
    defaultMessage: "Hide",
    id: "kLjTn4JPez",
    description: "Accessibility label to hide an issue column",
  },
  moveUp: {
    defaultMessage: "Move up",
    id: "k8haXRuhS3",
    description: "Button to move an issue column earlier in sort order",
  },
  moveDown: {
    defaultMessage: "Move down",
    id: "IVUthO1+r5",
    description: "Button to move an issue column later in sort order",
  },
  delete: {
    defaultMessage: "Delete",
    id: "eWt/E3rn/c",
    description: "Button to delete a custom issue column",
  },
  deleteTitle: {
    defaultMessage: "Delete {label}?",
    id: "dXJzJNTsan",
    description: "Title for delete issue column confirmation dialog",
  },
  deleteConfirm: {
    defaultMessage: "Delete column",
    id: "XfiOOoWBTy",
    description: "Button that confirms deleting a column of the queries list",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the column",
    id: "ANiAIuQJIU",
    description: "In the question before deleting a column of the queries list, when it fails",
  },
  deleteDescription: {
    defaultMessage:
      "The column goes from every query in this project, with the values people entered in it.",
    id: "/T8bx5C3uu",
    description: "Description for delete issue column confirmation dialog",
  },
  typeText: {
    defaultMessage: "Text",
    id: "8CUaNB5YrW",
    description: "Issue column type label for text",
  },
  typeLongText: {
    defaultMessage: "Long text",
    id: "DtVOLEpfXB",
    description: "Issue column type label for long text",
  },
  typeSelect: {
    defaultMessage: "Select",
    id: "x7Zo60FQJD",
    description: "Issue column type label for select",
  },
  typeUser: {
    defaultMessage: "Person",
    id: "M2du3Jf1Bn",
    description: "Issue column type label for user",
  },
  typeEnrichment: {
    defaultMessage: "Enrichment",
    id: "ZG+BNMFwQl",
    description: "Issue column type label for enrichment",
  },
  toastError: {
    defaultMessage: "Couldn't update columns",
    id: "VkDrYUrB2h",
    description: "Toast when an issue column mutation fails",
  },
});
