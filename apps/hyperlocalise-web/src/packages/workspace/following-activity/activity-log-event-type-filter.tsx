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
import { FunnelSimpleIcon, GlobeIcon, Icon, KeyIcon, TextTIcon } from "@phosphor-icons/react";
import {
  AutomationsIcon,
  DictionariesIcon,
  GlossariesIcon,
  GuidelineIcon,
  IntegrationsIcon,
  JobsIcon,
  MembersIcon,
  ProjectFilesIcon,
  ProjectsIcon,
  QueriesIcon,
  ReleasesIcon,
  TeamsIcon,
  TranslationMemoriesIcon,
  WorkspaceIcon,
} from "@/components/ui/app-icons";
import { RemovableChip } from "@/components/ui/removable-chip";
import { createElement, useMemo, useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  IMPLEMENTED_ACTIVITY_EVENT_TYPES,
  type ImplementedActivityEventType,
} from "@/lib/activity-log/activity-log-contract";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";

import { activityLogsPageContentMessages as messages } from "./activity-logs.messages";

type EventTypeGroup = {
  eventTypes: readonly ImplementedActivityEventType[];
  icon: Icon;
  label: MessageDescriptor;
};

const eventTypeGroups: readonly EventTypeGroup[] = [
  {
    icon: MembersIcon,
    label: messages.membershipEventGroup,
    eventTypes: [
      "member_invited",
      "member_invite_resent",
      "member_invite_revoked",
      "member_joined",
      "member_role_changed",
      "member_removed",
      "member_left",
    ],
  },
  {
    icon: WorkspaceIcon,
    label: messages.workspaceEventGroup,
    eventTypes: ["workspace_updated", "workspace_archived", "activity_log_exported"],
  },
  {
    icon: KeyIcon,
    label: messages.accessEventGroup,
    eventTypes: [
      "personal_access_token_created",
      "personal_access_token_revoked",
      "organization_api_key_created",
      "organization_api_key_revoked",
    ],
  },
  {
    icon: IntegrationsIcon,
    label: messages.integrationEventGroup,
    eventTypes: [
      "integration_connected",
      "integration_disconnected",
      "integration_credential_revealed",
      "integration_credential_rotated",
    ],
  },
  {
    icon: ProjectsIcon,
    label: messages.projectEventGroup,
    eventTypes: [
      "project_created",
      "project_deleted",
      "project_settings_changed",
      "project_strings_updated",
      "project_branch_created",
      "project_branch_updated",
      "project_branch_deleted",
      "project_branch_merged",
      "project_branch_synced",
      "translations_reverted",
      "project_template_created",
      "project_template_updated",
      "project_template_deleted",
    ],
  },
  {
    icon: GlossariesIcon,
    label: messages.glossaryEventGroup,
    eventTypes: [
      "glossary_created",
      "glossary_deleted",
      "glossary_imported",
      "glossary_exported",
      "glossary_project_attached",
      "glossary_project_detached",
    ],
  },
  {
    icon: TranslationMemoriesIcon,
    label: messages.translationMemoryEventGroup,
    eventTypes: [
      "translation_memory_created",
      "translation_memory_deleted",
      "translation_memory_imported",
      "translation_memory_exported",
      "translation_memory_entries_deleted",
      "translation_memory_project_attached",
      "translation_memory_project_detached",
      "translation_memory_promoted",
      "translation_memory_action_rejected",
    ],
  },
  {
    icon: JobsIcon,
    label: messages.jobEventGroup,
    eventTypes: [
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
    ],
  },
  {
    icon: AutomationsIcon,
    label: messages.automationEventGroup,
    eventTypes: [
      "automation_created",
      "automation_deleted",
      "automation_run_started",
      "automation_enabled",
      "automation_disabled",
      "tms_agent_automation_updated",
      "tms_agent_automation_removed",
    ],
  },
  {
    icon: AutomationsIcon,
    label: messages.visualWorkflowEventGroup,
    eventTypes: [
      "visual_workflow_created",
      "visual_workflow_deleted",
      "visual_workflow_published",
      "visual_workflow_enabled",
      "visual_workflow_disabled",
      "visual_workflow_run_started",
      "visual_workflow_approval_requested",
      "visual_workflow_approval_decided",
    ],
  },
  {
    icon: QueriesIcon,
    label: messages.queryEventGroup,
    eventTypes: ["query_created", "query_deleted", "query_imported"],
  },
  {
    icon: ProjectFilesIcon,
    label: messages.fileEventGroup,
    eventTypes: ["file_uploaded", "file_translations_imported"],
  },
  {
    icon: TextTIcon,
    label: messages.stringSegmentEventGroup,
    eventTypes: [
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
    ],
  },
  {
    icon: DictionariesIcon,
    label: messages.dictionaryEventGroup,
    eventTypes: [
      "dictionary_created",
      "dictionary_deleted",
      "dictionary_imported",
      "dictionary_words_added",
      "dictionary_words_removed",
      "dictionary_words_moved",
      "dictionary_word_match_case_changed",
      "dictionary_updated",
      "dictionary_status_changed",
      "dictionary_project_attached",
      "dictionary_project_detached",
    ],
  },
  {
    icon: GlobeIcon,
    label: messages.linkedDomainEventGroup,
    eventTypes: [
      "linked_domain_created",
      "linked_domain_verified",
      "linked_domain_cancelled",
      "linked_domain_markets_changed",
      "linked_domain_project_changed",
    ],
  },
  {
    icon: ReleasesIcon,
    label: messages.deliveryEventGroup,
    eventTypes: [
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
      "ota_distribution_revoked",
      "ota_distribution_moved",
      "hyperlab_experiment_created",
      "hyperlab_experiment_updated",
      "hyperlab_experiment_status_changed",
      "hyperlab_experiment_deleted",
    ],
  },
  {
    icon: TeamsIcon,
    label: messages.teamEventGroup,
    eventTypes: [
      "team_created",
      "team_updated",
      "team_deleted",
      "team_member_added",
      "team_member_removed",
      "project_access_granted",
      "project_access_updated",
      "project_access_revoked",
    ],
  },
  {
    icon: GuidelineIcon,
    label: messages.guidelineEventGroup,
    eventTypes: [
      "guideline_document_uploaded",
      "guideline_document_updated",
      "guideline_document_deleted",
      "guideline_document_linked",
      "guideline_document_unlinked",
      "guideline_document_source_changed",
      "guideline_document_source_failed",
      "guideline_document_project_attached",
      "guideline_document_project_detached",
    ],
  },
];

const eventTypeLabels = {
  member_invited: messages.memberInvitedEventType,
  member_invite_resent: messages.memberInviteResentEventType,
  member_invite_revoked: messages.memberInviteRevokedEventType,
  member_joined: messages.memberJoinedEventType,
  member_role_changed: messages.memberRoleChangedEventType,
  member_removed: messages.memberRemovedEventType,
  member_left: messages.memberLeftEventType,
  workspace_updated: messages.workspaceUpdatedEventType,
  workspace_archived: messages.workspaceArchivedEventType,
  activity_log_exported: messages.activityLogExportedEventType,
  personal_access_token_created: messages.personalAccessTokenCreatedEventType,
  personal_access_token_revoked: messages.personalAccessTokenRevokedEventType,
  organization_api_key_created: messages.organizationApiKeyCreatedEventType,
  organization_api_key_revoked: messages.organizationApiKeyRevokedEventType,
  integration_connected: messages.integrationConnectedEventType,
  integration_disconnected: messages.integrationDisconnectedEventType,
  integration_credential_revealed: messages.integrationCredentialRevealedEventType,
  integration_credential_rotated: messages.integrationCredentialRotatedEventType,
  project_created: messages.projectCreatedEventType,
  project_deleted: messages.projectDeletedEventType,
  project_settings_changed: messages.projectSettingsChangedEventType,
  project_strings_updated: messages.projectStringsUpdatedEventType,
  glossary_created: messages.glossaryCreatedEventType,
  glossary_deleted: messages.glossaryDeletedEventType,
  glossary_imported: messages.glossaryImportedEventType,
  glossary_exported: messages.glossaryExportedEventType,
  glossary_project_attached: messages.glossaryProjectAttachedEventType,
  glossary_project_detached: messages.glossaryProjectDetachedEventType,
  translation_memory_created: messages.translationMemoryCreatedEventType,
  translation_memory_deleted: messages.translationMemoryDeletedEventType,
  translation_memory_imported: messages.translationMemoryImportedEventType,
  translation_memory_exported: messages.translationMemoryExportedEventType,
  translation_memory_entries_deleted: messages.translationMemoryEntriesDeletedEventType,
  translation_memory_project_attached: messages.translationMemoryProjectAttachedEventType,
  translation_memory_project_detached: messages.translationMemoryProjectDetachedEventType,
  translation_memory_promoted: messages.translationMemoryPromotedEventType,
  translation_memory_action_rejected: messages.translationMemoryActionRejectedEventType,
  job_created: messages.jobCreatedEventType,
  job_cancelled: messages.jobCancelledEventType,
  job_deleted: messages.jobDeletedEventType,
  job_failed: messages.jobFailedEventType,
  job_updated: messages.jobUpdatedEventType,
  job_retried: messages.jobRetriedEventType,
  job_completed: messages.jobCompletedEventType,
  job_opened: messages.jobOpenedEventType,
  job_reopened: messages.jobReopenedEventType,
  job_claimed: messages.jobClaimedEventType,
  job_released: messages.jobReleasedEventType,
  job_accepted: messages.jobAcceptedEventType,
  job_declined: messages.jobDeclinedEventType,
  job_reference_file_opened: messages.jobReferenceFileOpenedEventType,
  automation_created: messages.automationCreatedEventType,
  automation_deleted: messages.automationDeletedEventType,
  automation_run_started: messages.automationRunStartedEventType,
  automation_enabled: messages.automationEnabledEventType,
  automation_disabled: messages.automationDisabledEventType,
  visual_workflow_created: messages.visualWorkflowCreatedEventType,
  visual_workflow_deleted: messages.visualWorkflowDeletedEventType,
  visual_workflow_published: messages.visualWorkflowPublishedEventType,
  visual_workflow_enabled: messages.visualWorkflowEnabledEventType,
  visual_workflow_disabled: messages.visualWorkflowDisabledEventType,
  visual_workflow_run_started: messages.visualWorkflowRunStartedEventType,
  visual_workflow_approval_requested: messages.visualWorkflowApprovalRequestedEventType,
  visual_workflow_approval_decided: messages.visualWorkflowApprovalDecidedEventType,
  query_created: messages.queryCreatedEventType,
  query_deleted: messages.queryDeletedEventType,
  query_imported: messages.queryImportedEventType,
  file_uploaded: messages.fileUploadedEventType,
  file_translations_imported: messages.fileTranslationsImportedEventType,
  string_segment_translation_updated: messages.stringSegmentTranslationUpdatedEventType,
  string_segment_approved: messages.stringSegmentApprovedEventType,
  string_segment_status_changed: messages.stringSegmentStatusChangedEventType,
  string_segment_hidden: messages.stringSegmentHiddenEventType,
  string_segment_unhidden: messages.stringSegmentUnhiddenEventType,
  string_segment_locked: messages.stringSegmentLockedEventType,
  string_segment_source_approved: messages.stringSegmentSourceApprovedEventType,
  string_segment_source_review_requested: messages.stringSegmentSourceReviewRequestedEventType,
  string_segment_unlocked: messages.stringSegmentUnlockedEventType,
  string_segment_commented: messages.stringSegmentCommentedEventType,
  string_segment_comments_deleted: messages.stringSegmentCommentsDeletedEventType,
  string_segment_qa_finding_ignored: messages.stringSegmentQaFindingIgnoredEventType,
  string_segment_qa_finding_reopened: messages.stringSegmentQaFindingReopenedEventType,
  string_segment_qa_error_marked: messages.stringSegmentQaErrorMarkedEventType,
  string_segment_qa_error_removed: messages.stringSegmentQaErrorRemovedEventType,
  string_segment_qa_finding_reclassified: messages.stringSegmentQaFindingReclassifiedEventType,
  dictionary_created: messages.dictionaryCreatedEventType,
  dictionary_deleted: messages.dictionaryDeletedEventType,
  dictionary_imported: messages.dictionaryImportedEventType,
  dictionary_words_added: messages.dictionaryWordsAddedEventType,
  dictionary_words_removed: messages.dictionaryWordsRemovedEventType,
  dictionary_words_moved: messages.dictionaryWordsMovedEventType,
  dictionary_word_match_case_changed: messages.dictionaryWordMatchCaseChangedEventType,
  dictionary_updated: messages.dictionaryUpdatedEventType,
  dictionary_status_changed: messages.dictionaryStatusChangedEventType,
  dictionary_project_attached: messages.dictionaryProjectAttachedEventType,
  linked_domain_created: messages.linkedDomainCreatedEventType,
  linked_domain_verified: messages.linkedDomainVerifiedEventType,
  linked_domain_cancelled: messages.linkedDomainCancelledEventType,
  linked_domain_markets_changed: messages.linkedDomainMarketsChangedEventType,
  webhook_endpoint_created: messages.webhookEndpointCreatedEventType,
  webhook_endpoint_updated: messages.webhookEndpointUpdatedEventType,
  webhook_endpoint_deleted: messages.webhookEndpointDeletedEventType,
  webhook_endpoint_secret_rotated: messages.webhookEndpointSecretRotatedEventType,
  notification_email_updated: messages.notificationEmailUpdatedEventType,
  cdn_destination_created: messages.cdnDestinationCreatedEventType,
  cdn_destination_updated: messages.cdnDestinationUpdatedEventType,
  cdn_destination_deleted: messages.cdnDestinationDeletedEventType,
  ota_distribution_created: messages.otaDistributionCreatedEventType,
  ota_distribution_updated: messages.otaDistributionUpdatedEventType,
  ota_distribution_released: messages.otaDistributionReleasedEventType,
  ota_distribution_rotated: messages.otaDistributionRotatedEventType,
  ota_distribution_revoked: messages.otaDistributionRevokedEventType,
  ota_distribution_moved: messages.otaDistributionMovedEventType,
  hyperlab_experiment_created: messages.hyperlabExperimentCreatedEventType,
  hyperlab_experiment_updated: messages.hyperlabExperimentUpdatedEventType,
  hyperlab_experiment_status_changed: messages.hyperlabExperimentStatusChangedEventType,
  hyperlab_experiment_deleted: messages.hyperlabExperimentDeletedEventType,
  tms_agent_automation_updated: messages.tmsAgentAutomationUpdatedEventType,
  tms_agent_automation_removed: messages.tmsAgentAutomationRemovedEventType,
  team_created: messages.teamCreatedEventType,
  team_updated: messages.teamUpdatedEventType,
  team_deleted: messages.teamDeletedEventType,
  team_member_added: messages.teamMemberAddedEventType,
  team_member_removed: messages.teamMemberRemovedEventType,
  project_access_granted: messages.projectAccessGrantedEventType,
  project_access_updated: messages.projectAccessUpdatedEventType,
  project_access_revoked: messages.projectAccessRevokedEventType,
  dictionary_project_detached: messages.dictionaryProjectDetachedEventType,
  guideline_document_uploaded: messages.guidelineDocumentUploadedEventType,
  guideline_document_updated: messages.guidelineDocumentUpdatedEventType,
  guideline_document_deleted: messages.guidelineDocumentDeletedEventType,
  guideline_document_linked: messages.guidelineDocumentLinkedEventType,
  guideline_document_unlinked: messages.guidelineDocumentUnlinkedEventType,
  guideline_document_source_changed: messages.guidelineDocumentSourceChangedEventType,
  guideline_document_source_failed: messages.guidelineDocumentSourceFailedEventType,
  guideline_document_project_attached: messages.guidelineDocumentProjectAttachedEventType,
  guideline_document_project_detached: messages.guidelineDocumentProjectDetachedEventType,
  project_branch_created: messages.projectBranchCreatedEventType,
  project_branch_updated: messages.projectBranchUpdatedEventType,
  project_branch_deleted: messages.projectBranchDeletedEventType,
  project_branch_merged: messages.projectBranchMergedEventType,
  project_branch_synced: messages.projectBranchSyncedEventType,
  translations_reverted: messages.translationsRevertedEventType,
  project_template_created: messages.projectTemplateCreatedEventType,
  project_template_updated: messages.projectTemplateUpdatedEventType,
  project_template_deleted: messages.projectTemplateDeletedEventType,
  linked_domain_project_changed: messages.linkedDomainProjectChangedEventType,
} satisfies Record<ImplementedActivityEventType, MessageDescriptor>;

export const activityLogEventTypeLabels = eventTypeLabels;

export function ActivityLogEventTypeFilter({
  value,
  onChange,
}: {
  value: ImplementedActivityEventType[];
  onChange: (value: ImplementedActivityEventType[]) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => new Set(value), [value]);

  const toggleEventType = (eventType: ImplementedActivityEventType) => {
    const next = new Set(selected);
    if (next.has(eventType)) next.delete(eventType);
    else next.add(eventType);
    onChange(IMPLEMENTED_ACTIVITY_EVENT_TYPES.filter((item) => next.has(item)));
  };

  const formatEventType = (eventType: ImplementedActivityEventType) =>
    intl.formatMessage(eventTypeLabels[eventType]);
  const selectedPreview = intl.formatList(value.slice(0, 2).map(formatEventType), { type: "unit" });
  const remainingCount = value.length - 2;

  return (
    <Box>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button type="button" variant="pill" />}>
          <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
            <Text tagName="span" tone="subtle" size="inherit">
              <FormattedMessage {...messages.eventTypeLabel} />
            </Text>
            <Text tagName="span" lineClamp={1} size="inherit">
              {value.length === 0 ? (
                <FormattedMessage {...messages.allEventTypes} />
              ) : (
                <Row tagName="span" spacing="1u" alignY="center" width="auto">
                  <Text tagName="span" lineClamp={1} size="inherit">
                    {selectedPreview}
                  </Text>
                  {remainingCount > 0 ? <Badge variant="secondary">+{remainingCount}</Badge> : null}
                </Row>
              )}
            </Text>
          </Row>
          {value.length > 0 ? (
            <Badge variant="outline">
              {intl.formatMessage(messages.selectedEventTypes, { count: value.length })}
            </Badge>
          ) : null}
        </PopoverTrigger>
        <PopoverContent align="start" width="xl" padding="1u" spacing="1.5u">
          <Box paddingX="1u" paddingTop="0.5u">
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <PopoverTitle>
                <Row tagName="span" spacing="1u" alignY="center" width="auto">
                  <FunnelSimpleIcon className="size-4 text-primary" />
                  <FormattedMessage {...messages.eventTypePickerTitle} />
                </Row>
              </PopoverTitle>
              <Row spacing="0.5u" alignY="center" width="auto">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onChange([...IMPLEMENTED_ACTIVITY_EVENT_TYPES])}
                  disabled={value.length === IMPLEMENTED_ACTIVITY_EVENT_TYPES.length}
                >
                  <FormattedMessage {...messages.selectAllEventTypes} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onChange([])}
                  disabled={value.length === 0}
                >
                  <FormattedMessage {...messages.clearEventTypes} />
                </Button>
              </Row>
            </Row>
          </Box>
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.searchEventTypes)} />
            <CommandList>
              <CommandItems
                items={eventTypeGroups}
                search={(group) =>
                  group.eventTypes.map((eventType) => ({ label: formatEventType(eventType) }))
                }
              >
                {(group) => (
                  <CommandGroup
                    key={group.label.id}
                    heading={
                      <Row tagName="span" spacing="1u" alignY="center" width="auto">
                        {createElement(group.icon, { className: "size-3.5 text-muted-foreground" })}
                        <Text tagName="span" size="inherit">
                          {intl.formatMessage(group.label)}
                        </Text>
                      </Row>
                    }
                  >
                    <CommandItems
                      items={group.eventTypes}
                      search={(eventType) => ({ label: formatEventType(eventType) })}
                    >
                      {(eventType) => {
                        const label = formatEventType(eventType);
                        const isSelected = selected.has(eventType);
                        return (
                          <CommandItem
                            key={eventType}
                            value={eventType}
                            checked={isSelected}
                            onSelect={() => toggleEventType(eventType)}
                          >
                            {/* The row owns the press and says whether it is checked. */}
                            <Checkbox checked={isSelected} decorative />
                            <Text tagName="span" lineClamp={1} size="inherit">
                              {label}
                            </Text>
                          </CommandItem>
                        );
                      }}
                    </CommandItems>
                  </CommandGroup>
                )}
              </CommandItems>
            </CommandList>
            <CommandEmpty>
              <FormattedMessage {...messages.noMatchingEventTypes} />
            </CommandEmpty>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length > 0 ? (
        <Row spacing="1u" wrap="wrap" constrainChildren={false} aria-live="polite">
          {value.slice(0, 3).map((eventType) => {
            const label = formatEventType(eventType);
            return (
              <RemovableChip
                key={eventType}
                removeLabel={intl.formatMessage(messages.removeEventType, { eventType: label })}
                onRemove={() => toggleEventType(eventType)}
              >
                {label}
              </RemovableChip>
            );
          })}
          {value.length > 3 ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.moreEventTypes} values={{ count: value.length - 3 }} />
            </Badge>
          ) : null}
        </Row>
      ) : null}
    </Box>
  );
}
