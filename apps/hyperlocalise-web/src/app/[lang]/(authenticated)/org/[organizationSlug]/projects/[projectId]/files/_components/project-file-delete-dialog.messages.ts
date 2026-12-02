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

export const projectFileDeleteDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete {filename}?",
    id: "6E823mMVo9",
    description: "Title of the dialog that confirms deleting a project file",
  },
  description: {
    defaultMessage:
      "This removes the file, its strings, and their translations in every locale from this project. You can't undo this.",
    id: "TaYVe0uJ/w",
    description: "Body of the dialog that confirms deleting a project file",
  },
  branchDescription: {
    defaultMessage:
      "This removes the file, its strings, and their translations in every locale from the {branch} branch. You can't undo this.",
    id: "iy2wzMZjzX",
    description: "Body of the dialog that confirms deleting a project file from one version branch",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "qKrjBCWYc1",
    description: "Button that closes the delete file dialog without deleting",
  },
  confirm: {
    defaultMessage: "Delete file",
    id: "LtR59KdwIy",
    description: "Button that confirms deleting a project file",
  },
  deleting: {
    defaultMessage: "Deleting…",
    id: "81exrtx/ZF",
    description: "Delete file button label while the file is being deleted",
  },
  deleted: {
    defaultMessage: "Deleted {filename}",
    id: "wnF6s0U9SA",
    description: "Toast shown after a project file is deleted",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete {filename}. Try again.",
    id: "QazU32bMOD",
    description: "Fallback error shown when deleting a project file fails",
  },
});
