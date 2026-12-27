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
import {
  AutomationsIcon,
  CommentIcon,
  DictionariesIcon,
  GlossariesIcon,
  GuidelineIcon,
  IntegrationsIcon,
  JobsIcon,
  PadlockIcon,
  MembersIcon,
  ProjectFilesIcon,
  ProjectsIcon,
  QaIcon,
  QueriesIcon,
  ReleasesIcon,
  TeamsIcon,
  TranslationMemoriesIcon,
  WorkspaceIcon,
} from "@/components/ui/app-icons";
import type { Icon } from "@phosphor-icons/react";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { createElement, useId, useState, type ComponentProps, type ReactElement } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";
import {
  ArrowUUpLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  EyeSlashIcon,
  GlobeIcon,
  KeyIcon,
  PencilSimpleIcon,
  TextTIcon,
} from "@phosphor-icons/react";

import type { ImplementedActivityEventType } from "@/lib/activity-log/activity-log-contract";
import { Card } from "@/components/ui/card";
import { formatModelName } from "@/lib/models/format-model-name";
import { cn } from "@/lib/primitives/cn";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { activityLogsPageContentMessages as messages } from "./activity-logs.messages";

export type ActivityLogActor = {
  credentialId: string | null;
  credentialName?: string | null;
  displayName: string;
  keyPrefix?: string | null;
  kind: string;
  userId: string | null;
};

export type ActivityLogItem = {
  actor: ActivityLogActor;
  createdAt: string;
  eventType: ImplementedActivityEventType;
  id: string;
  payload: Record<string, unknown>;
  target: { displayName: string | null; href: string | null; id?: string; kind: string };
};

/** Where the entries link to. A list without a job or API key link leaves it out. */
export type ActivityLogLinks = {
  renderTarget: (href: string, props: ComponentProps<"a">) => ReactElement;
  renderJob?: (
    job: { projectId: string; jobId: string },
    props: ComponentProps<"a">,
  ) => ReactElement;
  renderApiKeys?: (props: ComponentProps<"a">) => ReactElement;
};

const eventActions = {
  member_invited: messages.memberInvitedAction,
  member_invite_resent: messages.memberInviteResentAction,
  member_invite_revoked: messages.memberInviteRevokedAction,
  member_joined: messages.memberJoinedAction,
  member_role_changed: messages.memberRoleChangedAction,
  member_removed: messages.memberRemovedAction,
  member_left: messages.memberLeftAction,
  workspace_updated: messages.workspaceUpdatedAction,
  workspace_archived: messages.workspaceArchivedAction,
  personal_access_token_created: messages.personalAccessTokenCreatedAction,
  personal_access_token_revoked: messages.personalAccessTokenRevokedAction,
  organization_api_key_created: messages.organizationApiKeyCreatedAction,
  organization_api_key_revoked: messages.organizationApiKeyRevokedAction,
  integration_connected: messages.integrationConnectedAction,
  integration_disconnected: messages.integrationDisconnectedAction,
  integration_credential_revealed: messages.integrationCredentialRevealedAction,
  integration_credential_rotated: messages.integrationCredentialRotatedAction,
  project_created: messages.projectCreatedAction,
  project_deleted: messages.projectDeletedAction,
  project_settings_changed: messages.projectSettingsChangedAction,
  project_strings_updated: messages.projectStringsUpdatedAction,
  glossary_created: messages.glossaryCreatedAction,
  glossary_deleted: messages.glossaryDeletedAction,
  glossary_imported: messages.glossaryImportedAction,
  glossary_exported: messages.glossaryExportedAction,
  glossary_project_attached: messages.glossaryProjectAttachedAction,
  glossary_project_detached: messages.glossaryProjectDetachedAction,
  translation_memory_created: messages.translationMemoryCreatedAction,
  translation_memory_deleted: messages.translationMemoryDeletedAction,
  translation_memory_imported: messages.translationMemoryImportedAction,
  translation_memory_exported: messages.translationMemoryExportedAction,
  translation_memory_entries_deleted: messages.translationMemoryEntriesDeletedAction,
  translation_memory_project_attached: messages.translationMemoryProjectAttachedAction,
  translation_memory_project_detached: messages.translationMemoryProjectDetachedAction,
  translation_memory_promoted: messages.translationMemoryPromotedAction,
  translation_memory_action_rejected: messages.translationMemoryActionRejectedAction,
  job_created: messages.jobCreatedAction,
  job_cancelled: messages.jobCancelledAction,
  job_deleted: messages.jobDeletedAction,
  job_failed: messages.jobFailedAction,
  job_updated: messages.jobUpdatedAction,
  job_retried: messages.jobRetriedAction,
  job_completed: messages.jobCompletedAction,
  job_opened: messages.jobOpenedAction,
  job_reopened: messages.jobReopenedAction,
  job_claimed: messages.jobClaimedAction,
  job_released: messages.jobReleasedAction,
  job_accepted: messages.jobAcceptedAction,
  job_declined: messages.jobDeclinedAction,
  job_reference_file_opened: messages.jobReferenceFileOpenedAction,
  automation_created: messages.automationCreatedAction,
  automation_deleted: messages.automationDeletedAction,
  automation_run_started: messages.automationRunStartedAction,
  automation_enabled: messages.automationEnabledAction,
  automation_disabled: messages.automationDisabledAction,
  visual_workflow_created: messages.visualWorkflowCreatedAction,
  visual_workflow_deleted: messages.visualWorkflowDeletedAction,
  visual_workflow_published: messages.visualWorkflowPublishedAction,
  visual_workflow_enabled: messages.visualWorkflowEnabledAction,
  visual_workflow_disabled: messages.visualWorkflowDisabledAction,
  visual_workflow_run_started: messages.visualWorkflowRunStartedAction,
  visual_workflow_approval_requested: messages.visualWorkflowApprovalRequestedAction,
  visual_workflow_approval_decided: messages.visualWorkflowApprovalDecidedAction,
  query_created: messages.queryCreatedAction,
  query_deleted: messages.queryDeletedAction,
  query_imported: messages.queryImportedAction,
  file_uploaded: messages.fileUploadedAction,
  file_translations_imported: messages.fileTranslationsImportedAction,
  string_segment_translation_updated: messages.stringSegmentTranslationUpdatedAction,
  string_segment_approved: messages.stringSegmentApprovedAction,
  string_segment_status_changed: messages.stringSegmentStatusChangedAction,
  string_segment_hidden: messages.stringSegmentHiddenAction,
  string_segment_unhidden: messages.stringSegmentUnhiddenAction,
  string_segment_locked: messages.stringSegmentLockedAction,
  string_segment_source_approved: messages.stringSegmentSourceApprovedAction,
  string_segment_source_review_requested: messages.stringSegmentSourceReviewRequestedAction,
  string_segment_unlocked: messages.stringSegmentUnlockedAction,
  string_segment_commented: messages.stringSegmentCommentedAction,
  string_segment_qa_finding_ignored: messages.stringSegmentQaFindingIgnoredAction,
  string_segment_qa_finding_reopened: messages.stringSegmentQaFindingReopenedAction,
  string_segment_qa_error_marked: messages.stringSegmentQaErrorMarkedAction,
  string_segment_qa_error_removed: messages.stringSegmentQaErrorRemovedAction,
  string_segment_qa_finding_reclassified: messages.stringSegmentQaFindingReclassifiedAction,
  dictionary_created: messages.dictionaryCreatedAction,
  dictionary_deleted: messages.dictionaryDeletedAction,
  dictionary_imported: messages.dictionaryImportedAction,
  dictionary_words_added: messages.dictionaryWordsAddedAction,
  dictionary_words_removed: messages.dictionaryWordsRemovedAction,
  dictionary_words_moved: messages.dictionaryWordsMovedAction,
  dictionary_word_match_case_changed: messages.dictionaryWordMatchCaseChangedAction,
  dictionary_updated: messages.dictionaryUpdatedAction,
  dictionary_status_changed: messages.dictionaryStatusChangedAction,
  dictionary_project_attached: messages.dictionaryProjectAttachedAction,
  linked_domain_created: messages.linkedDomainCreatedAction,
  linked_domain_verified: messages.linkedDomainVerifiedAction,
  linked_domain_cancelled: messages.linkedDomainCancelledAction,
  linked_domain_markets_changed: messages.linkedDomainMarketsChangedAction,
  webhook_endpoint_created: messages.webhookEndpointCreatedAction,
  webhook_endpoint_updated: messages.webhookEndpointUpdatedAction,
  webhook_endpoint_deleted: messages.webhookEndpointDeletedAction,
  webhook_endpoint_secret_rotated: messages.webhookEndpointSecretRotatedAction,
  notification_email_updated: messages.notificationEmailUpdatedAction,
  cdn_destination_created: messages.cdnDestinationCreatedAction,
  cdn_destination_updated: messages.cdnDestinationUpdatedAction,
  cdn_destination_deleted: messages.cdnDestinationDeletedAction,
  ota_distribution_created: messages.otaDistributionCreatedAction,
  ota_distribution_updated: messages.otaDistributionUpdatedAction,
  ota_distribution_released: messages.otaDistributionReleasedAction,
  ota_distribution_rotated: messages.otaDistributionRotatedAction,
  ota_distribution_revoked: messages.otaDistributionRevokedAction,
  ota_distribution_moved: messages.otaDistributionMovedAction,
  hyperlab_experiment_created: messages.hyperlabExperimentCreatedAction,
  hyperlab_experiment_updated: messages.hyperlabExperimentUpdatedAction,
  hyperlab_experiment_status_changed: messages.hyperlabExperimentStatusChangedAction,
  hyperlab_experiment_deleted: messages.hyperlabExperimentDeletedAction,
  tms_agent_automation_updated: messages.tmsAgentAutomationUpdatedAction,
  tms_agent_automation_removed: messages.tmsAgentAutomationRemovedAction,
  team_created: messages.teamCreatedAction,
  team_updated: messages.teamUpdatedAction,
  team_deleted: messages.teamDeletedAction,
  team_member_added: messages.teamMemberAddedAction,
  team_member_removed: messages.teamMemberRemovedAction,
  project_access_granted: messages.projectAccessGrantedAction,
  project_access_updated: messages.projectAccessUpdatedAction,
  project_access_revoked: messages.projectAccessRevokedAction,
  dictionary_project_detached: messages.dictionaryProjectDetachedAction,
  guideline_document_uploaded: messages.guidelineDocumentUploadedAction,
  guideline_document_updated: messages.guidelineDocumentUpdatedAction,
  guideline_document_deleted: messages.guidelineDocumentDeletedAction,
  guideline_document_linked: messages.guidelineDocumentLinkedAction,
  guideline_document_unlinked: messages.guidelineDocumentUnlinkedAction,
  guideline_document_source_changed: messages.guidelineDocumentSourceChangedAction,
  guideline_document_source_failed: messages.guidelineDocumentSourceFailedAction,
  guideline_document_project_attached: messages.guidelineDocumentProjectAttachedAction,
  guideline_document_project_detached: messages.guidelineDocumentProjectDetachedAction,
  project_branch_created: messages.projectBranchCreatedAction,
  project_branch_updated: messages.projectBranchUpdatedAction,
  project_branch_deleted: messages.projectBranchDeletedAction,
  project_branch_merged: messages.projectBranchMergedAction,
  project_branch_synced: messages.projectBranchSyncedAction,
  translations_reverted: messages.translationsRevertedAction,
  project_template_created: messages.projectTemplateCreatedAction,
  project_template_updated: messages.projectTemplateUpdatedAction,
  project_template_deleted: messages.projectTemplateDeletedAction,
  linked_domain_project_changed: messages.linkedDomainProjectChangedAction,
} satisfies Record<ImplementedActivityEventType, MessageDescriptor>;

export const activityLogEventActions = eventActions;

type ActivityVisual = {
  tone: IconTileTone;
  icon: Icon;
};

const EDITED: ActivityVisual = { icon: PencilSimpleIcon, tone: "subtle" };
const APPROVED: ActivityVisual = { icon: CheckCircleIcon, tone: "success" };
const SENT_BACK: ActivityVisual = { icon: ArrowUUpLeftIcon, tone: "warning" };
const LOCKED: ActivityVisual = { icon: PadlockIcon, tone: "content" };
const HIDDEN: ActivityVisual = { icon: EyeSlashIcon, tone: "content" };
const QA: ActivityVisual = { icon: QaIcon, tone: "info" };

/** What was done to a string, much as the string's own Activity tab in the content editor shows it. */
const STRING_EVENT_VISUALS: Partial<Record<ImplementedActivityEventType, ActivityVisual>> = {
  string_segment_translation_updated: EDITED,
  string_segment_approved: APPROVED,
  string_segment_source_approved: APPROVED,
  string_segment_source_review_requested: SENT_BACK,
  string_segment_commented: { icon: CommentIcon, tone: "info" },
  string_segment_locked: LOCKED,
  string_segment_unlocked: LOCKED,
  string_segment_hidden: HIDDEN,
  string_segment_unhidden: HIDDEN,
  string_segment_qa_finding_ignored: QA,
  string_segment_qa_finding_reopened: QA,
  string_segment_qa_error_marked: QA,
  string_segment_qa_error_removed: QA,
  string_segment_qa_finding_reclassified: QA,
};

function activityVisual(eventType: ImplementedActivityEventType): ActivityVisual {
  if (eventType.startsWith("member_")) {
    return { icon: MembersIcon, tone: "info" };
  }
  if (eventType.startsWith("workspace_")) {
    return { icon: WorkspaceIcon, tone: "primary" };
  }
  if (
    eventType.startsWith("personal_access_token_") ||
    eventType.startsWith("organization_api_key_")
  ) {
    return { icon: KeyIcon, tone: "warning" };
  }
  if (eventType.startsWith("integration_")) {
    return { icon: IntegrationsIcon, tone: "success" };
  }
  if (eventType === "translations_reverted") {
    return SENT_BACK;
  }
  if (eventType.startsWith("project_")) {
    return { icon: ProjectsIcon, tone: "primary" };
  }
  if (eventType.startsWith("glossary_")) {
    return { icon: GlossariesIcon, tone: "warning" };
  }
  if (eventType.startsWith("automation_")) {
    return { icon: AutomationsIcon, tone: "success" };
  }
  if (eventType.startsWith("visual_workflow_")) {
    return { icon: AutomationsIcon, tone: "primary" };
  }
  if (eventType.startsWith("query_")) {
    return { icon: QueriesIcon, tone: "info" };
  }
  if (eventType.startsWith("file_")) {
    return { icon: ProjectFilesIcon, tone: "primary" };
  }
  const stringVisual = STRING_EVENT_VISUALS[eventType];
  if (stringVisual) {
    return stringVisual;
  }
  if (eventType.startsWith("string_segment_")) {
    return { icon: TextTIcon, tone: "warning" };
  }
  if (eventType.startsWith("dictionary_")) {
    return { icon: DictionariesIcon, tone: "warning" };
  }
  if (eventType.startsWith("linked_domain_")) {
    return { icon: GlobeIcon, tone: "success" };
  }
  if (eventType.startsWith("job_")) {
    return { icon: JobsIcon, tone: "info" };
  }
  if (eventType.startsWith("team_")) {
    return { icon: TeamsIcon, tone: "info" };
  }
  if (eventType.startsWith("guideline_")) {
    return { icon: GuidelineIcon, tone: "info" };
  }
  if (eventType.startsWith("notification_email_")) {
    return { icon: EnvelopeIcon, tone: "info" };
  }
  if (
    eventType.startsWith("webhook_endpoint_") ||
    eventType.startsWith("cdn_destination_") ||
    eventType.startsWith("ota_distribution_")
  ) {
    return { icon: ReleasesIcon, tone: "info" };
  }
  return { icon: TranslationMemoriesIcon, tone: "info" };
}

function targetDisplayName(item: ActivityLogItem): string | null {
  // The person who left is the actor already shown on the row.
  if (item.eventType === "member_left") return null;
  if (item.target.displayName) return item.target.displayName;
  if (
    item.eventType.startsWith("integration_") &&
    typeof item.payload.integrationKind === "string"
  ) {
    return item.payload.integrationKind;
  }
  if (
    (item.eventType === "personal_access_token_created" ||
      item.eventType === "personal_access_token_revoked" ||
      item.eventType === "organization_api_key_created" ||
      item.eventType === "organization_api_key_revoked") &&
    typeof item.payload.keyPrefix === "string"
  ) {
    return item.payload.keyPrefix;
  }
  return null;
}

function userFilterValue(actor: ActivityLogActor): string | null {
  if (actor.userId) {
    return `user:${actor.userId}`;
  }
  if (actor.kind === "system" || actor.kind === "agent") {
    return actor.kind;
  }
  return null;
}

function apiKeyLabel(actor: ActivityLogActor): string | null {
  if (actor.kind !== "api_key" && !actor.credentialId) {
    return null;
  }
  return actor.credentialName || actor.keyPrefix || actor.credentialId;
}

function payloadString(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function payloadEntries(payload: Record<string, unknown>): Array<[string, string]> {
  return Object.entries(payload).flatMap(([key, value]) => {
    if (value == null || value === "") {
      return [];
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return [[key, String(value)]];
    }
    if (Array.isArray(value) && value.every((item) => typeof item !== "object")) {
      return [[key, value.map(String).join(", ")]];
    }
    return [];
  });
}

/** Switching AI off or on is worth reading at a glance, not only in the details. */
const AI_SWITCH_ACTIONS = {
  workspace_updated: {
    off: messages.workspaceAiSwitchedOffAction,
    on: messages.workspaceAiSwitchedOnAction,
  },
  team_updated: { off: messages.teamAiSwitchedOffAction, on: messages.teamAiSwitchedOnAction },
  project_settings_changed: {
    off: messages.projectAiSwitchedOffAction,
    on: messages.projectAiSwitchedOnAction,
  },
} as const;

function activityActionMessage({ eventType, payload }: ActivityLogItem): MessageDescriptor {
  if (eventType === "string_segment_translation_updated" && payload.change === "added") {
    return messages.stringSegmentTranslationAddedAction;
  }
  if (
    (eventType === "workspace_updated" ||
      eventType === "team_updated" ||
      eventType === "project_settings_changed") &&
    typeof payload.aiDisabled === "boolean"
  ) {
    return AI_SWITCH_ACTIONS[eventType][payload.aiDisabled ? "off" : "on"];
  }
  // A newer go-svc can send an event type that this web app doesn't know yet.
  const known: Partial<Record<string, MessageDescriptor>> = eventActions;
  return known[eventType] ?? messages.unknownEventAction;
}

function DetailRow({
  label,
  mono = true,
  value,
}: {
  label: string;
  mono?: boolean;
  value: string;
}) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 wrap-anywhere text-foreground", mono && "font-mono")}>{value}</dd>
    </div>
  );
}

const linkClassName = "underline-offset-2 hover:text-foreground hover:underline";

function ActivityLogRow({
  item,
  now,
  onActorFilter,
  links,
  density,
  variant,
}: {
  item: ActivityLogItem;
  now: number;
  onActorFilter?: (value: string) => void;
  links: ActivityLogLinks;
  density: "list" | "compact";
  variant: "card" | "plain";
}) {
  const intl = useIntl();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();

  const displayName = targetDisplayName(item);
  const visual = activityVisual(item.eventType);
  const userFilter = userFilterValue(item.actor);
  const keyLabel = apiKeyLabel(item.actor);
  const occurredAt = formatTimestamp(item.createdAt, intl);
  const details = payloadEntries(item.payload);
  const targetLocale = payloadString(item.payload, "targetLocale");
  const modelId = payloadString(item.payload, "modelId");
  // A deleted job has no page left to open.
  const jobId = item.eventType === "job_deleted" ? null : payloadString(item.payload, "jobId");
  const projectId = payloadString(item.payload, "projectId");
  const actionMessage = activityActionMessage(item);

  const actorNode =
    userFilter && onActorFilter ? (
      <button
        type="button"
        className="font-medium text-foreground underline-offset-2 hover:underline"
        onClick={() => onActorFilter(userFilter)}
        aria-label={intl.formatMessage(messages.filterByActor, { name: item.actor.displayName })}
      >
        {item.actor.displayName}
      </button>
    ) : (
      <Text tagName="span" weight="medium" tone="content" size="inherit">
        {item.actor.displayName}
      </Text>
    );

  const targetNode = displayName ? (
    <>
      {" · "}
      {item.target.href ? (
        links.renderTarget(item.target.href, {
          className: "font-medium text-foreground underline-offset-2 hover:underline",
          children: displayName,
        })
      ) : (
        <Text tagName="span" weight="medium" tone="content" size="inherit">
          {displayName}
        </Text>
      )}
    </>
  ) : (
    ""
  );

  const apiKeyText = keyLabel
    ? item.actor.keyPrefix
      ? intl.formatMessage(messages.viaApiKeyWithPrefix, {
          name: item.actor.credentialName || keyLabel,
          prefix: item.actor.keyPrefix,
        })
      : intl.formatMessage(messages.viaApiKey, { name: keyLabel })
    : null;

  return (
    <ListItem>
      <Box
        display="flex"
        spacing="1.5u"
        paddingX={variant === "plain" ? "0.5u" : { base: "2u", medium: "3u" }}
      >
        <IconTile
          tone={visual.tone}
          size={density === "compact" ? "xs" : "sm"}
          shape="circle"
          align="text"
        >
          {createElement(visual.icon, { size: density === "compact" ? 12 : 14 })}
        </IconTile>
        <Box minWidth="0" flexSize="grow">
          <Row spacing="1.5u" alignY="start">
            <Text minWidth="0" flexSize="grow" size="small" breakBehavior="word" tone="subtle">
              {intl.formatMessage(messages.eventDescription, {
                actor: actorNode,
                action: intl.formatMessage(actionMessage),
                target: targetNode,
              })}
            </Text>
            <Box
              tagName="span"
              flexSize="fixed"
              paddingTop="0.25u"
              textSize="xsmall"
              textTone="subtle"
            >
              <RelativeTime value={item.createdAt} now={now} />
            </Box>
          </Row>
          <Box paddingTop={density === "compact" ? "0.25u" : "0.5u"}>
            <Row
              spacing="1.5u"
              spacingY="0.5u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
              textSize="xsmall"
              textTone="subtle"
            >
              {targetLocale ? <Language locale={targetLocale} show="name" /> : null}
              {modelId ? (
                <Tooltip>
                  <TooltipTrigger render={<Box tagName="span" />}>
                    {intl.formatMessage(messages.translationModel, {
                      model: formatModelName(modelId),
                    })}
                  </TooltipTrigger>
                  <TooltipContent>{modelId}</TooltipContent>
                </Tooltip>
              ) : null}
              {projectId && jobId
                ? links.renderJob?.(
                    { projectId, jobId },
                    { className: linkClassName, children: intl.formatMessage(messages.viewJob) },
                  )
                : null}
              {apiKeyText ? (
                item.actor.credentialId && onActorFilter ? (
                  <button
                    type="button"
                    className={linkClassName}
                    onClick={() => onActorFilter(`api_key:${item.actor.credentialId}`)}
                  >
                    {apiKeyText}
                    <VisuallyHidden>
                      {" "}
                      {intl.formatMessage(messages.filterByApiKey, { name: keyLabel })}
                    </VisuallyHidden>
                  </button>
                ) : (
                  <Text tagName="span" size="inherit">
                    {apiKeyText}
                  </Text>
                )
              ) : null}
              {item.actor.credentialId
                ? links.renderApiKeys?.({
                    className: linkClassName,
                    children: intl.formatMessage(messages.viewApiKeys),
                  })
                : null}
              <button
                type="button"
                className="inline-flex items-center gap-1 hover:text-foreground"
                aria-expanded={detailsOpen}
                aria-controls={detailsId}
                onClick={() => setDetailsOpen((open) => !open)}
              >
                <CaretRightIcon
                  size={10}
                  weight="bold"
                  aria-hidden="true"
                  className={cn("transition-transform", detailsOpen && "rotate-90")}
                />
                {intl.formatMessage(messages.showDetails)}
              </button>
            </Row>
          </Box>
          {detailsOpen ? (
            <dl
              id={detailsId}
              className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-md bg-muted-faint p-3 text-xs"
              aria-label={intl.formatMessage(messages.detailsLabel)}
            >
              <DetailRow
                label={intl.formatMessage(messages.actorKindDetail)}
                value={item.actor.kind}
              />
              {item.actor.userId ? (
                <DetailRow
                  label={intl.formatMessage(messages.userIdDetail)}
                  value={item.actor.userId}
                />
              ) : null}
              {item.actor.credentialId ? (
                <DetailRow
                  label={intl.formatMessage(messages.credentialIdDetail)}
                  value={item.actor.credentialId}
                />
              ) : null}
              {item.actor.credentialName ? (
                <DetailRow
                  label={intl.formatMessage(messages.credentialNameDetail)}
                  mono={false}
                  value={item.actor.credentialName}
                />
              ) : null}
              {item.actor.keyPrefix ? (
                <DetailRow
                  label={intl.formatMessage(messages.keyPrefixDetail)}
                  value={item.actor.keyPrefix}
                />
              ) : null}
              <DetailRow
                label={intl.formatMessage(messages.eventTypeDetail)}
                value={item.eventType}
              />
              <DetailRow
                label={intl.formatMessage(messages.targetKindDetail)}
                value={item.target.kind}
              />
              {item.target.id ? (
                <DetailRow
                  label={intl.formatMessage(messages.targetIdDetail)}
                  value={item.target.id}
                />
              ) : null}
              <DetailRow
                label={intl.formatMessage(messages.occurredAtDetail)}
                mono={false}
                value={occurredAt}
              />
              {details.length > 0 ? (
                <>
                  <dt className="col-span-2 mt-2 font-medium text-foreground">
                    {intl.formatMessage(messages.payloadDetail)}
                  </dt>
                  {details.map(([key, value]) => (
                    <DetailRow key={key} label={key} mono={false} value={value} />
                  ))}
                </>
              ) : null}
            </dl>
          ) : null}
        </Box>
      </Box>
    </ListItem>
  );
}

export function ActivityLogList({
  activityLogs,
  now = Date.now(),
  onActorFilter,
  links,
  variant = "card",
  density = "list",
}: {
  activityLogs: ActivityLogItem[];
  now?: number;
  onActorFilter?: (value: string) => void;
  links: ActivityLogLinks;
  variant?: "card" | "plain";
  density?: "list" | "compact";
}) {
  const list = (
    <List ordered variant="divided" density={density === "compact" ? "compact" : "default"}>
      {activityLogs.map((item) => (
        <ActivityLogRow
          key={item.id}
          item={item}
          now={now}
          onActorFilter={onActorFilter}
          links={links}
          density={density}
          variant={variant}
        />
      ))}
    </List>
  );

  if (variant === "plain") {
    return list;
  }

  return <Card>{list}</Card>;
}
