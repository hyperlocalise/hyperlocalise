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
  ArrowClockwiseIcon,
  CalendarBlankIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  FileIcon,
  FolderIcon,
  GlobeIcon,
  HashIcon,
  PuzzlePieceIcon,
  TagIcon,
  TextTIcon,
  TranslateIcon,
  UserIcon,
} from "@phosphor-icons/react";
import type { IntlShape, MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";
import { isAgentAssignedJob, readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";
import { nativeJobSourceFileDisplayLabel } from "@/lib/projects/jobs/native-job-source-file-display";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import type { TmsProviderLiveJobDetail } from "@/lib/providers/jobs/tms-provider-live";

import { getJobDisplayStatusMessage } from "../../../../../jobs/_components/jobs-page-view.messages";
import { toneClass } from "../../../../../_components/workspace-resource-shared";
import {
  formatLocaleList,
  formatReadinessProgress,
  formatWordsToDo,
  getReadinessNumber,
  resolveProviderLocaleReadiness,
  resolveProviderTargetLocales,
  resolveProviderTaskLanguageLabel,
  resolveProviderTaskTypeLabel,
} from "../../../../../jobs/_components/provider-tms-job-display";

import { JobAssigneeOverflowLabel } from "./job-assignee-overflow-label";
import { jobDetailLayoutHelpersMessages as messages } from "./job-detail-layout-helpers.messages";
import { formatJobDetailDate, isProviderBackedJob, type JobDetailRecord } from "./job-detail-types";
import type { JobDetailViewMetric, JobDetailViewProperty } from "./job-detail-view";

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

function statusTone(status: JobDetailRecord["status"]) {
  switch (status) {
    case "succeeded":
      return "safe";
    case "failed":
      return "risk";
    case "queued":
    case "waiting_for_review":
      return "watch";
    default:
      return "info";
  }
}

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

function getProgressValue(readiness: Record<string, unknown> | null) {
  const translationProgress = getReadinessNumber(readiness, "translationProgress");
  const approvalProgress = getReadinessNumber(readiness, "approvalProgress");
  return Math.max(0, Math.min(100, Math.round(translationProgress ?? approvalProgress ?? 0)));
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
      icon: FileIcon,
      label:
        (input.localeReadinessLoading ? intl.formatMessage(messages.loadingProgress) : wordsToDo) ??
        input.sourceFilesMetric ??
        intl.formatMessage(messages.sourceFilesLinked),
    },
    {
      icon: ClockIcon,
      label: intl.formatMessage(messages.updatedAt, {
        date: formatJobDetailDate(input.updatedAt, intl),
      }),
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
  const hasReadiness = readiness !== null;
  const progress = hasReadiness ? getProgressValue(readiness) : null;
  const progressLabel = input.localeReadinessLoading
    ? intl.formatMessage(messages.loadingProgress)
    : hasReadiness && progress !== null
      ? (formatReadinessProgress(readiness) ??
        intl.formatMessage(messages.percentTranslated, { progress }))
      : null;
  const providerName = formatProviderKind(input.externalProviderKind);
  const targetLocales = formatLocaleList(
    resolveProviderTargetLocales(
      input.externalProviderKind,
      payload,
      input.externalTargetLocales?.length ? input.externalTargetLocales : input.nativeTargetLocales,
    ),
  );
  const kindLabel = formatJobKind(input.kind, intl);
  const taskType =
    resolveProviderTaskTypeLabel(input.externalProviderKind, payload, kindLabel) ?? kindLabel;
  const wordsToDo = formatWordsToDo(readiness);
  const emptyValue = intl.formatMessage(messages.emptyValue);

  const properties: JobDetailViewProperty[] = [
    {
      id: "status",
      icon: CheckCircleIcon,
      label: intl.formatMessage(messages.labelStatus),
      value: (
        <Badge
          variant="outline"
          className={cn("rounded-full", toneClass(statusTone(input.status)))}
        >
          {intl.formatMessage(getJobDisplayStatusMessage(input))}
        </Badge>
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
      icon: PuzzlePieceIcon,
      label: intl.formatMessage(messages.labelProvider),
      value: providerName,
    },
    { icon: TagIcon, label: intl.formatMessage(messages.labelTaskType), value: taskType },
    {
      icon: TranslateIcon,
      label: intl.formatMessage(messages.labelTargetLocales),
      value: targetLocales,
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
      value: formatJobDetailDate(input.externalDueDate, intl),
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
      icon: FolderIcon,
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
