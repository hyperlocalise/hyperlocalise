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
import type { MessageDescriptor } from "react-intl";

import { emailNameMessages as messages } from "./email-names.messages";

/** The emails that can be in a workspace's own words, by what they are about. */
export const EMAIL_GROUPS = [
  {
    id: "tasks",
    title: messages.groupTasks,
    types: [
      "job_assigned",
      "job_ready_for_review",
      "job_opened",
      "job_available",
      "job_unclaimed",
      "job_declined",
      "job_completed",
      "job_cancelled",
      "job_due_soon",
      "job_overdue",
      "job_due_changed",
      "job_marked_urgent",
      "job_late",
      "job_failed",
      "sent_back",
      "source_changed",
      "approval_requested",
      "approval_due_soon",
    ],
  },
  {
    id: "mentions",
    title: messages.groupMentions,
    types: ["mentioned", "comment", "comment_resolved"],
  },
  {
    id: "queries",
    title: messages.groupQueries,
    types: [
      "assigned",
      "assignee_changed",
      "status_changed",
      "query_answered",
      "source_mistake_raised",
    ],
  },
  {
    id: "qa",
    title: messages.groupQa,
    types: ["qa_errors_increased", "qa_scan_failed", "ux_audit_changed"],
  },
  {
    id: "glossaries",
    title: messages.groupGlossaries,
    types: [
      "glossary_proposals_waiting",
      "glossary_proposal_approved",
      "glossary_proposal_rejected",
      "guideline_source_failed",
    ],
  },
  {
    id: "projects",
    title: messages.groupProjects,
    types: ["project_due_soon", "project_overdue"],
  },
] as const;

export type EmailType = (typeof EMAIL_GROUPS)[number]["types"][number];

export const EMAIL_NAMES: Record<EmailType, MessageDescriptor> = {
  job_assigned: messages.jobAssigned,
  job_ready_for_review: messages.jobReadyForReview,
  job_opened: messages.jobOpened,
  job_available: messages.jobAvailable,
  job_unclaimed: messages.jobUnclaimed,
  job_declined: messages.jobDeclined,
  job_completed: messages.jobCompleted,
  job_cancelled: messages.jobCancelled,
  job_due_soon: messages.jobDueSoon,
  job_overdue: messages.jobOverdue,
  job_due_changed: messages.jobDueChanged,
  job_marked_urgent: messages.jobMarkedUrgent,
  job_late: messages.jobLate,
  job_failed: messages.jobFailed,
  sent_back: messages.sentBack,
  source_changed: messages.sourceChanged,
  approval_requested: messages.approvalRequested,
  approval_due_soon: messages.approvalDueSoon,
  mentioned: messages.mentioned,
  comment: messages.comment,
  comment_resolved: messages.commentResolved,
  assigned: messages.assigned,
  assignee_changed: messages.assigneeChanged,
  status_changed: messages.statusChanged,
  query_answered: messages.queryAnswered,
  source_mistake_raised: messages.sourceMistakeRaised,
  qa_errors_increased: messages.qaErrorsIncreased,
  qa_scan_failed: messages.qaScanFailed,
  ux_audit_changed: messages.uxAuditChanged,
  glossary_proposals_waiting: messages.glossaryProposalsWaiting,
  glossary_proposal_approved: messages.glossaryProposalApproved,
  glossary_proposal_rejected: messages.glossaryProposalRejected,
  guideline_source_failed: messages.guidelineSourceFailed,
  project_due_soon: messages.projectDueSoon,
  project_overdue: messages.projectOverdue,
};
