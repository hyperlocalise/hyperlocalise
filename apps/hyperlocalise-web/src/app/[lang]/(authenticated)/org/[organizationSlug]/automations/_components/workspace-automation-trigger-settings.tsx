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
"use client";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { AutomationTimeZoneSelect } from "@/components/automation/automation-time-zone-select";
import type { WorkspaceAutomationGithubTriggerEvent } from "@/lib/agents/workspace-automation-types";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { buildWorkspaceAutomationWebChatHref } from "@/lib/agents/workspace-automation-web-chat-url";
import {
  AutomationTrigger,
  type AutomationTriggerId,
} from "@/packages/automations/choosing-triggers/automation-trigger";
import {
  resolveContentfulTriggerContentTypes,
  type ContentfulConnectionOption,
} from "@/packages/automations/choosing-triggers/contentful-content-types";
import {
  ContentfulTriggerDetails,
  ContentfulTriggerFields,
} from "@/packages/automations/choosing-triggers/contentful-trigger";
import type { GithubRepositoryOption } from "@/packages/automations/choosing-triggers/github-repository";
import { GithubTriggerFields } from "@/packages/automations/choosing-triggers/github-trigger-fields";
import { GoogleDriveTriggerDetails } from "@/packages/automations/choosing-triggers/google-drive-trigger-details";
import { ScheduleFields } from "@/packages/automations/choosing-triggers/schedule-fields";
import { WebChatTriggerDetails } from "@/packages/automations/choosing-triggers/web-chat-trigger-details";
import {
  AUTOMATION_WEEKDAY_OPTIONS,
  addBranchPattern,
} from "@/packages/integrations/automating-repositories/github-repository-automation-view-model";
import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "@/packages/integrations/automating-repositories/github-repository-automation-view-model.messages";

import { WorkspaceAutomationCost } from "./workspace-automation-cost";
import { WebChatUrlCopyField } from "./web-chat-url-copy-field";
import { automationEditorMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";

type TriggerSettingsProps = {
  automationId?: string;
  contentfulConnected: boolean;
  contentfulConnections?: ContentfulConnectionOption[];
  disabled?: boolean;
  errors: Record<string, string | undefined>;
  form: WorkspaceAutomationFormState;
  githubConnected: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
  organizationSlug: string;
  repositories: GithubRepositoryOption[];
  /** Changed since the automation was saved. */
  unsaved?: boolean;
};

const GITHUB_EVENTS = {
  github_push: ["push"],
  github_pull_request: ["pull_request"],
  github_push_or_pull_request: ["push", "pull_request"],
} satisfies Partial<Record<AutomationTriggerId, WorkspaceAutomationGithubTriggerEvent[]>>;

/** The trigger the form describes. */
function currentTrigger(form: WorkspaceAutomationFormState): AutomationTriggerId {
  if (form.triggerMode !== "github") {
    return form.triggerMode;
  }
  const pullRequest = form.githubEvents.includes("pull_request");
  // A GitHub trigger with no events listens to pushes once saved.
  const push = form.githubEvents.includes("push") || !pullRequest;
  if (push && pullRequest) {
    return "github_push_or_pull_request";
  }
  return push ? "github_push" : "github_pull_request";
}

function selectGithubTrigger(
  form: WorkspaceAutomationFormState,
  repositories: GithubRepositoryOption[],
  events: WorkspaceAutomationGithubTriggerEvent[],
): WorkspaceAutomationFormState {
  if (form.triggerMode === "github") {
    return { ...form, githubEvents: events };
  }

  const defaultRepositoryId =
    form.githubInstallationRepositoryId ||
    repositories.find((repository) => repository.enabled)?.id ||
    repositories[0]?.id ||
    "";

  return {
    ...form,
    triggerMode: "github",
    githubEnabled: true,
    githubEvents: events,
    repositoryTargetKind: "github",
    githubInstallationRepositoryId: defaultRepositoryId,
    validationEnabled:
      form.githubMode === "agent"
        ? form.validationEnabled
        : form.pushSourceEnabled || form.pullTranslationsEnabled
          ? form.validationEnabled
          : true,
  };
}

/** The form after choosing another trigger, with what that trigger needs turned on. */
function selectTrigger(
  form: WorkspaceAutomationFormState,
  trigger: AutomationTriggerId,
  repositories: GithubRepositoryOption[],
): WorkspaceAutomationFormState {
  switch (trigger) {
    case "github_push":
    case "github_pull_request":
    case "github_push_or_pull_request":
      return selectGithubTrigger(form, repositories, [...GITHUB_EVENTS[trigger]]);
    case "contentful":
      return { ...form, triggerMode: "contentful", contentfulEnabled: true };
    case "google_drive":
      return { ...form, triggerMode: "google_drive", googleDriveEnabled: true };
    case "source_upload":
      return {
        ...form,
        triggerMode: "source_upload",
        createNativeTmsJobEnabled: true,
        createNativeTmsJobUseProjectTargetLocales: true,
        assignTranslateWithAgentEnabled: true,
      };
    default:
      return { ...form, triggerMode: trigger };
  }
}

/** The settings of the chosen trigger, on its line and below it. */
function useTriggerParts({
  automationId,
  contentfulConnected,
  contentfulConnections = [],
  disabled,
  errors,
  form,
  onChange,
  organizationSlug,
  repositories,
}: TriggerSettingsProps) {
  const intl = useIntl();

  switch (form.triggerMode) {
    case "scheduled":
      return {
        fields: (
          <ScheduleFields
            schedule={{
              cadence: form.scheduledCadence,
              dayOfWeek: form.scheduledDayOfWeek,
              hour: form.scheduledHourUtc,
            }}
            weekdays={AUTOMATION_WEEKDAY_OPTIONS.map(({ value }) => ({
              value,
              label: intl.formatMessage(AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[value]),
            }))}
            timeZoneField={
              <AutomationTimeZoneSelect
                size="sm"
                aria-label={intl.formatMessage(automationEditorMessages.scheduleTimezoneAriaLabel)}
                value={form.scheduledTimezone}
                disabled={disabled}
                width="shrink"
                onValueChange={(value) => onChange({ ...form, scheduledTimezone: value })}
              />
            }
            disabled={disabled}
            error={errors.scheduledTimezone}
            onChange={({
              cadence = form.scheduledCadence,
              dayOfWeek = form.scheduledDayOfWeek,
              hour = form.scheduledHourUtc,
            }) =>
              onChange({
                ...form,
                scheduledCadence: cadence,
                scheduledDayOfWeek: dayOfWeek,
                scheduledHourUtc: hour,
              })
            }
          />
        ),
      };
    case "github":
      return {
        fields: (
          <GithubTriggerFields
            branches={form.pushBranches}
            repositoryId={form.githubInstallationRepositoryId}
            repositories={repositories}
            disabled={disabled}
            errors={{
              branches: errors.pushBranches,
              repository: errors.githubRepository,
              events: errors.githubEvents,
            }}
            addBranch={(branches, pattern) => addBranchPattern(intl, branches, pattern)}
            onBranchesChange={(pushBranches) => onChange({ ...form, pushBranches })}
            onRepositoryChange={(repositoryId) =>
              onChange({
                ...form,
                repositoryTargetKind: "github",
                githubInstallationRepositoryId: repositoryId,
              })
            }
          />
        ),
      };
    case "contentful": {
      const contentTypes = resolveContentfulTriggerContentTypes({
        savedContentTypeIds: form.contentfulContentTypeIds,
        connectionId: form.contentfulConnectionId,
        connections: contentfulConnections,
      });
      return {
        fields: <ContentfulTriggerFields contentTypes={contentTypes} />,
        details: (
          <ContentfulTriggerDetails
            contentTypes={contentTypes}
            connected={contentfulConnected}
            connectionContentTypeIds={
              contentfulConnections.find((entry) => entry.id === form.contentfulConnectionId)
                ?.contentTypeIds ?? []
            }
            disabled={disabled}
            onContentTypesChange={(contentfulContentTypeIds) =>
              onChange({ ...form, contentfulContentTypeIds })
            }
          />
        ),
      };
    }
    case "google_drive":
      return {
        details: (
          <GoogleDriveTriggerDetails
            watchesFiles={
              form.googleDriveFolderIds.length > 0 || form.googleDriveFileIds.length > 0
            }
          />
        ),
      };
    case "web_chat":
      return {
        details: (
          <WebChatTriggerDetails
            chat={
              automationId
                ? {
                    urlField: (
                      <WebChatUrlCopyField
                        automationId={automationId}
                        organizationSlug={organizationSlug}
                      />
                    ),
                    link: (
                      // oxlint-disable-next-line hyperlocalise/own-pages-same-tab -- The chat is tried beside changes that are not saved yet.
                      <OrgNavLink
                        href={buildWorkspaceAutomationWebChatHref({
                          organizationSlug,
                          automationId,
                          locale: intl.locale,
                        })}
                        target="_blank"
                        rel="noreferrer"
                      />
                    ),
                  }
                : null
            }
          />
        ),
      };
    default:
      return {};
  }
}

/** Connects the package's `AutomationTrigger` to the automation form. */
export function TriggerSettings(props: TriggerSettingsProps) {
  const { contentfulConnected, disabled, errors, form, githubConnected, onChange, repositories } =
    props;
  const { fields, details } = useTriggerParts(props);
  const unavailable: AutomationTriggerId[] = [
    ...(githubConnected
      ? []
      : (["github_push", "github_pull_request", "github_push_or_pull_request"] as const)),
    ...(contentfulConnected ? [] : (["contentful"] as const)),
  ];

  return (
    <AutomationTrigger
      trigger={currentTrigger(form)}
      unavailable={unavailable}
      fields={fields}
      details={details}
      cost={
        props.automationId ? (
          <WorkspaceAutomationCost
            organizationSlug={props.organizationSlug}
            automationId={props.automationId}
            form={form}
          />
        ) : null
      }
      error={errors.trigger}
      disabled={disabled}
      unsaved={props.unsaved}
      onSelect={(trigger) => onChange(selectTrigger(form, trigger, repositories))}
    />
  );
}
