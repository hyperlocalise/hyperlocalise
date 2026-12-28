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

export const issueCommentMessages = defineMessages({
  agentDescription: {
    defaultMessage: "Finds context in your code",
    id: "ZjehoJyiuS",
    description: "Under the AI agent's name in the @ mention list of a query comment",
  },
  agentPickedUp: {
    defaultMessage: "Hyperlocalise is on it",
    id: "dFhRErhVsY",
    description: "What the eyes emoji means that the AI agent puts on a query comment it works on",
  },
  sectionTitle: {
    defaultMessage: "Comments",
    id: "kbpV8xkMoq",
    description: "Section title for issue discussion comments",
  },
  empty: {
    defaultMessage: "No comments or activity yet. Start the discussion.",
    id: "hMCKrgEEKW",
    description: "Empty state when an issue has no comments or activity",
  },
  assignedTo: {
    defaultMessage: "{actor} assigned to {assignee}",
    id: "DtRFjTA7Kk",
    description: "Activity line when an issue is assigned to another user",
  },
  assignedToSelf: {
    defaultMessage: "{actor} assigned to themselves",
    id: "x5jXClnMbS",
    description: "Activity line when an actor assigns an issue to themselves",
  },
  unassigned: {
    defaultMessage: "{actor} unassigned",
    id: "KFoEqCEp2d",
    description: "Activity line when an issue assignee is cleared",
  },
  issueCreated: {
    defaultMessage: "{actor} created the query",
    id: "vH4/BjEQhK",
    description: "Activity line when an issue is created",
  },
  statusChanged: {
    defaultMessage: "{actor} moved from {previousStatus} to {nextStatus}",
    id: "mWmRyMvedC",
    description: "Activity line when an issue status changes",
  },
  issueTypeChanged: {
    defaultMessage: "{actor} changed type from {previousIssueType} to {nextIssueType}",
    id: "b9pqYzF7KI",
    description: "Activity line when an issue type changes",
  },
  priorityChanged: {
    defaultMessage: "{actor} changed priority from {previousPriority} to {nextPriority}",
    id: "ByKnEF5329",
    description: "Activity line when an issue priority changes",
  },
  prioritySet: {
    defaultMessage: "{actor} set priority to {nextPriority}",
    id: "cVNMp4yAc9",
    description: "Activity line when an issue priority is set for the first time",
  },
  unknownActor: {
    defaultMessage: "Someone",
    id: "hFzuwtEzyB",
    description: "Fallback actor name for issue activity when author is missing",
  },
  unknownIssue: {
    defaultMessage: "another query",
    id: "nGsxsoRcuD",
    description: "Fallback name for a related issue when its title isn't available (cross-project)",
  },
  relationshipAddedRelated: {
    defaultMessage: "{actor} related this to {relatedIssue}",
    id: "G1T9+1x7MC",
    description: "Activity line when a related-issue relationship is added",
  },
  relationshipAddedBlocks: {
    defaultMessage: "{actor} marked this as blocking {relatedIssue}",
    id: "jYCKNw+LDl",
    description: "Activity line when a blocks relationship is added",
  },
  relationshipAddedBlockedBy: {
    defaultMessage: "{actor} marked this as blocked by {relatedIssue}",
    id: "yWn40N8bPb",
    description: "Activity line when a blocked-by relationship is added",
  },
  relationshipAddedDuplicateOf: {
    defaultMessage: "{actor} marked this as a duplicate of {relatedIssue}",
    id: "KDIMmNPAxL",
    description: "Activity line when a duplicate_of relationship is added",
  },
  relationshipRemovedRelated: {
    defaultMessage: "{actor} removed the related link to {relatedIssue}",
    id: "psXoqti6i8",
    description: "Activity line when a related-issue relationship is removed",
  },
  relationshipRemovedBlocks: {
    defaultMessage: "{actor} marked this as no longer blocking {relatedIssue}",
    id: "gTVgkDcRK6",
    description: "Activity line when a blocks relationship is removed",
  },
  relationshipRemovedBlockedBy: {
    defaultMessage: "{actor} marked this as no longer blocked by {relatedIssue}",
    id: "DzV7NQXkgD",
    description: "Activity line when a blocked-by relationship is removed",
  },
  relationshipRemovedDuplicateOf: {
    defaultMessage: "{actor} marked this as no longer a duplicate of {relatedIssue}",
    id: "+Qv1Pt0/I9",
    description: "Activity line when a duplicate_of relationship is removed",
  },
  relationshipRemovedDuplicate: {
    defaultMessage: "{actor} unmarked {relatedIssue} as a duplicate of this query",
    id: "O2XeQSXRbh",
    description: "Activity line when the inverse duplicate relationship is removed",
  },
  loadError: {
    defaultMessage: "Couldn't load comments.",
    id: "T9CP/LDMGQ",
    description: "Error when issue comments fail to load",
  },
  loadMore: {
    defaultMessage: "Load more comments",
    id: "ynWaUdVn9j",
    description: "Button to load the next page of issue discussion comments",
  },
  loadingMore: {
    defaultMessage: "Loading…",
    id: "xdQ4upYwW8",
    description: "Button label while more issue comments are loading",
  },
  reply: {
    defaultMessage: "Reply…",
    id: "kdC2NeT/dn",
    description: "Button at the end of a thread on a query that opens a box to write a reply",
  },
  edit: {
    defaultMessage: "Edit",
    id: "BxrsOsytU2",
    description: "Button to edit an issue comment",
  },
  delete: {
    defaultMessage: "Delete",
    id: "PFZxqLi3PC",
    description: "Button to delete an issue comment",
  },
  deleteConfirmTitle: {
    defaultMessage: "Delete the comment from {author}?",
    id: "R5ioBjZRdD",
    description: "Title for the delete issue comment confirmation dialog",
  },
  deleteConfirmDescription: {
    defaultMessage:
      "{count, plural, =0 {It has no replies yet. The query stays.} one {Its reply is deleted too. The query stays.} other {Its # replies are deleted too. The query stays.}}",
    id: "iXDtj6vKPN",
    description: "Description for the delete issue comment confirmation dialog",
  },
  deleteConfirmAction: {
    defaultMessage: "Delete comment",
    id: "ZSs7hAN64v",
    description: "Confirm button to permanently delete an issue comment",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the comment",
    id: "llvQDyopHW",
    description: "Error in the question that deletes an issue comment",
  },
  save: {
    defaultMessage: "Save",
    id: "WGdyHUxjsB",
    description: "Button to save an edited issue comment",
  },
  send: {
    defaultMessage: "Comment",
    id: "DHmuAvVCgl",
    description: "Button that posts a new comment on a query",
  },
  leaveCommentPlaceholder: {
    defaultMessage: "Add a comment…",
    id: "yy1XVlnxW1",
    description: "Placeholder of the box to write a comment on a query",
  },
  leaveReplyPlaceholder: {
    defaultMessage: "Write a reply…",
    id: "3N0rvgNlst",
    description: "Placeholder of the box to answer a comment on a query",
  },
  editPlaceholder: {
    defaultMessage: "Edit comment…",
    id: "nRQFI6PW+w",
    description: "Placeholder while editing an existing issue comment",
  },
  deleted: {
    defaultMessage: "Comment deleted",
    id: "TDO0IYa70X",
    description: "Toast after deleting an issue comment",
  },
  posted: {
    defaultMessage: "Comment posted",
    id: "CJ1Pudssld",
    description: "Toast after posting an issue comment",
  },
  agentName: {
    defaultMessage: "Agent",
    id: "+BIG9LZ8QO",
    description: "Badge beside an AI agent in the @ mention popover",
  },
  sendReply: {
    defaultMessage: "Reply",
    id: "NznBEedAkV",
    description: "Button that posts a reply to a comment on a query",
  },
  more: {
    defaultMessage: "More actions",
    id: "4oxL7eDFBF",
    description: "Button on a comment on a query that opens a menu with Edit and Delete",
  },
  sendFailed: {
    defaultMessage: "Couldn't post the comment",
    id: "mkGMN33KoM",
    description: "Shown under the box when a comment or a reply on a query could not be posted",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the comment",
    id: "0+QeAR4bRV",
    description: "Shown under the box when a changed comment on a query could not be saved",
  },
  unknownAuthor: {
    defaultMessage: "Unknown",
    id: "2tdCS1JobP",
    description: "Fallback author label when comment author is missing",
  },
});
