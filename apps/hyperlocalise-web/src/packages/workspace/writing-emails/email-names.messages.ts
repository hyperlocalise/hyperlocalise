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

export const emailNameMessages = defineMessages({
  jobAssigned: {
    defaultMessage: "Task assigned",
    id: "nbAf/1jI1R",
    description: "Name of the notification email people get when someone gets a task",
  },
  jobReadyForReview: {
    defaultMessage: "Task ready for review",
    id: "JphyXUZ0Ls",
    description: "Name of the notification email people get when a task is ready for its reviewer",
  },
  jobOpened: {
    defaultMessage: "Task ready to start",
    id: "bmvMfZmBFv",
    description:
      "Name of the notification email people get when the step before a task is done, so the task can start",
  },
  jobAvailable: {
    defaultMessage: "Task open to claim",
    id: "yHN7xTe3/b",
    description:
      "Name of the notification email people get when a task is offered to several people, and one can take it",
  },
  jobUnclaimed: {
    defaultMessage: "Task without a taker",
    id: "z+qVzkHSsX",
    description: "Name of the notification email people get when nobody has taken an offered task",
  },
  jobDeclined: {
    defaultMessage: "Task declined",
    id: "Kp0VFYFFMo",
    description: "Name of the notification email people get when someone declined a task",
  },
  jobCompleted: {
    defaultMessage: "Task done",
    id: "4B2U2DyJuu",
    description: "Name of the notification email people get when a task is done",
  },
  jobCancelled: {
    defaultMessage: "Task canceled",
    id: "S4vLj4q5/X",
    description: "Name of the notification email people get when a task was canceled",
  },
  jobDueSoon: {
    defaultMessage: "Task due soon",
    id: "u7+PjH/lTV",
    description: "Name of the notification email people get when a task is due soon",
  },
  jobOverdue: {
    defaultMessage: "Task overdue",
    id: "CBdbAAJcq2",
    description: "Name of the notification email people get when a task is overdue",
  },
  jobDueChanged: {
    defaultMessage: "Due date changed",
    id: "WPDuhEFhvc",
    description: "Name of the notification email people get when the due date of a task changed",
  },
  jobMarkedUrgent: {
    defaultMessage: "Task marked as urgent",
    id: "pGzmZFuxQ7",
    description: "Name of the notification email people get when a task was marked as urgent",
  },
  jobLate: {
    defaultMessage: "Task running late",
    id: "jSI22lb70f",
    description:
      "Name of the notification email people get when someone says that their task will be late",
  },
  jobFailed: {
    defaultMessage: "Task failed",
    id: "izJdSzPT3z",
    description: "Name of the notification email people get when the work of a task failed",
  },
  sentBack: {
    defaultMessage: "Translation sent back",
    id: "A/mTCYsjur",
    description:
      "Name of the notification email people get when a reviewer sent a translation back",
  },
  sourceChanged: {
    defaultMessage: "Source text changed",
    id: "z6rTgouyo/",
    description: "Name of the notification email people get when the source text of a task changed",
  },
  approvalRequested: {
    defaultMessage: "Approval requested",
    id: "ve4VODpI55",
    description: "Name of the notification email people get when someone is asked to approve",
  },
  approvalDueSoon: {
    defaultMessage: "Approval due soon",
    id: "xMCpUlB8oe",
    description: "Name of the notification email people get when an approval is due soon",
  },
  mentioned: {
    defaultMessage: "Mention",
    id: "B64rLxfbYA",
    description:
      "Name of the notification email people get when someone was mentioned in a comment",
  },
  comment: {
    defaultMessage: "New comment",
    id: "9KW/pxQAcj",
    description: "Name of the notification email people get when there is a new comment",
  },
  commentResolved: {
    defaultMessage: "Comments resolved",
    id: "zp8U1TiOgm",
    description:
      "Name of the notification email people get when someone resolves a comment thread they follow",
  },
  assigned: {
    defaultMessage: "Query assigned",
    id: "cjZ6PLO1p+",
    description: "Name of the notification email people get when someone gets a query to answer",
  },
  assigneeChanged: {
    defaultMessage: "Query handed over",
    id: "wncsugMbMv",
    description: "Name of the notification email people get when a query went to someone else",
  },
  statusChanged: {
    defaultMessage: "Query status changed",
    id: "cN19FZfyIj",
    description: "Name of the notification email people get when the status of a query changed",
  },
  queryAnswered: {
    defaultMessage: "Query answered",
    id: "QH3f58FF/t",
    description: "Name of the notification email people get when a query was answered",
  },
  sourceMistakeRaised: {
    defaultMessage: "Source mistake reported",
    id: "LpTbaX9wqj",
    description:
      "Name of the notification email people get when someone reported a mistake in the source text",
  },
  qaErrorsIncreased: {
    defaultMessage: "More QA errors",
    id: "FlIryQaOnk",
    description:
      "Name of the notification email people get when a project has more QA errors than before",
  },
  qaScanFailed: {
    defaultMessage: "QA scan failed",
    id: "uPA4ulsATD",
    description: "Name of the notification email people get when a QA scan failed",
  },
  glossaryProposalsWaiting: {
    defaultMessage: "Term suggestions waiting",
    id: "lrd1J11adN",
    description:
      "Name of the notification email people get when suggested glossary terms wait for a decision",
  },
  glossaryProposalApproved: {
    defaultMessage: "Term suggestion approved",
    id: "VkHMVdtrsD",
    description:
      "Name of the notification email people get when a suggested glossary term was approved",
  },
  glossaryProposalRejected: {
    defaultMessage: "Term suggestion rejected",
    id: "tejukSwagS",
    description:
      "Name of the notification email people get when a suggested glossary term was rejected",
  },
  guidelineSourceFailed: {
    defaultMessage: "Guideline not read",
    id: "oVmVuPQiDH",
    description:
      "Name of the notification email people get when a guideline document could not be read",
  },
  projectDueSoon: {
    defaultMessage: "Project due soon",
    id: "61U3rIO3qe",
    description: "Name of the notification email people get when a project is due soon",
  },
  projectOverdue: {
    defaultMessage: "Project overdue",
    id: "UOi/IhlEjB",
    description: "Name of the notification email people get when a project is overdue",
  },
  groupTasks: {
    defaultMessage: "Tasks",
    id: "6DGMyKbhfl",
    description: "Heading of a group of notification emails in the settings",
  },
  groupMentions: {
    defaultMessage: "Comments and mentions",
    id: "PrlfZYkW/z",
    description: "Heading of a group of notification emails in the settings",
  },
  groupQueries: {
    defaultMessage: "Queries",
    id: "vESKEv48ho",
    description: "Heading of a group of notification emails in the settings",
  },
  groupQa: {
    defaultMessage: "Quality checks",
    id: "nyfYayljiu",
    description: "Heading of a group of notification emails in the settings",
  },
  groupGlossaries: {
    defaultMessage: "Glossaries and guidelines",
    id: "TLwojf9w5G",
    description: "Heading of a group of notification emails in the settings",
  },
  groupProjects: {
    defaultMessage: "Projects",
    id: "N7QMl7BABV",
    description: "Heading of a group of notification emails in the settings",
  },
});
