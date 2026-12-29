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

export const googleDriveFolderManagementMessages = defineMessages({
  connectedFoldersTitle: {
    id: "wxyeiQHV02",
    defaultMessage: "Connected folders and files",
    description: "Heading for saved Google Drive folders and files",
  },
  browseFoldersTitle: {
    id: "zm2ME98OKj",
    defaultMessage: "Browse folders",
    description: "Heading for the in-panel Google Drive folder tree",
  },
  addFolders: {
    id: "VK5TocVhFz",
    defaultMessage: "Add folders",
    description: "Button to save checked Drive folders from the in-panel tree",
  },
  adding: {
    defaultMessage: "Adding folders and files",
    id: "pRxiqN61Ro",
    description: "Label beside a count and bar while the checked Drive items are connected",
  },
  addDone: {
    defaultMessage: "{count, plural, one {Added # item} other {Added # items}} from Google Drive",
    id: "cBYz3WPLHt",
    description: "Toast after the checked Drive folders and files are connected",
  },
  addPartial: {
    defaultMessage: "Added {succeeded} of {total} items. The rest are still selected.",
    id: "mIqSE9FVLp",
    description:
      "Shown under the Add folders button when some of the checked Drive items could not be connected. The reason follows",
  },
  addStopped: {
    defaultMessage: "Stopped. Added {succeeded} of {total} items. The rest are still selected.",
    id: "KLVjhAfv1s",
    description: "Toast after the person stops connecting Drive items part way",
  },
  addFailed: {
    defaultMessage: "Couldn't add the files from Google Drive.",
    id: "EmZEImM5JD",
    description: "Fallback error when a Drive folder or file can't be connected",
  },
  removeFolder: {
    id: "544e82KCxu",
    defaultMessage: "Remove",
    description: "Remove a connected folder",
  },
  showTranslatedFiles: {
    id: "nYo+gKPcNj",
    defaultMessage: "Show translation output files",
    description:
      "Toggle to reveal locale-named Drive files and folders such as [vi-VN] overview.docx or vi-VN/",
  },
  emptyFolders: {
    id: "adcrhyBSEG",
    defaultMessage: "Nothing connected yet. Add folders or supported files to sync.",
    description: "Empty state for connected Drive items",
  },
  noFolders: {
    defaultMessage: "No folders or files are connected.",
    id: "12MaiiwhgM",
    description: "In place of the connected Google Drive folders, for people who can't add any",
  },
  browseFailed: {
    id: "bx9A2yJmsl",
    defaultMessage: "Couldn't load Google Drive folders.",
    description: "Error when tree browse fails",
  },
  emptyChildFolders: {
    id: "5U5mHNwgSF",
    defaultMessage: "No items",
    description: "Empty state when an expanded Drive folder has no child folders or files",
  },
  expandFolder: {
    id: "jrCODWcJnu",
    defaultMessage: "Expand {name}",
    description: "Accessible label for expanding a Drive folder in the tree",
  },
  collapseFolder: {
    id: "ikhorRsHZ2",
    defaultMessage: "Collapse {name}",
    description: "Accessible label for collapsing a Drive folder in the tree",
  },
  loadingFolder: {
    id: "lnSP//rdDd",
    defaultMessage: "Loading {name}",
    description: "Accessible label while Drive folder children are loading",
  },
  sharedDrive: {
    defaultMessage: "Shared Drive",
    id: "DIAtzSwQup",
    description: "Says that a folder is in a Google Drive shared drive. Use the name Google uses.",
  },
  myDrive: {
    defaultMessage: "My Drive",
    id: "pq3SKrIrjR",
    description:
      "Says that a folder is in the My Drive area of Google Drive. Use the name Google uses.",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove the folder",
    id: "sk/dmLCjao",
    description: "Title of the message shown when removing a connected Google Drive folder failed",
  },
});
