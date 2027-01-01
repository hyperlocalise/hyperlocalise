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

export const jobCommentsMessages = defineMessages({
  heading: {
    defaultMessage: "Comments",
    id: "lTkKiX/jhI",
    description: "Heading above what people write to each other on a job's page",
  },
  readers: {
    defaultMessage: "Everyone on this job sees these",
    id: "0MF81FNnNu",
    description:
      "Beside the heading of a job's comments, for the team. Outside vendors who work on the job read the comments too",
  },
  empty: {
    defaultMessage: "No comments yet. Ask about this job or leave a note for the next person.",
    id: "WxYIlw/6iu",
    description: "In place of a job's comments while there are none",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the comments",
    id: "tsZ+DzCAoC",
    description: "In place of a job's comments when they did not load",
  },
  placeholder: {
    defaultMessage: "Add a comment…",
    id: "ODHdysmwFU",
    description: "Placeholder of the box to write a comment on a job",
  },
  send: {
    defaultMessage: "Comment",
    id: "CFgv0FJ3uV",
    description: "Button that posts a new comment on a job",
  },
  posted: {
    defaultMessage: "Posted",
    id: "GctZo2/uz0",
    description: "Shown for a moment beside the box once a comment on a job is saved",
  },
  reply: {
    defaultMessage: "Reply…",
    id: "PQ7b37zFON",
    description: "Button at the end of a thread on a job that opens a box to write a reply",
  },
  replyPlaceholder: {
    defaultMessage: "Write a reply…",
    id: "FMPXFmw4hD",
    description: "Placeholder of the box to write a reply to a comment on a job",
  },
  sendReply: {
    defaultMessage: "Reply",
    id: "3pxximharH",
    description: "Button that posts a reply to a comment on a job",
  },
  sendFailed: {
    defaultMessage: "Couldn't post the comment",
    id: "+BUC9sliMB",
    description: "Above the box when a comment on a job was not saved. The text stays in the box",
  },
  more: {
    defaultMessage: "More actions",
    id: "9GWcaOL1eG",
    description: "Name of the button that opens the menu of a comment on a job",
  },
  edit: {
    defaultMessage: "Edit",
    id: "FAvc946Q/m",
    description: "Menu item that lets someone change their comment on a job",
  },
  delete: {
    defaultMessage: "Delete",
    id: "1bCHHRoHTC",
    description: "Menu item that deletes a comment on a job",
  },
  deleted: {
    defaultMessage: "Deleted",
    id: "GSPqVD6NUf",
    description: "Shown for a moment on a comment on a job that was just deleted",
  },
  deleteTitle: {
    defaultMessage: "Delete the comment from {author}?",
    id: "rU+GfEcQUP",
    description: "Question before a comment on a job is deleted",
  },
  deleteDescription: {
    defaultMessage:
      "{count, plural, =0 {It has no replies. The job stays.} one {Its reply is deleted too. The job stays.} other {Its # replies are deleted too. The job stays.}}",
    id: "zXqwn1dbCz",
    description: "Below the question that deletes a comment on a job. {count} is its replies",
  },
  deleteConfirm: {
    defaultMessage: "Delete comment",
    id: "gjgQWM8bAZ",
    description: "Button that deletes a comment on a job for good",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the comment",
    id: "mNdqJCgvNC",
    description: "In the question that deletes a comment on a job, when it was not deleted",
  },
  unknownAuthor: {
    defaultMessage: "someone",
    id: "9EhWJn/1cB",
    description:
      "In 'Delete the comment from someone?', when the name of who wrote a comment on a job is not known",
  },
});
