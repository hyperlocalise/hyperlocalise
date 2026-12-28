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

export const commentsMessages = defineMessages({
  comments: {
    defaultMessage: "Comments",
    id: "3bgw2z94hj",
    description: "Section heading for reviewer comments on the current segment",
  },
  noComments: {
    defaultMessage: "No comments yet. Ask about this string, or leave a note for the reviewer.",
    id: "51EtCx8Psh",
    description: "Empty state for the segment comments section",
  },
  commentPlaceholder: {
    defaultMessage: "Add a comment...",
    id: "9bSARO1BLR",
    description: "Placeholder for the segment comment input",
  },
  addComment: {
    defaultMessage: "Comment",
    id: "op0+DGKRTT",
    description: "Button to submit a new segment comment",
  },
  commentIssueLabel: {
    defaultMessage: "Issue",
    id: "rfurrkqR11",
    description: "Badge label for an unresolved TMS issue on a segment",
  },
  resolvedIssueLabel: {
    defaultMessage: "Resolved issue",
    id: "Np7bmhI13a",
    description: "Status of a comment that is a resolved issue in the connected TMS",
  },
  postingComment: {
    defaultMessage: "Posting…",
    id: "j+ggKPYEzH",
    description: "Button label while a segment comment is being posted to the TMS",
  },
  commentTypeComment: {
    defaultMessage: "Comment",
    id: "yn7Eufu4t+",
    description: "Toggle option to post a plain comment to Crowdin",
  },
  commentTypeIssue: {
    defaultMessage: "Issue",
    id: "qHwoyBJJm0",
    description: "Toggle option to raise a Crowdin issue on the current segment",
  },
  addIssue: {
    defaultMessage: "Raise issue",
    id: "cIUvYdnnCL",
    description: "Button to submit a new Crowdin issue on the current segment",
  },
  resolveIssue: {
    defaultMessage: "Resolve",
    id: "gOG3lApYkM",
    description: "Button to mark a Crowdin issue comment as resolved",
  },
  resolvingIssue: {
    defaultMessage: "Resolving…",
    id: "E8rEmEqTpX",
    description: "Button label while a Crowdin issue is being resolved",
  },
  issueTypeLabel: {
    defaultMessage: "Issue type",
    id: "t/OSX7F5nd",
    description: "Label for the Crowdin issue type selector",
  },
});
