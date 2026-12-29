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
import { LoadingValue } from "@/components/ui/loading-shapes";
import { RelativeTime } from "@/components/ui/relative-time";
import { NoValue } from "@/components/ui/no-value";
import { DueDate } from "@/components/ui/due-date";
import { IntegrationsIcon, ProjectsIcon } from "@/components/ui/app-icons";
import {
  ArrowClockwiseIcon,
  CalendarBlankIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  FileIcon,
  GlobeIcon,
  HashIcon,
  TagIcon,
  TextTIcon,
  TranslateIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, type IntlShape, type MessageDescriptor } from "react-intl";

import { LanguageList } from "@/components/ui/language";
import { StatusBadge } from "@/components/ui/status-badge";
import { isAgentAssignedJob, readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";
import { nativeJobSourceFileDisplayLabel } from "@/lib/projects/jobs/native-job-source-file-display";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";
import { isClosedJobStatus, JOB_STATUS_KINDS } from "@/packages/jobs/tracking-jobs/job-status";

import { getJobDisplayStatusMessage } from "../../../../../jobs/_components/jobs-page-view.messages";
import {
  formatWordsToDo,
  getReadinessNumber,
  resolveProviderLocaleReadiness,
  resolveProviderTargetLocales,
  resolveProviderTaskLanguageLabel,
  resolveProviderTaskTypeLabel,
} from "../../../../../jobs/_components/provider-tms-job-display";

import { JobAssigneeOverflowLabel } from "@/packages/jobs/editing-jobs/job-assignee-overflow-label";
import { jobDetailLayoutHelpersMessages as messages } from "./job-detail-layout-helpers.messages";
import { isProviderBackedJob, type JobDetailRecord } from "./job-detail-types";
import type {
  JobDetailViewMetric,
  JobDetailViewProperty,
} from "@/packages/jobs/viewing-jobs/job-detail-view";
import { percentDone } from "@/lib/primitives/percent-done";

export type JobDetailTaskLayoutInput = {
  externalAssignedUsers: string[] | null;
  externalDueDate: string | null;
  externalJobId: string | null;
  externalProviderKind: string | null;
  externalProviderPayload: Record<string, unknown> | null;
  externalStatus: string | null;
  externalTargetLocales: string[] | null;
  externalTaskId: string | null;
  id: string;
  kind: string;
  nativeTargetLocales: string[];
  localeReadinessLoading?: boolean;
  localeReadinessOverride?: Record<string, unknown> | null;
  projectId: string | null;
  projectName: string | null;
  sourceFilesMetric?: string | null;
  status: JobDetailRecord["status"];
  title: string | null;
  updatedAt: string;
  /** With `kind`, tell a task for people from an AI job, for its status label. */
  assigneeType?: string | null;
  inputPayload?: unknown;
  ownerUserId?: string | null;
};

const JOB_KIND_LABELS: Record<string, MessageDescriptor> = {
  translation: messages.kindTranslation,
  research: messages.kindResearch,
  review: messages.kindReview,
  proofread: messages.kindProofread,
  sync: messages.kindSync,
  asset_management: messages.kindAssetManagement,
};

function formatJobKind(kind: string, intl: IntlShape) {
  const label = JOB_KIND_LABELS[kind];
  return label ? intl.formatMessage(label) : kind.replaceAll("_", " ");
}

const TITLE_TIMESTAMP_SUFFIX = / · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** A short label for breadcrumbs: the file name without its folder or creation timestamp. */
export function shortJobTitle(title: string) {
  const withoutTimestamp = title.replace(TITLE_TIMESTAMP_SUFFIX, "");
  return withoutTimestamp.split("/").at(-1) || withoutTimestamp;
}

function formatProviderKind(kind: string | null | undefined) {
  return getTmsProviderBranding(kind).name;
}

function resolveTaskLocaleReadiness(input: JobDetailTaskLayoutInput) {
  if (input.localeReadinessOverride) {
    return input.localeReadinessOverride;
  }

  return resolveProviderLocaleReadiness(input.externalProviderKind, input.externalProviderPayload);
}

function formatReadinessProgress(readiness: Record<string, unknown>, intl: IntlShape) {
  const translated = getReadinessNumber(readiness, "translationProgress");
  const approved = getReadinessNumber(readiness, "approvalProgress");
  if (approved === null) {
    return intl.formatMessage(messages.percentTranslated, {
      progress: percentDone(translated ?? 0),
    });
  }
  if (translated === null) {
    return intl.formatMessage(messages.percentApproved, { progress: percentDone(approved) });
  }
  return intl.formatMessage(messages.percentTranslatedAndApproved, {
    translated: percentDone(translated),
    approved: percentDone(approved),
  });
}

function getInputPayloadStringArray(job: JobDetailRecord, key: string) {
  if (
    typeof job.inputPayload !== "object" ||
    job.inputPayload === null ||
    Array.isArray(job.inputPayload)
  ) {
    return [];
  }
  const value = (job.inputPayload as Record<string, unknown>)[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
}

function getInputPayloadMetadataString(job: JobDetailRecord, key: string) {
  if (
    typeof job.inputPayload !== "object" ||
    !job.inputPayload ||
    !("metadata" in job.inputPayload)
  ) {
    return null;
  }

  const metadata = (job.inputPayload as { metadata?: unknown }).metadata;
  if (typeof metadata !== "object" || !metadata || !(key in metadata)) {
    return null;
  }

  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function getInputPayloadMetadataTitle(job: JobDetailRecord) {
  return getInputPayloadMetadataString(job, "title");
}

export function getInputPayloadMetadataDescription(job: JobDetailRecord) {
  return getInputPayloadMetadataString(job, "description") ?? "";
}

export function jobDetailTaskTitle(input: JobDetailTaskLayoutInput) {
  return input.title ?? input.id;
}

/**
 * Facts shown under the title that the Properties card does not already list:
 * the file or string count, and when the job last changed.
 */
export function jobDetailTaskMetrics(
  input: JobDetailTaskLayoutInput,
  intl: IntlShape,
): JobDetailViewMetric[] {
  const readiness = resolveTaskLocaleReadiness(input);
  const wordsToDo = formatWordsToDo(readiness);

  return [
    {
      id: "files",
      icon: FileIcon,
      label:
        (input.localeReadinessLoading ? (
          <LoadingValue label={intl.formatMessage(messages.loadingProgress)} />
        ) : (
          wordsToDo
        )) ??
        input.sourceFilesMetric ??
        intl.formatMessage(messages.sourceFilesLinked),
    },
    {
      id: "updated",
      icon: ClockIcon,
      label: (
        <FormattedMessage
          {...messages.updatedAt}
          values={{ date: <RelativeTime value={input.updatedAt} inSentence /> }}
        />
      ),
    },
  ];
}

export function jobDetailTaskProperties(
  input: JobDetailTaskLayoutInput,
  intl: IntlShape,
): {
  properties: JobDetailViewProperty[];
  secondaryProperties: JobDetailViewProperty[];
} {
  const payload = input.externalProviderPayload;
  const readiness = resolveTaskLocaleReadiness(input);
  const progressLabel = input.localeReadinessLoading ? (
    <LoadingValue label={intl.formatMessage(messages.loadingProgress)} />
  ) : readiness ? (
    formatReadinessProgress(readiness, intl)
  ) : null;
  const providerName = formatProviderKind(input.externalProviderKind);
  const targetLocales = resolveProviderTargetLocales(
    input.externalProviderKind,
    payload,
    input.externalTargetLocales?.length ? input.externalTargetLocales : input.nativeTargetLocales,
  );
  const kindLabel = formatJobKind(input.kind, intl);
  const taskType =
    resolveProviderTaskTypeLabel(input.externalProviderKind, payload, kindLabel) ?? kindLabel;
  const wordsToDo = formatWordsToDo(readiness);
  const emptyValue = <NoValue />;

  const properties: JobDetailViewProperty[] = [
    {
      id: "status",
      icon: CheckCircleIcon,
      label: intl.formatMessage(messages.labelStatus),
      value: (
        <StatusBadge status={JOB_STATUS_KINDS[input.status]}>
          {intl.formatMessage(getJobDisplayStatusMessage(input))}
        </StatusBadge>
      ),
    },
    // Without progress data or a provider status the row would only repeat Status.
    ...(progressLabel || input.externalStatus
      ? [
          {
            id: "progress",
            icon: ChartBarIcon,
            label: intl.formatMessage(messages.labelProgress),
            value:
              progressLabel ??
              intl.formatMessage(messages.providerStatus, { status: input.externalStatus }),
          },
        ]
      : []),
    {
      icon: IntegrationsIcon,
      label: intl.formatMessage(messages.labelProvider),
      value: providerName,
    },
    { icon: TagIcon, label: intl.formatMessage(messages.labelTaskType), value: taskType },
    {
      id: "target-locales",
      icon: TranslateIcon,
      label: intl.formatMessage(messages.labelTargetLocales),
      value: <LanguageList locales={targetLocales} show="full" empty={emptyValue} />,
    },
    {
      id: "assignees",
      icon: UserIcon,
      label: intl.formatMessage(messages.labelAssignees),
      value:
        input.externalAssignedUsers && input.externalAssignedUsers.length > 0 ? (
          <JobAssigneeOverflowLabel labels={input.externalAssignedUsers} emptyLabel={emptyValue} />
        ) : null,
    },
    {
      id: "due-date",
      icon: CalendarBlankIcon,
      label: intl.formatMessage(messages.labelDueDate),
      value: <DueDate value={input.externalDueDate} closed={isClosedJobStatus(input.status)} />,
    },
  ];

  if (wordsToDo) {
    properties.push({
      icon: TextTIcon,
      label: intl.formatMessage(messages.labelWordsToDo),
      value: wordsToDo,
    });
  }

  const secondaryProperties: JobDetailViewProperty[] = [
    {
      icon: ProjectsIcon,
      label: intl.formatMessage(messages.labelProject),
      value: input.projectName ?? input.projectId ?? emptyValue,
    },
    {
      icon: GlobeIcon,
      label: intl.formatMessage(messages.labelLanguage),
      value: resolveProviderTaskLanguageLabel(input.externalProviderKind, payload) ?? emptyValue,
    },
    {
      icon: HashIcon,
      label: intl.formatMessage(messages.labelExternalJobId),
      value: input.externalJobId,
    },
    {
      icon: HashIcon,
      label: intl.formatMessage(messages.labelExternalTaskId),
      value: input.externalTaskId,
    },
  ];

  return { properties, secondaryProperties };
}

/** What a job is called, for a path or another page that only names it. */
export function jobRecordName(job: JobDetailRecord) {
  return shortJobTitle(
    job.externalTitle ??
      getInputPayloadMetadataTitle(job) ??
      nativeJobSourceFileDisplayLabel({
        inputPayload: job.inputPayload,
        sourceFilename: job.sourceFilename,
        sourcePath: job.sourcePath,
      }) ??
      job.id,
  );
}

export function jobDetailTaskLayoutFromRecord(
  job: JobDetailRecord,
  intl: IntlShape,
): {
  input: JobDetailTaskLayoutInput;
  metrics: JobDetailViewMetric[];
  properties: JobDetailViewProperty[];
  secondaryProperties: JobDetailViewProperty[];
  title: string;
} {
  const sourcePath = nativeJobSourceFileDisplayLabel({
    inputPayload: job.inputPayload,
    sourceFilename: job.sourceFilename,
    sourcePath: job.sourcePath,
  });
  const metadataTitle = getInputPayloadMetadataTitle(job);
  const input: JobDetailTaskLayoutInput = {
    id: job.id,
    title: job.externalTitle ?? metadataTitle ?? sourcePath ?? job.id,
    status: job.status,
    updatedAt: job.updatedAt,
    externalProviderKind: job.externalProviderKind,
    externalStatus: job.externalStatus,
    externalDueDate: job.externalDueDate ?? job.dueAt ?? null,
    externalTargetLocales: job.externalTargetLocales,
    externalAssignedUsers: job.externalAssignedUsers,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
    externalProviderPayload: job.externalProviderPayload,
    projectId: job.projectId,
    projectName: job.projectName,
    kind: job.kind,
    assigneeType: job.assigneeType ?? null,
    inputPayload: job.inputPayload,
    ownerUserId: job.ownerUserId,
    nativeTargetLocales: getInputPayloadStringArray(job, "targetLocales"),
    sourceFilesMetric:
      job.type === "keys" && job.keyCount != null
        ? intl.formatMessage(messages.keyJobStrings, { count: job.keyCount })
        : (sourcePath ??
          (isProviderBackedJob(job) ? null : intl.formatMessage(messages.sourceFilesLinked))),
  };

  const { properties, secondaryProperties } = jobDetailTaskProperties(input, intl);
  // The failure notice explains the reason and unfinished locales; only the
  // retry job's id belongs with the other identifiers.
  if (isAgentAssignedJob(job)) {
    const failure = readJobFailureDetails(job);
    if (failure.followUpJobId) {
      secondaryProperties.push({
        id: "follow-up-job",
        icon: ArrowClockwiseIcon,
        label: intl.formatMessage(messages.labelFollowUpJob),
        value: failure.followUpJobId,
      });
    }
  }

  return {
    input,
    title: jobDetailTaskTitle(input),
    metrics: jobDetailTaskMetrics(input, intl),
    properties,
    secondaryProperties,
  };
}

export function jobDetailTaskLayoutFromLiveJob(
  job: TmsProviderLiveJobDetail,
  intl: IntlShape,
  options?: {
    localeReadinessLoading?: boolean;
    localeReadinessOverride?: Record<string, unknown> | null;
  },
): {
  input: JobDetailTaskLayoutInput;
  metrics: JobDetailViewMetric[];
  properties: JobDetailViewProperty[];
  secondaryProperties: JobDetailViewProperty[];
  title: string;
} {
  const input: JobDetailTaskLayoutInput = {
    id: job.id,
    title: job.externalTitle,
    status: job.status,
    updatedAt: job.updatedAt,
    externalProviderKind: job.externalProviderKind,
    externalStatus: job.externalStatus,
    externalDueDate: job.externalDueDate,
    externalTargetLocales: job.externalTargetLocales,
    externalAssignedUsers: job.externalAssignedUsers,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
    externalProviderPayload: job.externalProviderPayload,
    projectId: job.projectId,
    projectName: job.projectName,
    kind: job.kind,
    nativeTargetLocales: [],
    localeReadinessLoading: options?.localeReadinessLoading,
    localeReadinessOverride: options?.localeReadinessOverride,
  };

  const { properties, secondaryProperties } = jobDetailTaskProperties(input, intl);

  return {
    input,
    title: jobDetailTaskTitle(input),
    metrics: jobDetailTaskMetrics(input, intl),
    properties,
    secondaryProperties,
  };
}
