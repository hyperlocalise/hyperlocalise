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
import { pgEnum } from "drizzle-orm/pg-core";

import { translationOrigins } from "@/lib/projects/translations/translation-origin-rule";

/**
 * Classifies the high-level work a job performs so workers, APIs, and UI views can route translation, review, sync, research, and asset-management workflows consistently.
 */
export const jobKindEnum = pgEnum("job_kind", [
  "translation",
  "research",
  "review",
  "proofread",
  "sync",
  "asset_management",
]);
/**
 * Tracks the lifecycle of queued work from scheduling through execution, terminal success or failure, review waits, and cancellation.
 */
export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "waiting_for_review",
  "cancelled",
]);
/** Distinguishes jobs owned by a workspace member from jobs assigned to the translation agent. */
export const jobAssigneeTypeEnum = pgEnum("job_assignee_type", ["user", "agent"]);
/**
 * How a task for people finds its owner: `direct` (named owner), `claim` (anyone in its audience
 * takes it) or `auto` (the platform picks someone in its audience when it opens).
 */
export const jobAssignmentModeEnum = pgEnum("job_assignment_mode", ["direct", "claim", "auto"]);
/** How an `auto` task picks its owner; same meanings as the Pick assignee step. */
export const jobAutoAssignStrategyEnum = pgEnum("job_auto_assign_strategy", [
  "least_busy",
  "round_robin",
  "first",
]);
/** Whether a task audience entry names a person or a team. */
export const jobAudienceEntryKindEnum = pgEnum("job_audience_entry_kind", ["user", "team"]);
/**
 * Distinguishes string-based translation jobs from file-based translation jobs so job details can point at the right source inputs and outputs.
 */
export const translationJobTypeEnum = pgEnum("translation_job_type", ["string", "file", "keys"]);
/**
 * Describes the terminal shape of a translation job result, allowing callers to branch between string output, file output, and error payloads.
 */
export const translationJobOutcomeKindEnum = pgEnum("translation_job_outcome_kind", [
  "string_result",
  "file_result",
  "error",
]);
/**
 * Defines workspace-level authorization roles for organization memberships.
 * Role slugs are mirrored 1:1 in WorkOS; capability checks use `api/auth/policy.ts`.
 */
export const organizationMembershipRoleEnum = pgEnum("organization_membership_role", [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
  "member",
]);
/**
 * Defines team-level authorization roles used for project visibility and team membership management inside an organization.
 */
export const teamMembershipRoleEnum = pgEnum("team_membership_role", ["manager", "member"]);
/**
 * Defines the role a project access grant gives on one project. A grant only narrows: the
 * person's workspace role stays the ceiling (`lib/projects/access/project-grant-policy.ts`).
 */
export const projectGrantRoleEnum = pgEnum("project_grant_role", [
  "viewer",
  "translator",
  "reviewer",
  "manager",
]);
/**
 * Represents the lifecycle of reusable localization assets such as glossaries and translation memories, including draft, active, and archived states.
 */
export const assetStatusEnum = pgEnum("asset_status", ["draft", "active", "archived"]);
/**
 * Lists supported AI provider families for encrypted organization-level LLM credentials and model configuration.
 */
export const llmProviderEnum = pgEnum("llm_provider", [
  "openai",
  "anthropic",
  "gemini",
  "groq",
  "mistral",
]);
/**
 * Lists the machine translation engines a workspace can connect with its own API key.
 */
export const machineTranslationProviderEnum = pgEnum("machine_translation_provider", [
  "deepl",
  "google_translate",
]);
/**
 * Lists supported external translation management systems that can back connected projects, files, memories, glossaries, jobs, and webhooks.
 */
export const externalTmsProviderKindEnum = pgEnum("external_tms_provider_kind", [
  "crowdin",
  "smartling",
  "phrase",
  "lokalise",
]);
/**
 * Identifies the type of external TMS content resource being synced, such as provider files or key-based resources.
 */
export const externalTmsResourceTypeEnum = pgEnum("external_tms_resource_type", ["file", "key"]);
/**
 * Identifies provider terminology containers so glossary and term-base resources can share the same local terminology model.
 */
export const externalTmsTerminologyResourceTypeEnum = pgEnum(
  "external_tms_terminology_resource_type",
  ["glossary", "term_base"],
);
/**
 * Records whether a project or localization asset is native to Hyperlocalise or mirrored from an external translation management system.
 */
export const projectSourceEnum = pgEnum("project_source", ["native", "external_tms"]);
/**
 * Distinguishes org-wide terminology from team glossaries. Team control is
 * Hyperlocalise-owned only; external TMS libraries are always org.
 */
export const glossaryControlLevelEnum = pgEnum("glossary_control_level", ["org", "team"]);
/**
 * Tracks provider-backed terminology and translation-memory sync state for UI status, retries, and diagnostics.
 */
export const glossarySyncStateEnum = pgEnum("glossary_sync_state", [
  "synced",
  "stale",
  "syncing",
  "error",
]);
/**
 * Records whether a glossary term was created manually or imported through provider synchronization.
 */
export const glossaryTermProvenanceEnum = pgEnum("glossary_term_provenance", ["manual", "sync"]);
/**
 * Describes how a provider-backed translation memory can be used, ranging from live search to synced import or reference-only access.
 */
export const externalTmsMemoryCapabilityModeEnum = pgEnum("external_tms_memory_capability_mode", [
  "live_search",
  "synced_import",
  "reference_only",
]);
/**
 * Classifies provider synchronization work so scan, pull, push, webhook, and health-check runs can be observed and retried independently.
 */
export const providerSyncRunKindEnum = pgEnum("provider_sync_run_kind", [
  "project_scan",
  "file_key_scan",
  "job_task_scan",
  "context_scan",
  "tm_scan",
  "glossary_scan",
  "pull_content",
  "push_translations",
  "webhook",
  "health_check",
]);
/**
 * Tracks execution state for provider synchronization runs from active processing through terminal success, failure, or cancellation.
 */
export const providerSyncRunStatusEnum = pgEnum("provider_sync_run_status", [
  "running",
  "succeeded",
  "failed",
  "cancelled",
]);
/**
 * Records why a provider sync intent was created, such as webhook delivery, manual user action, or scheduled maintenance.
 */
export const providerSyncIntentCauseEnum = pgEnum("provider_sync_intent_cause", [
  "webhook",
  "manual",
  "scheduled",
]);
/**
 * Tracks coalesced provider sync intents through pending, leased, retryable, successful, failed, and cancelled states.
 */
export const providerSyncIntentStatusEnum = pgEnum("provider_sync_intent_status", [
  "pending",
  "running",
  "retryable",
  "succeeded",
  "failed",
  "cancelled",
]);
/**
 * Represents the setup and health status of provider webhook subscriptions, including automatic setup failures and manual fallback states.
 */
export const providerWebhookSubscriptionStatusEnum = pgEnum(
  "provider_webhook_subscription_status",
  ["pending", "active", "permission_error", "provider_error", "disabled", "manual_required"],
);
/**
 * Tracks provider webhook event processing so accepted deliveries can be retried, skipped, or marked complete without losing dedupe history.
 */
export const providerWebhookEventProcessingStatusEnum = pgEnum(
  "provider_webhook_event_processing_status",
  ["pending", "processing", "succeeded", "failed", "skipped"],
);
/**
 * Classifies provider-facing agent work such as translation, review, QA fixes, glossary suggestions, or comment-only actions.
 */
export const agentRunKindEnum = pgEnum("agent_run_kind", [
  "translate",
  "review",
  "qa_fix",
  "glossary_suggestion",
  "comment_only",
]);
/**
 * Tracks provider agent run execution from queueing through active work and terminal success, failure, or cancellation.
 */
export const agentRunStatusEnum = pgEnum("agent_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
]);
/**
 * Tracks persisted workspace automation definitions from active scheduling through user-paused and archived states.
 */
export const workspaceAutomationStatusEnum = pgEnum("workspace_automation_status", [
  "active",
  "paused",
  "archived",
]);
/**
 * Distinguishes LLM playbooks from deterministic project content sync.
 */
export const workspaceAutomationKindEnum = pgEnum("workspace_automation_kind", [
  "agent",
  "content_sync",
]);
/**
 * Records why a persisted workspace automation run was created.
 */
export const workspaceAutomationRunTriggerSourceEnum = pgEnum(
  "workspace_automation_run_trigger_source",
  ["manual", "scheduled", "github", "contentful", "source_upload", "web_chat", "google_drive"],
);
/**
 * Tracks persisted workspace automation run execution from queueing through active work and terminal outcomes.
 */
export const workspaceAutomationRunStatusEnum = pgEnum("workspace_automation_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
]);
/**
 * Tracks persisted visual workflow definitions from draft authoring through active scheduling and archival.
 */
export const visualWorkflowStatusEnum = pgEnum("visual_workflow_status", [
  "draft",
  "active",
  "paused",
  "archived",
]);
/**
 * Records why a persisted visual workflow run was created.
 */
export const visualWorkflowRunTriggerSourceEnum = pgEnum("visual_workflow_run_trigger_source", [
  "manual",
  "scheduled",
  "github",
  "source_upload",
  "webhook",
  "job_changed",
]);
/**
 * Tracks persisted visual workflow run execution from queueing through terminal outcomes.
 */
export const visualWorkflowRunStatusEnum = pgEnum("visual_workflow_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
  "needs_attention",
]);
/**
 * Tracks per-node execution status within a visual workflow run.
 */
export const visualWorkflowNodeRunStatusEnum = pgEnum("visual_workflow_node_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "skipped",
  "blocked",
  "cancelled",
  "handled_error",
  "needs_attention",
]);
/**
 * Defines where automated TMS agent settings apply: organization-wide, project-specific, or provider-credential-specific.
 */
export const tmsAgentAutomationScopeEnum = pgEnum("tms_agent_automation_scope", [
  "organization",
  "project",
  "provider",
]);
/**
 * Identifies the channel that created an inbox interaction, such as chat, email, GitHub, or Slack.
 */
export const interactionSourceEnum = pgEnum("interaction_source", [
  "chat_ui",
  "email_agent",
  "github_agent",
  "slack_agent",
  "web_chat",
  "workflow_approval",
]);
/**
 * Tracks whether an inbox item is still active for operators or has been archived from the active work queue.
 */
export const inboxStatusEnum = pgEnum("inbox_status", ["active", "archived"]);
/**
 * Distinguishes user-authored messages from agent-authored messages in interaction threads.
 */
export const messageSenderTypeEnum = pgEnum("message_sender_type", ["user", "agent"]);
/**
 * Tracks organization lifecycle state for active workspaces, soft-deleted archived workspaces, and deprecated legacy migration rows.
 */
export const organizationLifecycleStatusEnum = pgEnum("organization_lifecycle_status", [
  "active",
  "archived",
  "deprecated",
]);
/**
 * Describes how a stored file is used by the product, including source inputs, outputs, references, and reusable assets.
 */
export const storedFileRoleEnum = pgEnum("stored_file_role", [
  "source",
  "output",
  "reference",
  "asset",
]);
/**
 * Records where stored file bytes originated, such as chat uploads, email attachments, job outputs, repositories, external TMS files, or markdown editor uploads.
 */
export const storedFileSourceKindEnum = pgEnum("stored_file_source_kind", [
  "chat_upload",
  "email_attachment",
  "job_output",
  "repository_file",
  "tms_file",
  "editor_upload",
  "automation_knowledge",
]);
/**
 * Identifies billable or metered product features so usage events can be mapped to subscription entitlements and external billing systems.
 */
export const usageFeatureIdEnum = pgEnum("usage_feature_id", [
  "translation_jobs",
  "translation_units",
  "source_characters",
  "ai_tokens",
  "api_requests",
  "agent_runs",
]);
/**
 * Tracks billing usage event lifecycle from reservation through success, rejection, and external tracking attempts.
 */
export const usageEventStatusEnum = pgEnum("usage_event_status", [
  "reserved",
  "succeeded",
  "rejected",
  "tracking_pending",
  "tracking_succeeded",
  "tracking_failed",
  "settlement_unknown",
]);
/**
 * Tracks review lifecycle for native project translation segments.
 */
export const projectTranslationStatusEnum = pgEnum("project_translation_status", [
  "draft",
  "needs_review",
  "approved",
  "rejected",
]);
/**
 * Records how a native project translation was created or updated.
 */
export const projectTranslationProvenanceEnum = pgEnum("project_translation_provenance", [
  "manual",
  "translation_job",
  "import",
  "agent",
]);
/**
 * Whether a machine or a person wrote a native project translation's text. Unlike provenance,
 * which names the last writer, origin survives a person saving machine text unchanged:
 * `machine` (written by a job or agent, or kept as is), `machine_post_edited` (machine text a
 * person changed), `human` (a person's own text), `unknown` (imported, author not recorded),
 * `memory` (filled from the translation memory by a job, or kept as is).
 * Rules: `lib/projects/translations/translation-origin-rule.ts` and `internal/translationorigin` (Go).
 */
export const projectTranslationOriginEnum = pgEnum(
  "project_translation_origin",
  translationOrigins,
);
/**
 * Distinguishes regular CAT comments from review issues on native project strings.
 */
export const projectTranslationCommentTypeEnum = pgEnum("project_translation_comment_type", [
  "comment",
  "issue",
]);
/**
 * Tracks source file key extraction lifecycle for repository source file versions.
 */
export const repositorySourceFileIngestStateEnum = pgEnum("repository_source_file_ingest_state", [
  "pending",
  "ingesting",
  "ingested",
  "skipped",
  "failed",
]);
/**
 * Distinguishes experiment flags (tied to a rollout) from static config flags.
 */
export const experimentFlagKindEnum = pgEnum("experiment_flag_kind", ["experiment", "config"]);
/**
 * Tracks whether an experiment is editable, live, or retired.
 */
export const experimentStatusEnum = pgEnum("experiment_status", ["draft", "active", "archived"]);
/**
 * Distinguishes a single-variant toggle from a multi-variant A/B experiment.
 */
export const experimentKindEnum = pgEnum("experiment_kind", ["toggle", "ab"]);
/**
 * Output format for an OTA distribution. V1 ships JSON (web), Android XML, and iOS Strings.
 */
export const otaDistributionFormatEnum = pgEnum("ota_distribution_format", [
  "json",
  "android_xml",
  "ios_strings",
]);
/**
 * Release pipeline for an OTA snapshot. A row stays `in_progress` until S3
 * write finishes, then `success` or `failed`.
 */
export const otaReleaseStatusEnum = pgEnum("ota_release_status", [
  "in_progress",
  "success",
  "failed",
]);
/**
 * Identifies whether a Human Approval request targets one user or a team.
 */
export const visualWorkflowApprovalReviewerTypeEnum = pgEnum(
  "visual_workflow_approval_reviewer_type",
  ["user", "team"],
);

/**
 * Tracks a Human Approval request from creation through its terminal decision.
 */
export const visualWorkflowApprovalStatusEnum = pgEnum("visual_workflow_approval_status", [
  "pending",
  "approved",
  "rejected",
  "changes_requested",
  "timed_out",
  "cancelled",
]);
