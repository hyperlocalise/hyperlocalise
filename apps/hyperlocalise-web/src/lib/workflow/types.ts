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
import type { UserNotificationEmailFormat } from "@/lib/database/schema/issue-sheet";

export type JobEventData<Kind extends string, Type extends string = string> = {
  kind: Kind;
  jobId: string;
  projectId: string;
  type: Type;
};

export type TranslationJobEventData = JobEventData<"translation", "string" | "file" | "keys"> & {
  knowledgeMemoryEnabled?: boolean;
  /** File jobs: run only these of the job's languages, for a retry of the ones left. */
  targetLocales?: string[];
};

export type ReviewJobEventData = JobEventData<"review", "native">;

export type GitHubReviewTriggerType = "pull_request" | "mention";

export type GitHubReviewRequestedEventData = {
  checkRunName: string;
  reviewKey: string;
  installationId: number;
  repositoryOwner: string;
  repositoryName: string;
  repositoryFullName: string;
  pullRequestNumber: number;
  headSha: string;
  baseSha: string | null;
  trigger: {
    type: GitHubReviewTriggerType;
    event: string;
    action: string;
    deliveryId: string | null;
    commentId: number | null;
  };
};

export type JobQueue<Event> = {
  enqueue(event: Event): Promise<{ ids: string[] }>;
};

export type EmailAgentTaskAttachment = {
  id: string;
  filename: string;
  contentType: string;
  downloadUrl: string;
};

export type EmailAgentTask = {
  kind: "translate";
  jobId: string;
  requestId: string;
  senderEmail: string;
  subject: string;
  originalMessageId: string;
  inboundEmailAddress: string;
  inputs: {
    attachments: [EmailAgentTaskAttachment];
  };
  parameters: {
    translate: {
      sourceLocale: string | null;
      targetLocale: string;
      instructions: string | null;
    };
  };
  replyPolicy: {
    type: "threaded_email";
  };
};

export type EmailAgentTaskQueue = JobQueue<EmailAgentTask>;

export type RepositoryAgentTaskQueue = JobQueue<
  import("@/lib/agents/repository-agent-task").RepositoryAgentTask
>;

export type GithubPullRequestReviewTrigger = "auto_review" | "mention";

export type GithubPullRequestReviewTask = {
  organizationId: string;
  githubInstallationId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
  headSha: string;
  baseSha: string | null;
  additionalPrompt: string;
  trigger: GithubPullRequestReviewTrigger;
};

export type GithubPullRequestReviewQueue = JobQueue<GithubPullRequestReviewTask>;

export type ProviderAgentTranslationEventData = {
  agentRunId: string;
  organizationId: string;
};

export type ProviderAgentTranslationQueue = JobQueue<ProviderAgentTranslationEventData>;

export type ProviderAgentQaEventData = {
  agentRunId: string;
  organizationId: string;
};

export type ProviderAgentQaQueue = JobQueue<ProviderAgentQaEventData>;

export type ProviderAgentCommentEventData = {
  agentRunId: string;
  organizationId: string;
};

export type ProviderAgentCommentQueue = JobQueue<ProviderAgentCommentEventData>;

export type IssueAgentReplyEventData = {
  replyId: string;
  organizationId: string;
  /** Which try this is. A later retry makes the earlier one stop. */
  attempt: number;
};

export type IssueAgentReplyQueue = JobQueue<IssueAgentReplyEventData>;

export type ProviderAgentWritebackEventData = {
  agentRunId: string;
  organizationId: string;
};

export type ProviderAgentWritebackQueue = JobQueue<ProviderAgentWritebackEventData>;

export type GithubRepositoryAutomationQueue = JobQueue<{
  jobId: string;
}>;

export type WorkspaceAutomationExecutionEventData = {
  workspaceAutomationRunId: string;
  organizationId: string;
};

export type WorkspaceAutomationExecutionQueue = JobQueue<WorkspaceAutomationExecutionEventData>;

export type VisualWorkflowExecutionEventData = {
  visualWorkflowRunId: string;
  visualWorkflowId: string;
  organizationId: string;
};

export type VisualWorkflowExecutionQueue = JobQueue<VisualWorkflowExecutionEventData>;

export type SourceFileIngestEventData = {
  sourceFileVersionId: string;
  organizationId: string;
  projectId: string;
  storedFileId: string;
  sourcePath: string;
  targetAutomationId?: string;
  /** Re-keys an existing upload, so upload automations must not run again. */
  reingest?: boolean;
};

export type SourceFileIngestQueue = JobQueue<SourceFileIngestEventData>;

export type TranslationFileImportEventData = {
  organizationId: string;
  projectId: string;
  storedFileId: string;
  sourcePath: string;
  targetLocale: string;
  actorUserId?: string | null;
  /** Native version branch; persist defaults to main when omitted. */
  branchName?: string | null;
  /**
   * What the import does: approve changed rows (the default when omitted), approve every row,
   * or put changed rows in review.
   */
  importStatus?: "approve_changed" | "approved" | "needs_review";
  /** Name of the uploaded file. An XLIFF upload is read as XLIFF whatever the source format. */
  translationFilename?: string;
  /**
   * Set for a file a person uploads: hidden, locked and equal-to-source strings and approved
   * translations are skipped unless these allow them.
   */
  protections?: { allowEqualToSource?: boolean; overwriteApproved?: boolean };
};

export type TranslationFileImportQueue = JobQueue<TranslationFileImportEventData>;

/** A project translation build to render and zip in the background. */
export type TranslationBuildEventData = {
  organizationId: string;
  projectId: string;
  buildId: string;
};

export type TranslationBuildQueue = JobQueue<TranslationBuildEventData>;

/** Pre-rendered Issue Sheet Inbox email for the Resend delivery workflow. */
export type IssueNotificationEmailEventData = {
  kind: "issue_notification_email";
  recipientUserId: string;
  emailFormat: UserNotificationEmailFormat;
  to: string;
  subject: string;
  html: string;
  text: string;
  notificationIds: string[];
};

export type IssueNotificationEmailQueue = JobQueue<IssueNotificationEmailEventData>;

export type LocalisationAuditQueue = JobQueue<{
  auditId: string;
  attemptNumber: number;
}>;

export type LocalisationDeepAuditQueue = JobQueue<{
  runId: string;
}>;

export type EngineSetupQueue = JobQueue<{
  runId: string;
}>;

export type TranslationQaScanEventData = {
  runId: string;
  organizationId: string;
  projectId: string;
  /**
   * The run's lease when this workflow started. Steps write only while the run still holds it,
   * so a workflow superseded by a resume stops. Absent on events queued before leases.
   */
  leaseId?: string;
};

export type TranslationQaScanQueue = JobQueue<TranslationQaScanEventData>;

export type ProjectContentSyncEventData = {
  organizationId: string;
  runId: string;
};

export type ProjectContentSyncQueue = JobQueue<ProjectContentSyncEventData>;

export type LocalisationAuditReportEmailQueue = JobQueue<{
  leadId: string;
  token?: string;
}>;
