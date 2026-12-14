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

export const projectFileMoveDialogMessages = defineMessages({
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
  cancel: {
    defaultMessage: "Cancel",
    id: "cADTjcFfhC",
    description: "Button that closes the rename or move file dialog without changes",
  },
  confirm: {
    defaultMessage: "Save path",
    id: "0M1x5TDUjm",
    description: "Button that renames or moves a project file to the new path",
  },
  moving: {
    defaultMessage: "Saving…",
    id: "SUVADC2hk/",
    description: "Rename or move file button label while the file is being moved",
  },
  moved: {
    defaultMessage: "Moved {filename} to {sourcePath}",
    id: "T8AqY1H4Bc",
    description: "Toast shown after a project file is renamed or moved",
  },
  moveFailed: {
    defaultMessage: "Couldn't move {filename}. Try again.",
    id: "8XFYu7Lja9",
    description: "Fallback error shown when renaming or moving a project file fails",
  },
});
