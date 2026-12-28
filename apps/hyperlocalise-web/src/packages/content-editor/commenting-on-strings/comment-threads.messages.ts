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
    defaultMessage: "Reply…",
    id: "mGg1c7xhUv",
    description:
      "Button at the end of a string comment thread that looks like a field and opens the reply box",
  },
  replyPlaceholder: {
    defaultMessage: "Write a reply…",
    id: "2PbVer7duI",
    description: "Placeholder in the reply box of a string comment thread",
  },
  commentPlaceholder: {
    defaultMessage: "Add a comment…",
    id: "Xq90vfKK+d",
    description: "Placeholder in the new comment box on a string, where people can be mentioned",
  },
  sendReply: {
    defaultMessage: "Reply",
    id: "vhH7POzHg4",
    description: "Button that posts a reply in a string comment thread",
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
  follow: {
    defaultMessage: "Follow",
    id: "b4JVXmUGpB",
    description:
      "Button that follows a string comment thread without writing in it, to hear of replies",
  },
  unfollow: {
    defaultMessage: "Unfollow",
    id: "gZh7eoR0KO",
    description: "Button that stops following a string comment thread",
  },
  followFailed: {
    defaultMessage: "Couldn't follow the thread. Try again.",
    id: "FnkGMpL7id",
    description: "Error when following a string comment thread fails",
  },
  unfollowFailed: {
    defaultMessage: "Couldn't unfollow the thread. Try again.",
    id: "DDjwIQHrpS",
    description: "Error when leaving a string comment thread fails",
  },
  replyFailed: {
    defaultMessage: "Couldn't send the reply",
    id: "8/DdNGYb5q",
    description:
      "Error when a reply to a string comment could not be sent. The text stays in the box",
  },
  readOnly: {
    defaultMessage: "You can read and follow, but not reply.",
    id: "SVmKWxeOk4",
    description: "Below the comments of a string for someone who may not write any",
  },
  readOnlyNoFollow: {
    defaultMessage: "You can read the comments, but not write one.",
    id: "k+631BEv/X",
    description: "Below the comments of a string for someone who may neither write nor follow",
  },
  more: {
    defaultMessage: "More actions",
    id: "vWRGkeANEg",
    description: "Button that opens the menu of a string comment",
  },
  reopenFailed: {
    defaultMessage: "Couldn't reopen the thread. Try again.",
    id: "aDqcdOHtcB",
    description: "Error when reopening a string comment thread fails",
  },
});
