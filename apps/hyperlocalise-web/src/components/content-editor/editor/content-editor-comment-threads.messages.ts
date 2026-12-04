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

export const contentEditorCommentThreadsMessages = defineMessages({
  reply: {
    defaultMessage: "Reply",
    id: "bnd4ZWXTF7",
    description: "Button that opens a reply box under a string comment",
  },
  replyPlaceholder: {
    defaultMessage: "Reply… Type @ to mention someone",
    id: "oI6mzSPxMO",
    description: "Placeholder in the reply box of a string comment thread",
  },
  commentPlaceholder: {
    defaultMessage: "Add a comment… Type @ to mention someone",
    id: "kbE2unLx9v",
    description: "Placeholder in the new comment box on a string, where people can be mentioned",
  },
  sendReply: {
    defaultMessage: "Send reply",
    id: "b9/wRyfnOp",
    description: "Button that posts a reply in a string comment thread",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "mVYJARIWC2",
    description: "Button that closes the reply box without posting",
  },
  resolve: {
    defaultMessage: "Resolve",
    id: "CI8PSGxMti",
    description: "Button that marks a string comment thread resolved",
  },
  reopen: {
    defaultMessage: "Reopen",
    id: "JwQPKUnHQn",
    description: "Button that reopens a resolved string comment thread",
  },
  resolved: {
    defaultMessage: "Resolved",
    id: "EKWzH0tIjT",
    description: "Badge on a resolved string comment thread",
  },
  resolvedBy: {
    defaultMessage: "Resolved by {name}",
    id: "+eRkcYkAVB",
    description: "Badge on a resolved string comment thread naming who resolved it",
  },
  reopenFailed: {
    defaultMessage: "Couldn't reopen the thread. Try again.",
    id: "aDqcdOHtcB",
    description: "Error when reopening a string comment thread fails",
  },
});
