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

export const filePickerMessages = defineMessages({
  allFiles: {
    defaultMessage: "All Files",
    id: "xC7u8V65Ad",
    description: "Label for selecting every source file in the CAT header file picker",
  },
  sourceFileAriaLabel: {
    defaultMessage: "Source file",
    id: "mGMHPd7U67",
    description: "Accessible label for the CAT header source file picker trigger",
  },
  chooseSourceFileTitle: {
    defaultMessage: "Choose source file",
    id: "v4h0afylvD",
    description: "Title of the CAT header dialog for picking a source file",
  },
  chooseSourceFileDescription: {
    defaultMessage: "Browse the file tree, or choose All Files to edit content across every file.",
    id: "mDjF2xCptL",
    description: "Description of the Content Editor header source file picker dialog",
  },
  sourceFilesAriaLabel: {
    defaultMessage: "Source files",
    id: "tmfZmWyVtO",
    description: "Accessible label for the source files tree in the CAT file picker dialog",
  },
  openFile: {
    defaultMessage: "Open file",
    id: "1fbz+5ygrq",
    description: "Confirm button that opens the selected source file in the CAT header",
  },
});
