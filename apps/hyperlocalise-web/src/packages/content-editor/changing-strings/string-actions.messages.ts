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

export const contentEditorSegmentActionsMessages = defineMessages({
  triggerAria: {
    defaultMessage: "String actions",
    id: "RbEKTU1lMo",
    description: "Accessible label for the per-string actions menu",
  },
  copyLink: {
    defaultMessage: "Copy link to this string",
    id: "jWhUR5x+Vb",
    description: "Per-string menu item that copies a link to the string",
  },
  linkCopied: {
    defaultMessage: "Link copied",
    id: "MmXiAtBLYT",
    description: "Toast after copying a link to a string",
  },
  linkCopyFailed: {
    defaultMessage: "Couldn't copy the link",
    id: "S2D08C1/V7",
    description: "Toast when copying a link to a string fails",
  },
  activity: {
    defaultMessage: "View activity",
    id: "HB+x7NCsPK",
    description: "Per-string menu item that opens the string activity history",
  },
});

export const stringTextActionsMessages = defineMessages({
  addToIssueSheet: {
    defaultMessage: "Manage queries",
    id: "8RLL1pvpVI",
    description: "Button to open Queries for the current CAT segment",
  },
  copySource: {
    defaultMessage: "Copy source",
    id: "JERGbk68rN",
    description: "Button to copy the source string into the target translation field",
  },
  clearTarget: {
    defaultMessage: "Clear target",
    id: "5/hlw6iDag",
    description: "Button to clear the target translation field",
  },
});
