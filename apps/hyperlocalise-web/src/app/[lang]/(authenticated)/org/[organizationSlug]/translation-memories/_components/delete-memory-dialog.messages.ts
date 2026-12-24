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

export const deleteMemoryDialogMessages = defineMessages({
  title: {
    defaultMessage: "Delete {memoryName}?",
    id: "6qqMRa1JqL",
    description: "Title of the dialog that confirms deleting a translation memory",
  },
  description: {
    defaultMessage:
      "{count, plural, =0 {It has no entries.} one {Its # entry is deleted too.} other {Its # entries are deleted too.}}",
    id: "VLYUGzOXmG",
    description: "What deleting a translation memory takes with it, in the dialog that asks before",
  },
  affectedProjects: {
    defaultMessage:
      "{count, plural, one {# project} other {# projects}} will stop getting matches from it",
    id: "YvXT1VEkVc",
    description:
      "Title above the projects that use a translation memory, in the dialog that deletes it",
  },
  translationsStay: {
    defaultMessage: "Translations already in those projects stay as they are.",
    id: "i6UI07pTte",
    description:
      "Reassurance below the projects that use a translation memory, in the dialog that deletes it",
  },
  noProjects: {
    defaultMessage: "No project uses this memory.",
    id: "5svnVh7VM0",
    description:
      "Shown in the dialog that deletes a translation memory when no project is attached to it",
  },
  exportHint: {
    defaultMessage: "Want a copy? Export it before you delete it.",
    id: "nJrwOIdAwj",
    description:
      "Suggests exporting a translation memory before deleting it. Next to the Export first link",
  },
  exportFirst: {
    defaultMessage: "Export first",
    id: "n4LMOA8f+a",
    description:
      "Link in the delete translation memory dialog that opens the export instead of deleting",
  },
  confirm: {
    defaultMessage: "Delete memory",
    id: "6sDobY6Zph",
    description: "Button that permanently deletes a translation memory",
  },
  deleted: {
    defaultMessage: "Translation memory deleted",
    id: "dTpPiEXj9E",
    description: "Toast after a translation memory is deleted",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the translation memory",
    id: "LWBhGR/1Oj",
    description: "Fallback error when deleting a translation memory fails",
  },
});
