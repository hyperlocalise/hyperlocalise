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
import { ChatIcon } from "@/components/ui/app-icons";
import { Column } from "@/components/ui/layout/column";
import Link from "next/link";
import { isComposing } from "@ui-sdk/core";
import type React from "react";
import { useState, type ComponentType, type ReactNode } from "react";
import {
  CaretDownIcon,
  CheckIcon,
  ClockIcon,
  GitBranchIcon,
  GitCommitIcon,
  GithubLogoIcon,
  GitPullRequestIcon,
  GoogleDriveLogoIcon,
  HandTapIcon,
  UploadSimpleIcon,
  WebhooksLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { AutomationTimeZoneSelect } from "@/components/automation/automation-time-zone-select";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPanel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { FieldError } from "@/components/ui/field";
import {
  AUTOMATION_WEEKDAY_OPTIONS,
  addBranchPattern,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/github-repository-automation-view-model";
import { AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/github-repository-automation-view-model.messages";
import { workspaceAutomationFormMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { workspaceAutomationTriggerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-trigger-settings.messages";
import type { WorkspaceAutomationGithubTriggerEvent } from "@/lib/agents/workspace-automation-types";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { buildWorkspaceAutomationWebChatHref } from "@/lib/agents/workspace-automation-web-chat-url";
import { cn } from "@/lib/primitives/cn";

import { AUTOMATION_ICON_GLYPH_TONES, AutomationIconTile } from "./automation-icon-tile";
import { WebChatUrlCopyField } from "./web-chat-url-copy-field";
import {
  resolveContentfulTriggerContentTypes,
  type ContentfulConnectionOption,
} from "./workspace-automation-contentful-trigger";

export type GithubRepositoryOption = {
  id: string;
  fullName: string;
  enabled: boolean;
  archived: boolean;
  defaultBranch: string | null;
};

/** What a trigger needs from outside the form to offer itself and to fill in defaults. */
export type TriggerContext = {
  contentfulConnected: boolean;
  contentfulConnections: ContentfulConnectionOption[];
  githubConnected: boolean;
  repositories: GithubRepositoryOption[];
};

type TriggerFieldsProps = {
  automationId?: string;
  context: TriggerContext;
  disabled?: boolean;
  errors: Record<string, string | undefined>;
  form: WorkspaceAutomationFormState;
  onChange: (next: WorkspaceAutomationFormState) => void;
  organizationSlug: string;
};

/**
 * One choice in the trigger menu. Each option owns the form fields it reads and writes, so
 * adding a trigger with its own data shape means adding one entry here.
 */
type TriggerOption = {
  id: string;
  group?: "github";
  icon: Icon;
  label: MessageDescriptor;
  /** Whether the form currently describes this trigger. */
  matches: (form: WorkspaceAutomationFormState) => boolean;
  /** Only called when `matches` is false, so switching never resets the current trigger. */
  select: (
    form: WorkspaceAutomationFormState,
    context: TriggerContext,
  ) => WorkspaceAutomationFormState;
  /** An integration that must be connected before the option can be chosen. */
  isUnavailable?: (context: TriggerContext) => boolean;
  /** Controls that follow the trigger name on the same line, read as prose. */
  Fields?: ComponentType<TriggerFieldsProps>;
  /** Rows shown under the trigger line, connected to it. */
  Details?: ComponentType<TriggerFieldsProps>;
};

function Prose({ children }: { children: ReactNode }) {
  return (
    <Text tagName="span" size="small" tone="content">
      {children}
    </Text>
  );
}

const pillClassName = "h-8 max-w-xs rounded-lg";

/** A select styled like the other inline controls, caret included. */
function PillSelectTrigger({ children, ...props }: React.ComponentProps<typeof SelectTrigger>) {
  return (
    <SelectTrigger size="sm" showIcon={false} {...props}>
      {children}
      <CaretDownIcon className="size-3.5 shrink-0 opacity-60" />
    </SelectTrigger>
  );
}

export function formatRepositoryOptionLabel(intl: IntlShape, repository: GithubRepositoryOption) {
  if (repository.enabled) {
    return repository.fullName;
  }

  return intl.formatMessage(workspaceAutomationFormMessages.repositoryDisabledSuffix, {
    name: repository.fullName,
  });
}

export function selectedRepositoryLabel(
  intl: IntlShape,
  repositoryId: string,
  repositories: GithubRepositoryOption[],
  placeholder?: string,
) {
  if (!repositoryId) {
    return placeholder ?? intl.formatMessage(workspaceAutomationFormMessages.selectRepository);
  }

  return (
    repositories.find((repository) => repository.id === repositoryId)?.fullName ??
    intl.formatMessage(workspaceAutomationFormMessages.unknownRepository)
  );
}

function formatBranchPatternLabel(intl: IntlShape, branches: string[]) {
  if (branches.length === 0) {
    return intl.formatMessage(workspaceAutomationFormMessages.branchesPlaceholder);
  }

  if (branches.length === 1) {
    return branches[0]!;
  }

  if (branches.length === 2) {
    return branches.join(", ");
  }

  return `${branches[0]!} +${branches.length - 1}`;
}

function formatHour(hourUtc: number) {
  return `${String(hourUtc).padStart(2, "0")}:00`;
}

const CADENCE_MESSAGE_BY_VALUE: Record<
  WorkspaceAutomationFormState["scheduledCadence"],
  MessageDescriptor
> = {
  hourly: workspaceAutomationTriggerMessages.cadenceHour,
  daily: workspaceAutomationTriggerMessages.cadenceDay,
  weekly: workspaceAutomationTriggerMessages.cadenceWeek,
};

function weekdayMessage(dayOfWeek: number) {
  return (
    AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[
      dayOfWeek as keyof typeof AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE
    ] ?? AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[1]
  );
}

function BranchPatternSelector({
  branches,
  disabled,
  onChange,
}: {
  branches: string[];
  disabled?: boolean;
  onChange: (branches: string[]) => void;
}) {
  const intl = useIntl();
  const [branchInput, setBranchInput] = useState("");
  const [inputError, setInputError] = useState<string | undefined>();

  function handleAdd() {
    const result = addBranchPattern(intl, branches, branchInput);
    if (result.error) {
      setInputError(result.error);
      return;
    }

    onChange(result.branches);
    setBranchInput("");
    setInputError(undefined);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={`${intl.formatMessage(workspaceAutomationFormMessages.branchPatternsMenu)}: ${formatBranchPatternLabel(intl, branches)}`}
            className={cn(
              pillClassName,
              "justify-between gap-2 border-input bg-input/30 px-3 text-sm font-normal text-foreground hover:bg-input/50",
            )}
          />
        }
      >
        <Text tagName="span" lineClamp={1} size="inherit">
          {formatBranchPatternLabel(intl, branches)}
        </Text>
        <CaretDownIcon className="size-3.5 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent minWidth="xs" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...workspaceAutomationFormMessages.branchPatternsMenu} />
          </DropdownMenuLabel>
          {branches.length === 0 ? (
            <DropdownMenuItem disabled>
              <FormattedMessage {...workspaceAutomationFormMessages.noBranchesAdded} />
            </DropdownMenuItem>
          ) : (
            branches.map((branch) => (
              <DropdownMenuItem
                key={branch}
                onClick={() => onChange(branches.filter((value) => value !== branch))}
              >
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {branch}
                </Text>
                <DropdownMenuHint>
                  <FormattedMessage {...workspaceAutomationFormMessages.removeShortcut} />
                </DropdownMenuHint>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuPanel>
          <Row spacing="1u">
            <Input
              aria-label={intl.formatMessage(
                workspaceAutomationFormMessages.branchPatternAriaLabel,
              )}
              value={branchInput}
              disabled={disabled}
              placeholder="main"
              size="sm"
              onChange={(event) => {
                setBranchInput(event.target.value);
                setInputError(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !isComposing(event)) {
                  event.preventDefault();
                  handleAdd();
                }
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}

              onClick={handleAdd}
            >
              <FormattedMessage {...workspaceAutomationFormMessages.addBranch} />
            </Button>
          </Row>
        </DropdownMenuPanel>
        {inputError ? (
          <Box tagName="p" paddingX="1u" paddingBottom="1u" textSize="xsmall" textTone="critical">
            {inputError}
          </Box>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GithubTriggerFields({ context, disabled, errors, form, onChange }: TriggerFieldsProps) {
  const intl = useIntl();

  return (
    <>
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.toBranch} />
      </Prose>
      <BranchPatternSelector
        branches={form.pushBranches}
        disabled={disabled}
        onChange={(pushBranches) => onChange({ ...form, pushBranches })}
      />
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.ofRepository} />
      </Prose>
      <Select
        value={form.githubInstallationRepositoryId || null}
        onValueChange={(value) => {
          if (!value) {
            return;
          }
          onChange({
            ...form,
            repositoryTargetKind: "github",
            githubInstallationRepositoryId: value,
          });
        }}
        disabled={disabled}
      >
        <PillSelectTrigger
          aria-label={intl.formatMessage(workspaceAutomationFormMessages.repositoryLabel)}
        >
          <Text tagName="span" lineClamp={1} size="inherit">
            {selectedRepositoryLabel(
              intl,
              form.githubInstallationRepositoryId,
              context.repositories,
              intl.formatMessage(workspaceAutomationFormMessages.selectRepository),
            )}
          </Text>
        </PillSelectTrigger>
        <SelectContent>
          {context.repositories.map((repository) => (
            <SelectItem
              key={repository.id}
              value={repository.id}
              label={formatRepositoryOptionLabel(intl, repository)}
            >
              {formatRepositoryOptionLabel(intl, repository)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError size="xsmall">{errors.pushBranches}</FieldError>
      <FieldError size="xsmall">{errors.githubRepository}</FieldError>
      <FieldError size="xsmall">{errors.githubEvents}</FieldError>
    </>
  );
}

function ScheduledTriggerFields({ disabled, errors, form, onChange }: TriggerFieldsProps) {
  const intl = useIntl();

  return (
    <>
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.every} />
      </Prose>
      <Select
        value={form.scheduledCadence}
        onValueChange={(value) =>
          onChange({ ...form, scheduledCadence: value as typeof form.scheduledCadence })
        }
        disabled={disabled}
      >
        <PillSelectTrigger
          aria-label={intl.formatMessage(workspaceAutomationTriggerMessages.cadenceAriaLabel)}
        >
          <Text tagName="span" lineClamp={1} size="inherit">
            <FormattedMessage {...CADENCE_MESSAGE_BY_VALUE[form.scheduledCadence]} />
          </Text>
        </PillSelectTrigger>
        <SelectContent>
          <SelectItem value="hourly">
            <FormattedMessage {...workspaceAutomationTriggerMessages.cadenceHour} />
          </SelectItem>
          <SelectItem value="daily">
            <FormattedMessage {...workspaceAutomationTriggerMessages.cadenceDay} />
          </SelectItem>
          <SelectItem value="weekly">
            <FormattedMessage {...workspaceAutomationTriggerMessages.cadenceWeek} />
          </SelectItem>
        </SelectContent>
      </Select>
      {form.scheduledCadence === "weekly" ? (
        <>
          <Prose>
            <FormattedMessage {...workspaceAutomationTriggerMessages.onWeekday} />
          </Prose>
          <Select
            value={String(form.scheduledDayOfWeek)}
            onValueChange={(value) => onChange({ ...form, scheduledDayOfWeek: Number(value) })}
            disabled={disabled}
          >
            <PillSelectTrigger
              aria-label={intl.formatMessage(workspaceAutomationTriggerMessages.weekdayAriaLabel)}
            >
              <Text tagName="span" lineClamp={1} size="inherit">
                {intl.formatMessage(weekdayMessage(form.scheduledDayOfWeek))}
              </Text>
            </PillSelectTrigger>
            <SelectContent>
              {AUTOMATION_WEEKDAY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {intl.formatMessage(AUTOMATION_WEEKDAY_MESSAGE_BY_VALUE[option.value])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      ) : null}
      {form.scheduledCadence !== "hourly" ? (
        <>
          <Prose>
            <FormattedMessage {...workspaceAutomationTriggerMessages.at} />
          </Prose>
          <Select
            value={String(form.scheduledHourUtc)}
            onValueChange={(value) => onChange({ ...form, scheduledHourUtc: Number(value) })}
            disabled={disabled}
          >
            <PillSelectTrigger
              aria-label={intl.formatMessage(workspaceAutomationTriggerMessages.hourAriaLabel)}
            >
              <Text tagName="span" lineClamp={1} size="inherit">
                {formatHour(form.scheduledHourUtc)}
              </Text>
            </PillSelectTrigger>
            <SelectContent maxHeight="medium">
              {Array.from({ length: 24 }, (_, hour) => (
                <SelectItem key={hour} value={String(hour)}>
                  {formatHour(hour)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <AutomationTimeZoneSelect
            size="sm"
            aria-label={intl.formatMessage(
              workspaceAutomationFormMessages.scheduleTimezoneAriaLabel,
            )}
            value={form.scheduledTimezone}
            disabled={disabled}
            className={cn(pillClassName, "min-w-0")}
            onValueChange={(value) => onChange({ ...form, scheduledTimezone: value })}
          />
        </>
      ) : null}
      <FieldError size="xsmall">{errors.scheduledTimezone}</FieldError>
    </>
  );
}

function readContentfulTriggerContentTypes({ context, form }: TriggerFieldsProps) {
  return resolveContentfulTriggerContentTypes({
    savedContentTypeIds: form.contentfulContentTypeIds,
    connectionId: form.contentfulConnectionId,
    connections: context.contentfulConnections,
  });
}

/** Read-only: the content types whose publish reaches this automation. */
function ContentfulTriggerFields(props: TriggerFieldsProps) {
  const resolved = readContentfulTriggerContentTypes(props);

  if (resolved.state === "connection_unavailable") {
    return null;
  }

  if (resolved.any) {
    return (
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.contentfulAnyType} />
      </Prose>
    );
  }

  if (resolved.contentTypeIds.length === 0) {
    return null;
  }

  return (
    <>
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.contentfulOfType} />
      </Prose>
      {resolved.contentTypeIds.map((contentTypeId) => (
        <span
          key={contentTypeId}
          className="flex h-8 max-w-xs items-center truncate rounded-lg border border-border px-3 text-sm text-muted-foreground"
        >
          {contentTypeId}
        </span>
      ))}
    </>
  );
}

function ContentfulTriggerDetails(props: TriggerFieldsProps) {
  const { context, disabled, form, onChange } = props;
  const intl = useIntl();
  const resolved = readContentfulTriggerContentTypes(props);

  if (!context.contentfulConnected) {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage
            {...workspaceAutomationFormMessages.contentfulWebhookDisconnectedDescription}
          />
        </Text>
      </TriggerDetailRow>
    );
  }

  if (resolved.state === "connection_unavailable") {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="xsmall" tone="critical">
          <FormattedMessage
            {...workspaceAutomationTriggerMessages.contentfulConnectionUnavailable}
          />
        </Text>
      </TriggerDetailRow>
    );
  }

  if (resolved.staleContentTypeIds.length === 0) {
    return null;
  }

  // With no type left, nothing starts a run, so the only way forward is the connection's list.
  // Otherwise dropping the stale types changes nothing about which publishes start a run.
  const startsNothing = resolved.contentTypeIds.length === 0;
  const connectionContentTypeIds =
    context.contentfulConnections.find((entry) => entry.id === form.contentfulConnectionId)
      ?.contentTypeIds ?? [];

  return (
    <TriggerDetailRow>
      <Text tagName="span" size="xsmall" tone={startsNothing ? "critical" : "subtle"}>
        {startsNothing ? (
          <FormattedMessage {...workspaceAutomationTriggerMessages.contentfulNoStartingType} />
        ) : (
          <FormattedMessage
            {...workspaceAutomationTriggerMessages.contentfulStaleTypes}
            values={{
              types: intl.formatList(resolved.staleContentTypeIds, { type: "conjunction" }),
            }}
          />
        )}
      </Text>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        shape="pill"
        onClick={() =>
          onChange({
            ...form,
            contentfulContentTypeIds: startsNothing
              ? [...connectionContentTypeIds]
              : resolved.contentTypeIds,
          })
        }
      >
        <FormattedMessage
          {...(startsNothing
            ? workspaceAutomationTriggerMessages.contentfulUseConnectionTypes
            : workspaceAutomationTriggerMessages.contentfulRemoveStaleTypes)}
        />
      </Button>
    </TriggerDetailRow>
  );
}

function GoogleDriveTriggerDetails({ form }: TriggerFieldsProps) {
  const watchesFiles = form.googleDriveFolderIds.length > 0 || form.googleDriveFileIds.length > 0;
  return (
    <TriggerDetailRow>
      <Text tagName="span" size="small" wrapStyle="pretty" tone="subtle">
        <FormattedMessage
          {...(watchesFiles
            ? workspaceAutomationTriggerMessages.googleDriveWatching
            : workspaceAutomationTriggerMessages.googleDriveChooseFiles)}
        />
      </Text>
    </TriggerDetailRow>
  );
}

function WebChatTriggerDetails({ automationId, organizationSlug }: TriggerFieldsProps) {
  const intl = useIntl();

  if (!automationId) {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage {...workspaceAutomationFormMessages.webChatUrlPending} />
        </Text>
      </TriggerDetailRow>
    );
  }

  const chatHref = buildWorkspaceAutomationWebChatHref({
    organizationSlug,
    automationId,
    locale: intl.locale,
  });

  return (
    <TriggerDetailRow>
      <Prose>
        <FormattedMessage {...workspaceAutomationTriggerMessages.chatUrl} />
      </Prose>
      <Column minWidth="16rem">
        <WebChatUrlCopyField automationId={automationId} organizationSlug={organizationSlug} />
      </Column>
      <Button
        type="button"
        variant="outline"
        size="sm"
        shape="pill"
        render={<Link href={chatHref} target="_blank" rel="noreferrer" />}
      >
        <FormattedMessage {...workspaceAutomationFormMessages.openChat} />
      </Button>
    </TriggerDetailRow>
  );
}

function githubEventsMatch(
  form: WorkspaceAutomationFormState,
  events: WorkspaceAutomationGithubTriggerEvent[],
) {
  if (form.triggerMode !== "github") {
    return false;
  }

  const has = (event: WorkspaceAutomationGithubTriggerEvent) => form.githubEvents.includes(event);
  // A GitHub trigger with no events listens to pushes once saved.
  const listensToPush = has("push") || !has("pull_request");
  return (
    listensToPush === events.includes("push") &&
    has("pull_request") === events.includes("pull_request")
  );
}

function selectGithubTrigger(
  form: WorkspaceAutomationFormState,
  context: TriggerContext,
  events: WorkspaceAutomationGithubTriggerEvent[],
): WorkspaceAutomationFormState {
  if (form.triggerMode === "github") {
    return { ...form, githubEvents: events };
  }

  const defaultRepositoryId =
    form.githubInstallationRepositoryId ||
    context.repositories.find((repository) => repository.enabled)?.id ||
    context.repositories[0]?.id ||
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

const TRIGGER_OPTIONS: TriggerOption[] = [
  {
    id: "manual",
    icon: HandTapIcon,
    label: workspaceAutomationTriggerMessages.manual,
    matches: (form) => form.triggerMode === "manual",
    select: (form) => ({ ...form, triggerMode: "manual" }),
  },
  {
    id: "scheduled",
    icon: ClockIcon,
    label: workspaceAutomationTriggerMessages.scheduled,
    matches: (form) => form.triggerMode === "scheduled",
    select: (form) => ({ ...form, triggerMode: "scheduled" }),
    Fields: ScheduledTriggerFields,
  },
  {
    id: "github_push",
    group: "github",
    icon: GitCommitIcon,
    label: workspaceAutomationTriggerMessages.githubPush,
    matches: (form) => githubEventsMatch(form, ["push"]),
    select: (form, context) => selectGithubTrigger(form, context, ["push"]),
    isUnavailable: (context) => !context.githubConnected,
    Fields: GithubTriggerFields,
  },
  {
    id: "github_pull_request",
    group: "github",
    icon: GitPullRequestIcon,
    label: workspaceAutomationTriggerMessages.githubPullRequest,
    matches: (form) => githubEventsMatch(form, ["pull_request"]),
    select: (form, context) => selectGithubTrigger(form, context, ["pull_request"]),
    isUnavailable: (context) => !context.githubConnected,
    Fields: GithubTriggerFields,
  },
  {
    id: "github_push_or_pull_request",
    group: "github",
    icon: GitBranchIcon,
    label: workspaceAutomationTriggerMessages.githubPushOrPullRequest,
    matches: (form) => githubEventsMatch(form, ["push", "pull_request"]),
    select: (form, context) => selectGithubTrigger(form, context, ["push", "pull_request"]),
    isUnavailable: (context) => !context.githubConnected,
    Fields: GithubTriggerFields,
  },
  {
    id: "contentful",
    icon: WebhooksLogoIcon,
    label: workspaceAutomationTriggerMessages.contentful,
    matches: (form) => form.triggerMode === "contentful",
    select: (form) => ({ ...form, triggerMode: "contentful", contentfulEnabled: true }),
    isUnavailable: (context) => !context.contentfulConnected,
    Fields: ContentfulTriggerFields,
    Details: ContentfulTriggerDetails,
  },
  {
    id: "source_upload",
    icon: UploadSimpleIcon,
    label: workspaceAutomationTriggerMessages.sourceUpload,
    matches: (form) => form.triggerMode === "source_upload",
    select: (form) => ({
      ...form,
      triggerMode: "source_upload",
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    }),
  },
  {
    id: "google_drive",
    icon: GoogleDriveLogoIcon,
    label: workspaceAutomationTriggerMessages.googleDrive,
    matches: (form) => form.triggerMode === "google_drive",
    select: (form) => ({ ...form, triggerMode: "google_drive", googleDriveEnabled: true }),
    Details: GoogleDriveTriggerDetails,
  },
  {
    id: "web_chat",
    icon: ChatIcon,
    label: workspaceAutomationTriggerMessages.webChat,
    matches: (form) => form.triggerMode === "web_chat",
    select: (form) => ({ ...form, triggerMode: "web_chat" }),
    Details: WebChatTriggerDetails,
  },
];

function TriggerDetailRow({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" alignY="start" spacing="1u" paddingStart="1.5u">
      <span
        aria-hidden
        className="mt-0.5 h-4 w-3 shrink-0 rounded-es-md border-b border-s border-border"
      />
      <Box display="flex" minWidth="0" flexSize="grow" flexWrap="wrap" alignY="center" spacing="1u">
        {children}
      </Box>
    </Box>
  );
}

const TRIGGER_MENU_ICON_CLASS = cn("size-4", AUTOMATION_ICON_GLYPH_TONES.trigger);

function TriggerMenuItem({
  context,
  option,
  selected,
  onSelect,
}: {
  context: TriggerContext;
  option: TriggerOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const unavailable = option.isUnavailable?.(context) ?? false;

  return (
    <DropdownMenuItem disabled={unavailable && !selected} onClick={onSelect}>
      <option.icon className={TRIGGER_MENU_ICON_CLASS} />
      <FormattedMessage {...option.label} />
      {selected ? (
        <CheckIcon className="ms-auto size-4" />
      ) : unavailable ? (
        <DropdownMenuHint>
          <FormattedMessage {...workspaceAutomationFormMessages.connectFirstShortcut} />
        </DropdownMenuHint>
      ) : null}
    </DropdownMenuItem>
  );
}

/** Options that share a `group` sit together in one submenu. */
const TRIGGER_GROUPS: Record<
  NonNullable<TriggerOption["group"]>,
  { icon: Icon; label: MessageDescriptor }
> = {
  github: { icon: GithubLogoIcon, label: workspaceAutomationTriggerMessages.githubGroup },
};

function TriggerMenu({
  context,
  disabled,
  form,
  onChange,
  selected,
}: {
  context: TriggerContext;
  disabled?: boolean;
  form: WorkspaceAutomationFormState;
  onChange: (next: WorkspaceAutomationFormState) => void;
  selected: TriggerOption;
}) {
  function renderItem(option: TriggerOption) {
    return (
      <TriggerMenuItem
        key={option.id}
        context={context}
        option={option}
        selected={option === selected}
        onSelect={() => {
          // Choosing the current trigger again leaves its fields as they are.
          if (option === selected) {
            return;
          }
          onChange(option.select(form, context));
        }}
      />
    );
  }

  const entries: ReactNode[] = [];
  const renderedGroups = new Set<string>();
  for (const option of TRIGGER_OPTIONS) {
    if (option.group === undefined) {
      entries.push(renderItem(option));
      continue;
    }
    if (renderedGroups.has(option.group)) {
      continue;
    }
    renderedGroups.add(option.group);
    const group = TRIGGER_GROUPS[option.group];
    const options = TRIGGER_OPTIONS.filter((candidate) => candidate.group === option.group);
    entries.push(
      <DropdownMenuSub key={option.group}>
        <DropdownMenuSubTrigger>
          <group.icon className={TRIGGER_MENU_ICON_CLASS} />
          <Box tagName="span" flexSize="grow">
            <FormattedMessage {...group.label} />
          </Box>
          {options.includes(selected) ? <CheckIcon className="size-4" /> : null}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent width="lg">{options.map(renderItem)}</DropdownMenuSubContent>
      </DropdownMenuSub>,
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            align="between"
            size="sm"
            className="max-w-full gap-2 border-input bg-input/30 font-medium text-foreground hover:bg-input/50"
          />
        }
      >
        <Text tagName="span" lineClamp={1} size="inherit">
          <FormattedMessage {...selected.label} />
        </Text>
        <CaretDownIcon className="size-3.5 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent width="md" align="start" sideOffset={4}>
        {entries}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TriggerSettings({
  automationId,
  contentfulConnected,
  contentfulConnections = [],
  disabled,
  errors,
  form,
  githubConnected,
  onChange,
  organizationSlug,
  repositories,
}: {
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
}) {
  const context: TriggerContext = {
    contentfulConnected,
    contentfulConnections,
    githubConnected,
    repositories,
  };
  const selected = TRIGGER_OPTIONS.find((option) => option.matches(form)) ?? TRIGGER_OPTIONS[0]!;
  const fieldsProps: TriggerFieldsProps = {
    automationId,
    context,
    disabled,
    errors,
    form,
    onChange,
    organizationSlug,
  };

  return (
    <Rows tagName="section" spacing="1u">
      <Box paddingX="1u">
        <Title tagName="h2" typographyRole="label-title" tone="subtle">
          <FormattedMessage {...workspaceAutomationFormMessages.triggerSection} />
        </Title>
      </Box>
      <Box
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        borderRadius="panel"
        border="standard"
        background="muted"
        paddingX="1.5u"
        paddingY="1.5u"
      >
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <AutomationIconTile tone="trigger">
            <selected.icon className="size-4" />
          </AutomationIconTile>
          <TriggerMenu
            context={context}
            disabled={disabled}
            form={form}
            onChange={onChange}
            selected={selected}
          />
          {selected.Fields ? <selected.Fields {...fieldsProps} /> : null}
        </Row>
        {selected.Details ? <selected.Details {...fieldsProps} /> : null}
      </Box>
      <FieldError size="xsmall">{errors.trigger}</FieldError>
    </Rows>
  );
}
