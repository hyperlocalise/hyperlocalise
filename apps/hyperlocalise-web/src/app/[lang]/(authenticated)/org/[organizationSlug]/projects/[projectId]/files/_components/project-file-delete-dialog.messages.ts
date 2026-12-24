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
    defaultMessage: "Its strings go with it, and their translations in every language.",
    id: "kk9p1ksaZL",
    description: "Body of the dialog that confirms deleting a project file",
  },
  branchDescription: {
    defaultMessage:
      "It's deleted from the {branch} branch with its strings and their translations in every language. Other branches keep it.",
    id: "+qc7yrYoLu",
    description: "Body of the dialog that confirms deleting a project file from one version branch",
  },
  confirm: {
    defaultMessage: "Delete file",
    id: "LtR59KdwIy",
    description: "Button that confirms deleting a project file",
  },
  deleted: {
    defaultMessage: "Deleted {filename}",
    id: "wnF6s0U9SA",
    description: "Toast shown after a project file is deleted",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete {filename}",
    id: "qmHpzy2X5i",
    description: "In the question before deleting a file, when it fails",
  },
});
