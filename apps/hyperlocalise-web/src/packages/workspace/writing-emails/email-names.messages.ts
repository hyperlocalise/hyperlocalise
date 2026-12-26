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
    defaultMessage: "Job assigned",
    id: "XvQXfEv2D4",
    description: "Name of the notification email people get when someone gets a job",
  },
  jobReadyForReview: {
    defaultMessage: "Job ready for review",
    id: "p7WNxPD+uc",
    description: "Name of the notification email people get when a job is ready for its reviewer",
  },
  jobOpened: {
    defaultMessage: "Job ready to start",
    id: "1KcU/3y7g9",
    description:
      "Name of the notification email people get when the step before a job is done, so the job can start",
  },
  jobAvailable: {
    defaultMessage: "Job open to claim",
    id: "hjNgdG5E0X",
    description:
      "Name of the notification email people get when a job is offered to several people, and one can take it",
  },
  jobUnclaimed: {
    defaultMessage: "Job without a taker",
    id: "YyeEle5S0I",
    description: "Name of the notification email people get when nobody has taken an offered job",
  },
  jobDeclined: {
    defaultMessage: "Job declined",
    id: "v4kJhY+RGL",
    description: "Name of the notification email people get when someone declined a job",
  },
  jobCompleted: {
    defaultMessage: "Job done",
    id: "SvKuBC5Jlf",
    description: "Name of the notification email people get when a job is done",
  },
  jobCancelled: {
    defaultMessage: "Job canceled",
    id: "rZZ9JU/H4+",
    description: "Name of the notification email people get when a job was canceled",
  },
  jobDueSoon: {
    defaultMessage: "Job due soon",
    id: "A+3oY85eHc",
    description: "Name of the notification email people get when a job is due soon",
  },
  jobOverdue: {
    defaultMessage: "Job overdue",
    id: "U/q395vrN9",
    description: "Name of the notification email people get when a job is overdue",
  },
  jobDueChanged: {
    defaultMessage: "Due date changed",
    id: "nzDxKOhrfZ",
    description: "Name of the notification email people get when the due date of a job changed",
  },
  jobMarkedUrgent: {
    defaultMessage: "Job marked as urgent",
    id: "INJuTkuDS7",
    description: "Name of the notification email people get when a job was marked as urgent",
  },
  jobLate: {
    defaultMessage: "Job running late",
    id: "Ib15Ox4j3l",
    description:
      "Name of the notification email people get when someone says that their job will be late",
  },
  jobFailed: {
    defaultMessage: "Job failed",
    id: "X8CKuEI3L4",
    description: "Name of the notification email people get when the work of a job failed",
  },
  sentBack: {
    defaultMessage: "Translation sent back",
    id: "A/mTCYsjur",
    description:
      "Name of the notification email people get when a reviewer sent a translation back",
  },
  sourceChanged: {
    defaultMessage: "Source text changed",
    id: "6w8D6ttDy0",
    description: "Name of the notification email people get when the source text of a job changed",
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
  uxAuditChanged: {
    defaultMessage: "New or fixed in a UX audit",
    id: "bQZ9+BSYzE",
    description:
      "Name of the notification email people get when a weekly UX audit finds problems that are new or fixed",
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
    defaultMessage: "Jobs",
    id: "t/UQziQ1dj",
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
