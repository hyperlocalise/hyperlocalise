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
    defaultMessage: "Delete this translation memory?",
    id: "mTFS3bx9ZS",
    description: "Title of the dialog that confirms deleting a translation memory",
  },
  description: {
    defaultMessage:
      "{memoryName} and its {count, plural, one {# entry} other {# entries}} will be deleted, and projects will stop using it. This cannot be undone.",
    id: "YDCJe/+V44",
    description: "Body of the dialog that confirms deleting a translation memory",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "JxDIcADEGb",
    description: "Button that closes the delete translation memory dialog without deleting",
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
    defaultMessage: "Unable to delete translation memory",
    id: "NgR2pR+0+a",
    description: "Fallback error when deleting a translation memory fails",
  },
});
