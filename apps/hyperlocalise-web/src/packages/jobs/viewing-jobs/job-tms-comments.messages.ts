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

export const jobTmsCommentsMessages = defineMessages({
  failedToLoadComments: {
    defaultMessage: "Couldn't load the job comments ({status})",
    id: "uTy/IJanlB",
    description: "Error when the live TMS job comments request fails",
  },
  loadingComments: {
    defaultMessage: "Loading comments…",
    id: "TGDd0HMjmZ",
    description: "Loading state while job comments are fetching",
  },
  unableToLoadComments: {
    defaultMessage: "Couldn't load the job comments.",
    id: "TiqzSY96/F",
    description: "Error state when job comments fail to load",
  },
  noCommentsYet: {
    defaultMessage: "No comments yet.",
    id: "Gfqnzlgl6y",
    description: "Empty state when a job has no comments",
  },
  userLabel: {
    defaultMessage: "User {userId}",
    id: "qCfni2dOxG",
    description: "Comment author label when only a numeric user id is available",
  },
  timeSpentMinutes: {
    defaultMessage: "{minutes} min",
    id: "K2qrpmrlsF",
    description: "Time spent on a comment when under one hour",
  },
  timeSpentHours: {
    defaultMessage: "{hours} hr",
    id: "dC80UX3i75",
    description: "Time spent on a comment in whole hours",
  },
  timeSpentHoursMinutes: {
    defaultMessage: "{hours} hr {minutes} min",
    id: "FZJSisAX7z",
    description: "Time spent on a comment with hours and remaining minutes",
  },
  timeSpentLabel: {
    defaultMessage: "Time spent: {duration}",
    id: "zfKDF52Xgo",
    description: "Label showing how long was logged on a comment",
  },
});
