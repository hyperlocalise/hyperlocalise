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

export const ACTIVITY_ACTOR_KINDS = ["user", "system", "agent", "api_key"] as const;

/**
 * The step of a task for people on job events: translate, post-edit (`edit`) or proofread. Post-edit
 * and proofread tasks are both stored as proofread jobs, and a translate task as a translation job,
 * so `kind` alone cannot tell them apart. Left out for every other job.
 */
export type ActivityTaskStep = "translate" | "edit" | "proofread";

/**
 * How a task for people is given out (docs/adr/2026-12-05-task-audiences-design.md): counts and
 * role names only, so no names or emails reach the log.
 */
export type ActivityTaskAssignment = {
  mode: "direct" | "claim" | "auto";
  people: number;
  teams: number;
  roles: readonly string[];
};
export type ActivityActorKind = (typeof ACTIVITY_ACTOR_KINDS)[number];

export const ACTIVITY_TARGET_KINDS = [
  "organization",
  "invitation",
  "membership",
  "personal_access_token",
  "organization_api_key",
  "integration",
  "project",
  "glossary",
  "translation_memory",
  "job",
  "automation",
  "visual_workflow",
  "query",
  "file",
  "string_segment",
  "dictionary",
  "linked_domain",
  "webhook_endpoint",
  "notification_email",
  "cdn_destination",
  "ota_distribution",
  "hyperlab_experiment",
  "team",
  "guideline_document",
  "project_template",
] as const;
export type ActivityTargetKind = (typeof ACTIVITY_TARGET_KINDS)[number];

export const V1_ACTIVITY_EVENT_TYPES = [
  "member_invited",
  "member_invite_resent",
  "member_invite_revoked",
  "member_joined",
  "member_role_changed",
  "member_removed",
  "member_left",
  "workspace_updated",
  "workspace_archived",
  "personal_access_token_created",
  "personal_access_token_revoked",
  "integration_connected",
  "integration_disconnected",
  "integration_credential_revealed",
  "integration_credential_rotated",
  "project_created",
  "project_deleted",
  "project_settings_changed",
  "project_strings_updated",
  "glossary_created",
  "glossary_deleted",
  "glossary_imported",
  "glossary_exported",
  "glossary_project_attached",
  "glossary_project_detached",
  "translation_memory_created",
  "translation_memory_deleted",
  "translation_memory_imported",
  "translation_memory_exported",
  "translation_memory_entries_deleted",
  "translation_memory_project_attached",
  "translation_memory_project_detached",
  "translation_memory_promoted",
  "translation_memory_action_rejected",
] as const;
export type V1ActivityEventType = (typeof V1_ACTIVITY_EVENT_TYPES)[number];

export const ORGANIZATION_API_KEY_ACTIVITY_EVENT_TYPES = [
  "organization_api_key_created",
  "organization_api_key_revoked",
] as const;
export type OrganizationApiKeyActivityEventType =
  (typeof ORGANIZATION_API_KEY_ACTIVITY_EVENT_TYPES)[number];

export const LATER_ACTIVITY_EVENT_TYPES = [
  "job_created",
  "job_cancelled",
  "job_deleted",
  "job_failed",
  "job_updated",
  "job_retried",
  "job_completed",
  "job_opened",
  "job_reopened",
  "job_claimed",
  "job_released",
  "job_accepted",
  "job_declined",
  "job_reference_file_opened",
  "activity_log_exported",
  "automation_created",
  "automation_deleted",
  "automation_run_started",
  "automation_enabled",
  "automation_disabled",
] as const;
export type LaterActivityEventType = (typeof LATER_ACTIVITY_EVENT_TYPES)[number];

export const VISUAL_WORKFLOW_ACTIVITY_EVENT_TYPES = [
  "visual_workflow_created",
  "visual_workflow_deleted",
  "visual_workflow_published",
  "visual_workflow_enabled",
  "visual_workflow_disabled",
  "visual_workflow_run_started",
  "visual_workflow_approval_requested",
  "visual_workflow_approval_decided",
] as const;
export type VisualWorkflowActivityEventType = (typeof VISUAL_WORKFLOW_ACTIVITY_EVENT_TYPES)[number];

export const QUERY_ACTIVITY_EVENT_TYPES = [
  "query_created",
  "query_deleted",
  "query_imported",
] as const;
export type QueryActivityEventType = (typeof QUERY_ACTIVITY_EVENT_TYPES)[number];

export const DICTIONARY_ACTIVITY_EVENT_TYPES = [
  "dictionary_created",
  "dictionary_deleted",
  "dictionary_imported",
  "dictionary_project_attached",
  "dictionary_words_added",
  "dictionary_words_removed",
  "dictionary_words_moved",
  "dictionary_word_match_case_changed",
  "dictionary_updated",
  "dictionary_status_changed",
] as const;
export type DictionaryActivityEventType = (typeof DICTIONARY_ACTIVITY_EVENT_TYPES)[number];

export const LINKED_DOMAIN_ACTIVITY_EVENT_TYPES = [
  "linked_domain_created",
  "linked_domain_verified",
  "linked_domain_cancelled",
  "linked_domain_markets_changed",
] as const;
export type LinkedDomainActivityEventType = (typeof LINKED_DOMAIN_ACTIVITY_EVENT_TYPES)[number];

export const FILE_SEGMENT_ACTIVITY_EVENT_TYPES = [
  "file_uploaded",
  "file_translations_imported",
  "string_segment_translation_updated",
  "string_segment_approved",
  "string_segment_status_changed",
  "string_segment_hidden",
  "string_segment_unhidden",
  "string_segment_source_approved",
  "string_segment_source_review_requested",
  "string_segment_locked",
  "string_segment_unlocked",
  "string_segment_commented",
  "string_segment_comments_deleted",
  "string_segment_qa_finding_ignored",
  "string_segment_qa_finding_reopened",
  "string_segment_qa_error_marked",
  "string_segment_qa_error_removed",
  "string_segment_qa_finding_reclassified",
] as const;
export type FileSegmentActivityEventType = (typeof FILE_SEGMENT_ACTIVITY_EVENT_TYPES)[number];

export const CONFIGURATION_ACTIVITY_EVENT_TYPES = [
  "webhook_endpoint_created",
  "webhook_endpoint_updated",
  "webhook_endpoint_deleted",
  "webhook_endpoint_secret_rotated",
  "notification_email_updated",
  "cdn_destination_created",
  "cdn_destination_updated",
  "cdn_destination_deleted",
  "ota_distribution_created",
  "ota_distribution_updated",
  "ota_distribution_released",
  "ota_distribution_rotated",
  "ota_distribution_moved",
  "ota_distribution_revoked",
  "hyperlab_experiment_created",
  "hyperlab_experiment_updated",
  "hyperlab_experiment_status_changed",
  "hyperlab_experiment_deleted",
  "tms_agent_automation_updated",
  "tms_agent_automation_removed",
  "team_created",
  "team_updated",
  "team_deleted",
  "team_member_added",
  "team_member_removed",
  "project_access_granted",
  "project_access_updated",
  "project_access_revoked",
  "dictionary_project_detached",
  "guideline_document_uploaded",
  "guideline_document_updated",
  "guideline_document_deleted",
  "guideline_document_linked",
  "guideline_document_unlinked",
  "guideline_document_source_changed",
  "guideline_document_source_failed",
  "guideline_document_project_attached",
  "guideline_document_project_detached",
  "project_branch_created",
  "project_branch_updated",
  "project_branch_deleted",
  "project_branch_merged",
  "project_branch_synced",
  "translations_reverted",
  "project_template_created",
  "project_template_updated",
  "project_template_deleted",
  "linked_domain_project_changed",
] as const;
export type ConfigurationActivityEventType = (typeof CONFIGURATION_ACTIVITY_EVENT_TYPES)[number];

export const IMPLEMENTED_ACTIVITY_EVENT_TYPES = [
  ...V1_ACTIVITY_EVENT_TYPES,
  ...ORGANIZATION_API_KEY_ACTIVITY_EVENT_TYPES,
  ...LATER_ACTIVITY_EVENT_TYPES,
  ...VISUAL_WORKFLOW_ACTIVITY_EVENT_TYPES,
  ...QUERY_ACTIVITY_EVENT_TYPES,
  ...FILE_SEGMENT_ACTIVITY_EVENT_TYPES,
  ...DICTIONARY_ACTIVITY_EVENT_TYPES,
  ...LINKED_DOMAIN_ACTIVITY_EVENT_TYPES,
  ...CONFIGURATION_ACTIVITY_EVENT_TYPES,
] as const;
export type ImplementedActivityEventType = (typeof IMPLEMENTED_ACTIVITY_EVENT_TYPES)[number];

export type ActivityEventType =
  | V1ActivityEventType
  | OrganizationApiKeyActivityEventType
  | LaterActivityEventType
  | VisualWorkflowActivityEventType
  | QueryActivityEventType
  | FileSegmentActivityEventType
  | DictionaryActivityEventType
  | LinkedDomainActivityEventType
  | ConfigurationActivityEventType;

export type ActivityMembershipRole =
  | "admin"
  | "localization_manager"
  | "developer"
  | "reviewer"
  | "translator"
  | "member";

type SafeResourcePayload = {
  resourceId: string;
  name?: string;
  source?: string;
  providerKind?: string;
};

type ImportExportPayload = {
  resourceId: string;
  batchId?: string;
  itemCount?: number;
  fileName?: string;
};

type AttachmentPayload = {
  projectId: string;
  resourceId: string;
};

/** Words added to or removed from one locale. `words` holds at most the first few. */
type DictionaryWordsPayload = {
  resourceId: string;
  locale: string;
  words: string[];
  itemCount: number;
};

type FileActivityPayload = {
  fileName: string;
  name: string;
  projectId: string;
  sourcePath: string;
  storedFileId?: string;
  versionId?: string;
};

type WebhookEndpointPayload = {
  changedFields?: readonly string[];
  resourceId: string;
};

type NotificationEmailPayload = {
  /** Whether the email now has the workspace's own words. */
  custom: boolean;
  locale: string;
};

type CdnDestinationPayload = {
  changedFields?: readonly string[];
  name?: string;
  resourceId: string;
};

type OtaDistributionPayload = {
  changedFields?: readonly string[];
  name?: string;
  projectId: string;
  resourceId: string;
};

type HyperlabExperimentPayload = {
  changedFields?: readonly string[];
  /** What part of the experiment changed, when it was not the experiment's own settings. */
  part?: "variants" | "traffic" | "flags" | "packs";
  resourceId: string;
  status?: string;
  previousStatus?: string;
};

type TmsAgentAutomationPayload = {
  projectId?: string;
  providerCredentialId?: string;
  scope: "organization" | "project" | "provider_credential";
};

type TeamPayload = {
  aiDisabled?: boolean;
  changedFields?: readonly string[];
  name?: string;
  teamId: string;
};

type TeamMemberPayload = {
  memberUserId: string;
  role?: string;
  teamId: string;
};

type ProjectAccessGrantPayload = {
  grantId: string;
  locales: readonly string[];
  principalKind: "team" | "user";
  projectId: string;
  role: string;
  teamId?: string;
  workosUserId?: string;
};

type ProjectBranchPayload = {
  branchName: string;
  changedFields?: readonly string[];
  projectId: string;
  targetBranchName?: string;
};

/** One undo of everything an operation wrote. go-svc writes it (`internal/translationundo`). */
type TranslationsRevertedPayload = {
  projectId: string;
  operationId: string;
  revertedOperationId: string;
  /** Set when the undone operation was a job. */
  jobId?: string;
  /** Set when only one language was undone. */
  targetLocale?: string;
  restoredCount: number;
  skippedChangedCount: number;
  skippedLockedCount: number;
  skippedSourceReviewCount: number;
};

type LinkedDomainProjectPayload = {
  name?: string;
  projectId: string | null;
  resourceId: string;
};

type StringSegmentActivityPayload = {
  fileName: string;
  itemCount?: number;
  name: string;
  projectId: string;
  segmentId: string;
  /** Every segment in a bulk hide or lock. Absent when the event is a single segment. */
  segmentIds?: readonly string[];
  sourcePath: string;
  targetLocale?: string;
};

/** A QA reviewer action on one string in one locale. Ids and check types only, no text. */
type StringSegmentQaActivityPayload = {
  checkTypes: readonly string[];
  fileName?: string;
  itemCount?: number;
  name?: string;
  projectId: string;
  segmentId: string;
  sourcePath?: string;
  targetLocale: string;
};

export type ActivityPayloadByEventType = {
  member_invited: {
    invitationId: string;
    membershipId: string;
  };
  member_invite_resent: {
    invitationId: string;
  };
  member_invite_revoked: {
    invitationId: string;
  };
  member_joined: {
    memberUserId: string;
    membershipId: string;
    role: ActivityMembershipRole;
  };
  member_role_changed: {
    memberUserId: string;
    membershipId: string;
    previousRole: ActivityMembershipRole;
    nextRole: ActivityMembershipRole;
  };
  member_removed: {
    memberUserId: string;
    membershipId: string;
  };
  member_left: {
    memberUserId: string;
    membershipId: string;
  };
  workspace_updated: {
    aiDisabled?: boolean;
    changedFields: readonly string[];
    previousName?: string;
    nextName?: string;
  };
  workspace_archived: {
    lifecycleStatus: "archived";
  };
  personal_access_token_created: {
    keyPrefix: string;
    permissions: readonly string[];
    tokenId: string;
  };
  personal_access_token_revoked: {
    keyPrefix: string;
    reason: "manual" | "membership_removed";
    tokenId: string;
  };
  organization_api_key_created: {
    apiKeyId: string;
    keyPrefix: string;
    name: string;
    permissions: readonly string[];
  };
  organization_api_key_revoked: {
    apiKeyId: string;
    keyPrefix: string;
    name: string;
    reason: "manual" | "membership_removed";
  };
  integration_connected: {
    connectionId: string;
    integrationKind: string;
  };
  integration_disconnected: {
    connectionId: string;
    integrationKind: string;
  };
  integration_credential_revealed: {
    connectionId: string;
    integrationKind: string;
  };
  integration_credential_rotated: {
    connectionId: string;
    integrationKind: string;
  };
  project_created: SafeResourcePayload;
  project_deleted: SafeResourcePayload;
  project_settings_changed: {
    aiDisabled?: boolean;
    changedFields: readonly string[];
    nextProviderKind?: string;
    nextVisibility?: string;
    previousProviderKind?: string;
    previousVisibility?: string;
    projectId: string;
  };
  /** Strings created or updated in bulk through the public API. */
  project_strings_updated: {
    created: number;
    itemCount: number;
    projectId: string;
    updated: number;
  };
  glossary_created: SafeResourcePayload;
  glossary_deleted: SafeResourcePayload;
  glossary_imported: ImportExportPayload;
  glossary_exported: ImportExportPayload;
  glossary_project_attached: AttachmentPayload;
  glossary_project_detached: AttachmentPayload;
  translation_memory_created: SafeResourcePayload;
  translation_memory_deleted: SafeResourcePayload;
  translation_memory_imported: ImportExportPayload;
  translation_memory_exported: ImportExportPayload;
  translation_memory_entries_deleted: {
    resourceId: string;
    itemCount: number;
    projectId?: string;
  };
  translation_memory_project_attached: AttachmentPayload;
  translation_memory_project_detached: AttachmentPayload;
  /** Approved project translations written into a Master TM, by hand or when a task chain finished. */
  translation_memory_promoted: {
    projectId: string;
    resourceId: string;
    trigger: "manual" | "auto" | "workflow";
    translations: number;
    units: number;
    jobId?: string;
  };
  translation_memory_action_rejected: {
    action: string;
    reason: string;
    resourceId: string;
  };
  job_created: {
    jobId: string;
    kind: string;
    projectId?: string;
    status: string;
    taskStep?: ActivityTaskStep;
    assignment?: ActivityTaskAssignment;
  };
  job_cancelled: {
    jobId: string;
    kind: string;
    projectId?: string;
    status: "cancelled";
    taskStep?: ActivityTaskStep;
  };
  job_deleted: {
    jobId: string;
    kind: string;
    projectId?: string;
  };
  job_failed: {
    errorCode: string;
    jobId: string;
    kind: string;
    projectId?: string;
    status: "failed";
  };
  job_updated: {
    changedFields: readonly (
      | "title"
      | "description"
      | "dueAt"
      | "owner"
      | "audience"
      | "afterJobId"
    )[];
    jobId: string;
    kind: string;
    projectId?: string;
    taskStep?: ActivityTaskStep;
    /** Set when the platform gave the task to someone (`auto-assign-task.ts`). */
    strategy?: "least_busy" | "round_robin" | "first";
    assignment?: ActivityTaskAssignment;
  };
  job_retried: {
    jobId: string;
    kind: string;
    projectId?: string;
    status: "queued";
  };
  job_completed: {
    jobId: string;
    kind: string;
    projectId?: string;
    status: "succeeded";
    taskStep?: ActivityTaskStep;
  };
  /** A task that waited for an earlier job opened, because that job was marked done. */
  job_opened: {
    afterJobId: string;
    jobId: string;
    kind: string;
    projectId?: string;
    status: "waiting_for_review";
    taskStep?: ActivityTaskStep;
  };
  /**
   * A reviewer sent a string back to its translator, and the translator's done task that held it
   * opened again (go-svc `editor-cat-send-back.go`).
   */
  job_reopened: {
    jobId: string;
    kind: string;
    projectId?: string;
    status: "waiting_for_review";
    taskStep?: ActivityTaskStep;
    externalStringId?: string;
    targetLocale?: string;
  };
  /** A person took a task given to a group they are in (`task-audience.ts`). */
  job_claimed: {
    jobId: string;
    kind: string;
    projectId?: string;
    taskStep?: ActivityTaskStep;
  };
  /** The owner gave a task back to its group. */
  job_released: {
    jobId: string;
    kind: string;
    projectId?: string;
    taskStep?: ActivityTaskStep;
  };
  /** The owner of a task said they will do it (go-svc `project-org-job-answers.go`). */
  job_accepted: {
    jobId: string;
    kind: string;
    projectId?: string;
    taskStep?: ActivityTaskStep;
  };
  /** Someone declined a task given or offered to them. Their reason is not logged. */
  job_declined: {
    jobId: string;
    kind: string;
    projectId?: string;
    taskStep?: ActivityTaskStep;
  };
  /**
   * The first time a person read or downloaded a reference file of a job (go-svc
   * `project-job-reference-file-opens.go`). The job's page tells managers who has opened it.
   */
  job_reference_file_opened: {
    jobId: string;
    kind: string;
    projectId?: string;
    fileId: string;
    fileName: string;
  };
  /** An admin exported the log to a file (go-svc `activity-log-export.go`). */
  activity_log_exported: {
    exportId: string;
    from: string;
    to: string;
  };
  automation_created: {
    automationId: string;
    name: string;
    status: "active" | "archived" | "paused";
  };
  automation_deleted: {
    automationId: string;
    name: string;
    status: "archived";
  };
  automation_run_started: {
    automationId: string;
    name: string;
    runId: string;
    status: "running";
    triggerSource: string;
  };
  automation_enabled: {
    automationId: string;
    name: string;
    status: "active";
  };
  automation_disabled: {
    automationId: string;
    name: string;
    status: "archived" | "paused";
    /** Set when the system paused it because the person whose account it signs in with left. */
    reason?: "member_removed";
    memberUserId?: string;
  };
  visual_workflow_created: {
    name: string;
    status: "draft";
    visualWorkflowId: string;
  };
  visual_workflow_deleted: {
    name: string;
    status: "archived";
    visualWorkflowId: string;
  };
  visual_workflow_published: {
    name: string;
    publishedVersion: number;
    visualWorkflowId: string;
  };
  visual_workflow_enabled: {
    name: string;
    status: "active";
    visualWorkflowId: string;
  };
  visual_workflow_disabled: {
    name: string;
    status: "archived" | "paused";
    visualWorkflowId: string;
  };
  visual_workflow_run_started: {
    name: string;
    runId: string;
    status: "queued";
    triggerSource: string;
    visualWorkflowId: string;
  };
  visual_workflow_approval_requested: {
    approvalRequestId: string;
    nodeId: string;
    reviewerId: string;
    reviewerType: "user" | "team";
    runId: string;
    status: "pending";
    visualWorkflowId: string;
  };
  visual_workflow_approval_decided: {
    approvalRequestId: string;
    decision: "approved" | "rejected" | "changes_requested";
    nodeId: string;
    runId: string;
    visualWorkflowId: string;
  };
  query_created: {
    identifier: string;
    name: string;
    projectId: string;
    queryId: string;
    source: "manual" | "mcp" | "qa_promote" | "slack";
  };
  query_deleted: {
    identifier: string;
    name: string;
    projectId: string;
    queryId: string;
  };
  query_imported: {
    itemCount: number;
    projectId: string;
  };
  file_uploaded: FileActivityPayload;
  file_translations_imported: FileActivityPayload & {
    targetLocale: string;
  };
  string_segment_translation_updated: StringSegmentActivityPayload & {
    /** The translation's sync version after the write (native strings). */
    afterVersion?: number;
    /** The translation's sync version before the write; absent when the write created it. */
    beforeVersion?: number;
    /**
     * `afterVersion` / `beforeVersion` as strings (`"missing"` when the write created it). Events
     * written before HL-1097 hold the row's xmin here, which no longer compares to anything.
     */
    afterRevision?: string;
    beforeRevision?: string;
    beforeStatus?: string;
    groupId?: string;
    nextStatus?: string;
    operationId?: string;
    /** How many strings the grouped save or replace changed. */
    operationMemberCount?: number;
    /** @deprecated Events written before HL-1206 list every member here; newer ones set `operationMemberCount`. */
    operationMemberIds?: string[];
    /** Failing checks the server found on save, plus those the editor reported. */
    qaFailedCount?: number;
    /** Set when the person saved past QA warnings. */
    qaOverridden?: boolean;
    restoredFromRevisionId?: string;
    revisionId?: string;
    sourceRevision?: string;
  };
  string_segment_approved: StringSegmentActivityPayload;
  string_segment_status_changed: StringSegmentActivityPayload & {
    nextStatus: string;
    previousStatus?: string;
  };
  string_segment_hidden: StringSegmentActivityPayload;
  string_segment_unhidden: StringSegmentActivityPayload;
  string_segment_locked: StringSegmentActivityPayload;
  string_segment_source_approved: StringSegmentActivityPayload;
  string_segment_source_review_requested: StringSegmentActivityPayload;
  string_segment_unlocked: StringSegmentActivityPayload;
  string_segment_commented: StringSegmentActivityPayload;
  string_segment_comments_deleted: StringSegmentActivityPayload;
  string_segment_qa_finding_ignored: StringSegmentQaActivityPayload;
  string_segment_qa_finding_reopened: StringSegmentQaActivityPayload;
  string_segment_qa_error_marked: StringSegmentQaActivityPayload & {
    mqmDimension?: string;
    mqmSeverity?: string;
  };
  string_segment_qa_error_removed: StringSegmentQaActivityPayload;
  string_segment_qa_finding_reclassified: StringSegmentQaActivityPayload & {
    mqmDimension?: string;
    mqmSeverity?: string;
    reset?: boolean;
  };
  dictionary_created: SafeResourcePayload;
  dictionary_deleted: SafeResourcePayload;
  dictionary_imported: ImportExportPayload & {
    locale?: string;
    skippedCount?: number;
    origin?: "file" | "paste";
  };
  dictionary_project_attached: AttachmentPayload;
  dictionary_words_added: DictionaryWordsPayload;
  dictionary_words_removed: DictionaryWordsPayload;
  dictionary_words_moved: {
    resourceId: string;
    fromLocales: string[];
    locale: string;
    itemCount: number;
  };
  dictionary_word_match_case_changed: {
    resourceId: string;
    locale: string;
    word: string;
    matchCase: boolean;
  };
  dictionary_updated: {
    resourceId: string;
    name: string;
    fields: Array<"name" | "description" | "sharedLocales">;
  };
  dictionary_status_changed: {
    resourceId: string;
    from: "active" | "draft" | "archived";
    to: "active" | "draft" | "archived";
  };
  linked_domain_created: {
    name: string;
    resourceId: string;
    status: string;
  };
  linked_domain_verified: {
    name: string;
    resourceId: string;
    status: string;
    verifiedMethod?: string;
  };
  linked_domain_cancelled: {
    name: string;
    resourceId: string;
    status: "cancelled";
  };
  linked_domain_markets_changed: {
    name: string;
    nextMarketIds: readonly string[];
    previousMarketIds: readonly string[];
    resourceId: string;
  };
  webhook_endpoint_created: WebhookEndpointPayload;
  webhook_endpoint_updated: WebhookEndpointPayload;
  webhook_endpoint_deleted: WebhookEndpointPayload;
  webhook_endpoint_secret_rotated: WebhookEndpointPayload;
  notification_email_updated: NotificationEmailPayload;
  cdn_destination_created: CdnDestinationPayload;
  cdn_destination_updated: CdnDestinationPayload;
  cdn_destination_deleted: CdnDestinationPayload;
  ota_distribution_created: OtaDistributionPayload;
  ota_distribution_updated: OtaDistributionPayload;
  ota_distribution_released: OtaDistributionPayload;
  ota_distribution_rotated: OtaDistributionPayload;
  ota_distribution_moved: OtaDistributionPayload;
  ota_distribution_revoked: OtaDistributionPayload;
  hyperlab_experiment_created: HyperlabExperimentPayload;
  hyperlab_experiment_updated: HyperlabExperimentPayload;
  hyperlab_experiment_status_changed: HyperlabExperimentPayload;
  hyperlab_experiment_deleted: HyperlabExperimentPayload;
  tms_agent_automation_updated: TmsAgentAutomationPayload;
  tms_agent_automation_removed: TmsAgentAutomationPayload;
  team_created: TeamPayload;
  team_updated: TeamPayload;
  team_deleted: TeamPayload;
  team_member_added: TeamMemberPayload;
  team_member_removed: TeamMemberPayload;
  project_access_granted: ProjectAccessGrantPayload;
  project_access_updated: ProjectAccessGrantPayload;
  project_access_revoked: ProjectAccessGrantPayload;
  dictionary_project_detached: AttachmentPayload;
  guideline_document_uploaded: SafeResourcePayload;
  guideline_document_updated: SafeResourcePayload;
  guideline_document_deleted: SafeResourcePayload;
  guideline_document_linked: SafeResourcePayload;
  guideline_document_unlinked: SafeResourcePayload;
  guideline_document_source_changed: SafeResourcePayload;
  guideline_document_source_failed: SafeResourcePayload;
  guideline_document_project_attached: AttachmentPayload;
  guideline_document_project_detached: AttachmentPayload;
  project_branch_created: ProjectBranchPayload;
  project_branch_updated: ProjectBranchPayload;
  project_branch_deleted: ProjectBranchPayload;
  project_branch_merged: ProjectBranchPayload;
  project_branch_synced: ProjectBranchPayload;
  translations_reverted: TranslationsRevertedPayload;
  project_template_created: SafeResourcePayload;
  project_template_updated: SafeResourcePayload;
  project_template_deleted: SafeResourcePayload;
  linked_domain_project_changed: LinkedDomainProjectPayload;
};

export type ActivityTargetKindByEventType = {
  member_invited: "invitation";
  member_invite_resent: "invitation";
  member_invite_revoked: "invitation";
  member_joined: "membership";
  member_role_changed: "membership";
  member_removed: "membership";
  member_left: "membership";
  workspace_updated: "organization";
  workspace_archived: "organization";
  personal_access_token_created: "personal_access_token";
  personal_access_token_revoked: "personal_access_token";
  organization_api_key_created: "organization_api_key";
  organization_api_key_revoked: "organization_api_key";
  integration_connected: "integration";
  integration_disconnected: "integration";
  integration_credential_revealed: "integration";
  integration_credential_rotated: "integration";
  project_created: "project";
  project_deleted: "project";
  project_settings_changed: "project";
  project_strings_updated: "project";
  glossary_created: "glossary";
  glossary_deleted: "glossary";
  glossary_imported: "glossary";
  glossary_exported: "glossary";
  glossary_project_attached: "project";
  glossary_project_detached: "project";
  translation_memory_created: "translation_memory";
  translation_memory_deleted: "translation_memory";
  translation_memory_imported: "translation_memory";
  translation_memory_exported: "translation_memory";
  translation_memory_entries_deleted: "translation_memory";
  translation_memory_project_attached: "project";
  translation_memory_project_detached: "project";
  translation_memory_promoted: "translation_memory";
  translation_memory_action_rejected: "translation_memory";
  job_created: "job";
  job_cancelled: "job";
  job_deleted: "job";
  job_failed: "job";
  job_updated: "job";
  job_retried: "job";
  job_completed: "job";
  job_opened: "job";
  job_reopened: "job";
  job_claimed: "job";
  job_released: "job";
  job_accepted: "job";
  job_declined: "job";
  job_reference_file_opened: "job";
  activity_log_exported: "organization";
  automation_created: "automation";
  automation_deleted: "automation";
  automation_run_started: "automation";
  automation_enabled: "automation";
  automation_disabled: "automation";
  visual_workflow_created: "visual_workflow";
  visual_workflow_deleted: "visual_workflow";
  visual_workflow_published: "visual_workflow";
  visual_workflow_enabled: "visual_workflow";
  visual_workflow_disabled: "visual_workflow";
  visual_workflow_run_started: "visual_workflow";
  visual_workflow_approval_requested: "visual_workflow";
  visual_workflow_approval_decided: "visual_workflow";
  query_created: "query";
  query_deleted: "query";
  query_imported: "project";
  file_uploaded: "file";
  file_translations_imported: "file";
  string_segment_translation_updated: "string_segment";
  string_segment_approved: "string_segment";
  string_segment_status_changed: "string_segment";
  string_segment_hidden: "string_segment";
  string_segment_unhidden: "string_segment";
  string_segment_locked: "string_segment";
  string_segment_source_approved: "string_segment";
  string_segment_source_review_requested: "string_segment";
  string_segment_unlocked: "string_segment";
  string_segment_commented: "string_segment";
  string_segment_comments_deleted: "string_segment";
  string_segment_qa_finding_ignored: "string_segment";
  string_segment_qa_finding_reopened: "string_segment";
  string_segment_qa_error_marked: "string_segment";
  string_segment_qa_error_removed: "string_segment";
  string_segment_qa_finding_reclassified: "string_segment";
  dictionary_created: "dictionary";
  dictionary_deleted: "dictionary";
  dictionary_imported: "dictionary";
  dictionary_project_attached: "project";
  dictionary_words_added: "dictionary";
  dictionary_words_removed: "dictionary";
  dictionary_words_moved: "dictionary";
  dictionary_word_match_case_changed: "dictionary";
  dictionary_updated: "dictionary";
  dictionary_status_changed: "dictionary";
  linked_domain_created: "linked_domain";
  linked_domain_verified: "linked_domain";
  linked_domain_cancelled: "linked_domain";
  linked_domain_markets_changed: "linked_domain";
  webhook_endpoint_created: "webhook_endpoint";
  webhook_endpoint_updated: "webhook_endpoint";
  webhook_endpoint_deleted: "webhook_endpoint";
  webhook_endpoint_secret_rotated: "webhook_endpoint";
  notification_email_updated: "notification_email";
  cdn_destination_created: "cdn_destination";
  cdn_destination_updated: "cdn_destination";
  cdn_destination_deleted: "cdn_destination";
  ota_distribution_created: "ota_distribution";
  ota_distribution_updated: "ota_distribution";
  ota_distribution_released: "ota_distribution";
  ota_distribution_rotated: "ota_distribution";
  ota_distribution_moved: "ota_distribution";
  ota_distribution_revoked: "ota_distribution";
  hyperlab_experiment_created: "hyperlab_experiment";
  hyperlab_experiment_updated: "hyperlab_experiment";
  hyperlab_experiment_status_changed: "hyperlab_experiment";
  hyperlab_experiment_deleted: "hyperlab_experiment";
  tms_agent_automation_updated: "organization";
  tms_agent_automation_removed: "organization";
  team_created: "team";
  team_updated: "team";
  team_deleted: "team";
  team_member_added: "team";
  team_member_removed: "team";
  project_access_granted: "project";
  project_access_updated: "project";
  project_access_revoked: "project";
  dictionary_project_detached: "project";
  guideline_document_uploaded: "guideline_document";
  guideline_document_updated: "guideline_document";
  guideline_document_deleted: "guideline_document";
  guideline_document_linked: "guideline_document";
  guideline_document_unlinked: "guideline_document";
  guideline_document_source_changed: "guideline_document";
  guideline_document_source_failed: "guideline_document";
  guideline_document_project_attached: "project";
  guideline_document_project_detached: "project";
  project_branch_created: "project";
  project_branch_updated: "project";
  project_branch_deleted: "project";
  project_branch_merged: "project";
  project_branch_synced: "project";
  translations_reverted: "project";
  project_template_created: "project_template";
  project_template_updated: "project_template";
  project_template_deleted: "project_template";
  linked_domain_project_changed: "linked_domain";
};

type ActivityLogEventBase = {
  actorCredentialId: string | null;
  actorKind: ActivityActorKind;
  actorUserId: string | null;
  organizationId: string;
  targetId: string;
};

export type ActivityLogEventInput = {
  [EventType in ImplementedActivityEventType]: ActivityLogEventBase & {
    eventType: EventType;
    payload: ActivityPayloadByEventType[EventType];
    targetKind: ActivityTargetKindByEventType[EventType];
  };
}[ImplementedActivityEventType];

export type ActivityLogEventRecord = ActivityLogEventInput & {
  createdAt: Date;
  id: string;
};

export type ActivityLogWorkflowEvent = ActivityLogEventInput & {
  createdAt: string;
  id: string;
};

export const ACTIVITY_LOG_SQS_SCHEMA_VERSION = 1 as const;

export type ActivityLogSqsMessage = {
  event: ActivityLogWorkflowEvent;
  messageType: "activity_log";
  schemaVersion: typeof ACTIVITY_LOG_SQS_SCHEMA_VERSION;
};

export type ActivityLogCursor = {
  createdAt: Date;
  id: string;
};

export type ActivityLogEnqueueError = { code: "activity_log_enqueue_failed" };

export const FORBIDDEN_ACTIVITY_PAYLOAD_KEYS = [
  "authorization",
  "body",
  "ciphertext",
  "email",
  "emailAddress",
  "fileBody",
  "fileContents",
  "hash",
  "keyHash",
  "key_hash",
  "prompt",
  "rawSecret",
  "rawToken",
  "requestBody",
  "request_body",
  "secret",
  "sourceText",
  "targetText",
  "beforeText",
  "afterText",
  "groupSourceText",
  "token",
  "transcript",
  "x-api-key",
] as const;

const forbiddenActivityPayloadKeys = new Set<string>(FORBIDDEN_ACTIVITY_PAYLOAD_KEYS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Rejects payload keys that could persist secrets or customer content. */
export function assertSafeActivityLogPayload(payload: unknown): void {
  if (!isRecord(payload)) {
    return;
  }

  for (const [key, value] of Object.entries(payload)) {
    if (forbiddenActivityPayloadKeys.has(key)) {
      throw new Error("activity_log_payload_contains_forbidden_field");
    }

    if (isRecord(value)) {
      assertSafeActivityLogPayload(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        assertSafeActivityLogPayload(item);
      }
    }
  }
}

export function isV1ActivityEventType(value: string): value is V1ActivityEventType {
  return (V1_ACTIVITY_EVENT_TYPES as readonly string[]).includes(value);
}
