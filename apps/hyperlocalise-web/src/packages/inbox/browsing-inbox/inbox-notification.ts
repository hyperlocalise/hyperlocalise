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
import type { InboxNotification } from "@/packages/inbox/following-updates/inbox-updates";
import type { IssuePriority } from "@/packages/queries/tracking-queries/issue-list-state";

/** What a notification is about. The app checks that this names every kind the database has. */
export type InboxNotificationType =
  | "assigned"
  | "mentioned"
  | "comment"
  /** Someone resolved a comment thread on a string that the reader follows (subject: the comment). */
  | "comment_resolved"
  | "status_changed"
  | "assignee_changed"
  | "source_mistake_raised"
  | "qa_errors_increased"
  | "qa_scan_failed"
  | "job_assigned"
  | "job_ready_for_review"
  | "job_opened"
  | "job_available"
  | "job_unclaimed"
  /** Someone declined a task, and nobody is left who could do it (subject: the task). */
  | "job_declined"
  | "job_completed"
  | "job_cancelled"
  | "job_due_soon"
  | "job_overdue"
  /** The task's due date was changed or removed; for its owner. */
  | "job_due_changed"
  /** A manager marked the task, or some of its files, as urgent; for its owner. */
  | "job_marked_urgent"
  /** A task the reader made is past its due date in someone else's hands (actor: its owner). */
  | "job_late"
  /** A job the reader started ended with an error. */
  | "job_failed"
  /** A reviewer sent a string back to the reader, its last translator (subject: the reason's comment). */
  | "sent_back"
  /**
   * The source text of approved strings the reader translated, has a task on or approved changed, so
   * they are in review again (subject: the project, or the task they reach the strings through).
   */
  | "source_changed"
  /** Someone answered the reader's query about a string of their task (subject: the task). */
  | "query_answered"
  /** A manager approved or rejected terms the reader proposed (subject: the glossary). */
  | "glossary_proposal_approved"
  | "glossary_proposal_rejected"
  /** Proposed terms wait for the reader's review: one unread for each glossary (subject: the glossary). */
  | "glossary_proposals_waiting"
  /** A workflow waits for the reader, or a team they are in, to approve (subject: the request). */
  | "approval_requested"
  /** The same request, when it is about to expire. It takes the place of the first notice. */
  | "approval_due_soon"
  /**
   * Runs of a workflow or automation the reader made fail (subject: the workflow or automation). Sent
   * once until a run works again.
   */
  | "run_failed"
  /**
   * A guideline's linked document can't be read any more (subject: the guideline). Sent once to the
   * people who manage guidelines, until a check works again.
   */
  | "guideline_source_failed"
  /** A project with open jobs is due within three days, or late; for who runs the projects. */
  | "project_due_soon"
  | "project_overdue"
  /** Little AI credit is left for the billing period, or none; for the admins. */
  | "ai_credit_low"
  | "ai_credit_used_up"
  /** AI credit could not be topped up by itself; for the admins. */
  | "auto_topup_failed"
  /** Someone who can't change the plan asks for more of it; for the admins. */
  | "plan_change_requested"
  /** A webhook was switched off, because too many deliveries in a row failed (subject: the webhook). */
  | "webhook_stopped"
  /** A project's content sync fails. Sent once until a sync works again (subject: the sync). */
  | "content_sync_failed";

export type InboxIssueNotification = {
  id: string;
  organizationId: string;
  /** Empty for what belongs to no project, such as a glossary, an approval request, AI credit or a plan request. */
  projectId: string;
  issueId: string | null;
  qaRunId?: string | null;
  jobId?: string | null;
  translationCommentId?: string | null;
  glossaryId?: string | null;
  priority: IssuePriority | null;
  type: InboxNotificationType;
  payload: {
    issueTitle: string;
    projectId?: string;
    errorCount?: number;
    errorsChange?: number;
    stringCount?: number;
    sourcePaths?: string[];
    branch?: string;
    errorCode?: string | null;
    /** `guideline_source_failed`: the guideline. */
    guidelineDocumentId?: string;
    visualWorkflowId?: string;
    automationId?: string;
    runId?: string;
    errorMessage?: string;
    /** `content_sync_failed`: the sync, and the service it reads from. */
    contentSyncId?: string;
    syncProvider?: string;
    /** `project_due_soon` and `project_overdue`: jobs that are not done yet. */
    openJobCount?: number;
    /** `plan_change_requested`: what is asked for, the plan, and how much of it was used. */
    planFeatureId?: string;
    planName?: string;
    planUsed?: number;
    planLimit?: number;
    commentId?: string;
    commentExcerpt?: string;
    previousStatus?: string;
    nextStatus?: string;
    previousAssigneeUserId?: string | null;
    nextAssigneeUserId?: string | null;
    jobKind?: string;
    dueAt?: string | null;
    interactionId?: string;
    targetLocale?: string | null;
    targetLocales?: string[];
    translationKeyId?: string;
    externalStringId?: string;
    sourcePath?: string;
    threadCommentId?: string;
    glossaryId?: string;
    glossaryName?: string;
    conceptId?: string;
    proposalCount?: number;
    reasonCode?: string;
    reviewNote?: string;
    declineReason?: string;
    previousDueAt?: string | null;
    urgent?: boolean;
    urgentFiles?: { id: string; path: string }[];
  };
  actor: {
    /** Absent from an older go-svc, which knows only people. */
    kind?: "user" | "agent";
    /** Empty for the agent. */
    userId: string;
    displayName: string;
    email: string | null;
    avatarUrl: string | null;
  } | null;
  /** The task as it is now. Missing from a go-svc that does not send it yet. */
  task?: InboxNotification["task"];
  /** A string sent back still waits for its fix. Null for every other kind. */
  needsFix?: boolean | null;
  approval?: InboxNotification["approval"];
  readAt: string | null;
  createdAt: string;
};
