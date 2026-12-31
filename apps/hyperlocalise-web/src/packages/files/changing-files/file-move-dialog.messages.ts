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

export const fileMoveDialogMessages = defineMessages({
  title: {
    defaultMessage: "Rename or move {filename}",
    id: "ZZEvNhbTbk",
    description: "Title of the dialog that renames or moves a project file",
  },
  description: {
    defaultMessage:
      "The file keeps its strings, translations, history and comments. Later uploads go to the new path.",
    id: "jlYBhPUrrv",
    description: "Body of the dialog that renames or moves a project file",
  },
  pathLabel: {
    defaultMessage: "New path",
    id: "2W/uNF7sbV",
    description: "Label of the new source path field in the rename or move file dialog",
  },
  folderLabel: {
    defaultMessage: "Folder",
    id: "cyLJDgAB5t",
    description: "Label of the folder of the file in the rename or move file dialog",
  },
  searchFolders: {
    defaultMessage: "Move to folder…",
    id: "51Wdbhh0mO",
    description: "Names the list of folders in the rename or move file dialog",
  },
  currentFolder: {
    defaultMessage: "Current folder",
    id: "h6eJ5/TO6M",
    description: "Beside the folder that the file is in now, in the rename or move file dialog",
  },
  topFolder: {
    defaultMessage: "Top of the project",
    id: "dym/9Gr9fB",
    description: "In the list of folders of the rename or move file dialog: not in any folder",
  },
  newFolderHint: {
    defaultMessage: "This folder is new. It's made when you save.",
    id: "BTh60apGiA",
    description: "Below the folder in the rename or move file dialog, when no file is in it yet",
  },
  confirm: {
    defaultMessage: "Save path",
    id: "0M1x5TDUjm",
    description: "Button that renames or moves a project file to the new path",
  },
  moveFailed: {
    defaultMessage: "Couldn't move {filename}",
    id: "7iwxe4Eaxf",
    description: "In the rename or move file dialog, when it fails. The reason is on the next line",
  },
  pathRequired: {
    defaultMessage: "Enter where the file goes, with its name.",
    id: "pxLXGdb0xC",
    description: "Error when a file is moved without a path",
  },
});
