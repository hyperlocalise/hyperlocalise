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
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import type { ReactNode } from "react";
import type { IntlShape } from "react-intl";

import {
  formatJobFailureReason,
  readJobFailureDetails,
  shouldShowJobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import { nativeJobSourceFileDisplayLabel } from "@/lib/projects/jobs/native-job-source-file-display";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";
import { formatRelativeTimestamp, type TimestampIntl } from "@/lib/time-zone/format-timestamp";

import { jobsPageViewMessages } from "./jobs-page-view.messages";
import { formatLocaleList, getCrowdinTargetLocales } from "./provider-crowdin-job-display";

export type JobsScope = "all" | "personal";

export type ApiJob = {
  id: string;
  projectId: string | null;
  createdByUserId: string | null;
  ownerUserId?: string | null;
  assigneeType?: "user" | "agent" | null;
  /** When the owner accepted the task; null while they have not answered. */
  ownerAcceptedAt?: string | null;
  kind: "translation" | "research" | "review" | "proofread" | "sync" | "asset_management";
  type: "string" | "file" | "keys" | null;
  status: "queued" | "running" | "succeeded" | "failed" | "waiting_for_review" | "cancelled";
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  workflowRunId: string | null;
  lastError: string | null;
  inputPayload: unknown;
  outcomeKind: string | null;
  outcomePayload: unknown;
  reviewCriteria: string | null;
  reviewTargetLocale: string | null;
  syncConnectorKind: string | null;
  syncDirection: string | null;
  assetType: string | null;
  assetOperation: string | null;
  externalProviderKind: string | null;
  externalJobId?: string | null;
  externalTaskId: string | null;
  externalStatus: string | null;
  externalTitle: string | null;
  externalDueDate: string | null;
  dueAt?: string | null;
  /** A manager marked the whole job, or this many of its files, as urgent. */
  urgent?: boolean;
  urgentFileCount?: number;
  externalTargetLocales: string[] | null;
  externalAssignedUsers: string[] | null;
  externalSyncState: string | null;
  sourceFilename?: string | null;
  sourcePath?: string | null;
};

export type JobRow = ApiJob & {
  projectName: string | null;
};

export const jobsStatusOptions = [
  "all",
  "queued",
  "running",
  "succeeded",
  "failed",
  "waiting_for_review",
  "cancelled",
] as const;

export type JobsStatusFilter = (typeof jobsStatusOptions)[number];

/**
 * `quiet` is a low-emphasis editor link for finished or background work, so the rows that need
 * someone keep the only primary buttons.
 */
type JobLinkKind =
  | "title"
  | "card"
  | "details"
  | "content-editor"
  | "card-content-editor"
  | "quiet";

export type JobsLinkRenderer = (props: {
  href: string;
  kind: JobLinkKind;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) => ReactNode;

export type JobsErrorRenderer = (props: { error: unknown; organizationSlug: string }) => ReactNode;

const jobStatusLabels = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  waiting_for_review: "Waiting for review",
  cancelled: "Cancelled",
} as const satisfies Record<ApiJob["status"], string>;

export function formatJobStatusLabel(status: ApiJob["status"]) {
  return jobStatusLabels[status];
}

/** Far due dates read better as "in 2 months" than as a date. */
export function formatJobTime(value: string, intl: TimestampIntl, now = Date.now()) {
  return formatRelativeTimestamp(value, intl, now, { distant: "relative" });
}

export function sourceLabel(job: ApiJob) {
  return getTmsProviderBranding(job.externalProviderKind).name;
}

export function JobSourceLabel({ job, compact = false }: { job: ApiJob; compact?: boolean }) {
  const { name } = getTmsProviderBranding(job.externalProviderKind);

  return (
    <Row tagName="span" spacing="1u" alignY="center" width="content">
      <TmsProviderBrandMark providerKind={job.externalProviderKind} compact={compact} />
      <Text
        tagName="span"
        lineClamp={1}
        weight="medium"
        tone="content"
        size={compact ? "xsmall" : "small"}
      >
        {name}
      </Text>
    </Row>
  );
}

function targetLocales(job: ApiJob) {
  if (job.externalTargetLocales?.length) return job.externalTargetLocales.join(", ");
  if (job.reviewTargetLocale) return job.reviewTargetLocale;
  const nativeTargetLocales = getInputPayloadStringArray(job, "targetLocales");
  if (nativeTargetLocales.length > 0) return nativeTargetLocales.join(", ");
  return "—";
}

function assignees(job: ApiJob, intl?: IntlShape) {
  if (job.externalAssignedUsers?.length) return job.externalAssignedUsers.join(", ");
  if (job.assigneeType === "agent") {
    return intl ? intl.formatMessage(jobsPageViewMessages.assigneeAgent) : "Agent";
  }
  return "—";
}

function formatJobName(value: string) {
  return value.slice(0, 72);
}

function getInputPayloadString(job: ApiJob, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return null;
  }
  const value = (job.inputPayload as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function getInputPayloadStringArray(job: ApiJob, key: string) {
  if (typeof job.inputPayload !== "object" || !job.inputPayload || !(key in job.inputPayload)) {
    return [];
  }
  const value = (job.inputPayload as Record<string, unknown>)[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
}

export function getJobName(job: ApiJob, intl?: IntlShape) {
  if (job.externalTitle) return formatJobName(job.externalTitle);
  const metadataTitle =
    typeof job.inputPayload === "object" &&
    job.inputPayload &&
    "metadata" in job.inputPayload &&
    typeof (job.inputPayload as { metadata?: unknown }).metadata === "object" &&
    (job.inputPayload as { metadata?: { title?: unknown } }).metadata &&
    typeof (job.inputPayload as { metadata: { title?: unknown } }).metadata.title === "string"
      ? (job.inputPayload as { metadata: { title: string } }).metadata.title
      : null;
  if (metadataTitle) return formatJobName(metadataTitle);
  if (job.kind === "review" && job.reviewCriteria) {
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.reviewJobName, { criteria: job.reviewCriteria })
        : `Review: ${job.reviewCriteria}`,
    );
  }
  if (job.kind === "sync" && job.syncConnectorKind) {
    const direction =
      job.syncDirection ??
      (intl ? intl.formatMessage(jobsPageViewMessages.syncDirectionFallback) : "sync");
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.syncJobName, {
            direction,
            connector: job.syncConnectorKind,
          })
        : `${direction} ${job.syncConnectorKind}`,
    );
  }
  if (job.kind === "asset_management" && job.assetType) {
    const operation =
      job.assetOperation ??
      (intl ? intl.formatMessage(jobsPageViewMessages.assetOperationFallback) : "manage");
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.assetJobName, {
            operation,
            assetType: job.assetType,
          })
        : `${operation} ${job.assetType}`,
    );
  }
  const researchScope = getInputPayloadString(job, "scope");
  if (job.kind === "research" && researchScope) {
    return formatJobName(
      intl
        ? intl.formatMessage(jobsPageViewMessages.researchJobName, { scope: researchScope })
        : `Research: ${researchScope}`,
    );
  }
  const sourceText = getInputPayloadString(job, "sourceText");
  if (sourceText) return formatJobName(sourceText);
  const sourceFileLabel = nativeJobSourceFileDisplayLabel({
    inputPayload: job.inputPayload,
    sourceFilename: job.sourceFilename,
    sourcePath: job.sourcePath,
  });
  if (sourceFileLabel) return formatJobName(sourceFileLabel);
  return job.id;
}

const jobKindMessages = {
  translation: jobsPageViewMessages.kindTranslation,
  research: jobsPageViewMessages.kindResearch,
  review: jobsPageViewMessages.kindReview,
  proofread: jobsPageViewMessages.kindProofread,
  sync: jobsPageViewMessages.kindSync,
  asset_management: jobsPageViewMessages.kindAssetManagement,
} as const;

export function formatJobKind(job: ApiJob, intl?: IntlShape) {
  if (intl) {
    if (job.kind === "translation" && job.type) {
      return intl.formatMessage(jobsPageViewMessages.kindTranslationWithType, { type: job.type });
    }
    return intl.formatMessage(jobKindMessages[job.kind]);
  }
  if (job.kind === "translation" && job.type) return `${job.kind.replace("_", " ")} · ${job.type}`;
  return job.kind.replace("_", " ");
}

export function jobMatchesFilters(
  job: JobRow,
  input: { search: string; statusFilter: JobsStatusFilter },
) {
  const matchesStatus = input.statusFilter === "all" || job.status === input.statusFilter;
  const matchesSearch =
    !input.search ||
    [
      getJobName(job),
      job.projectName,
      job.id,
      job.kind,
      job.externalProviderKind,
      job.externalStatus,
      job.lastError,
      targetLocales(job),
      assignees(job),
      // The name may come from a title, so the file name is searched on its own too.
      nativeJobSourceFileDisplayLabel({
        inputPayload: job.inputPayload,
        sourceFilename: job.sourceFilename,
        sourcePath: job.sourcePath,
      }),
    ]
      .join(" ")
      .toLowerCase()
      .includes(input.search);
  return matchesStatus && matchesSearch;
}

export function getJobTargetLocaleIds(job: ApiJob) {
  const fallbackTargetLocales = job.externalTargetLocales?.length
    ? job.externalTargetLocales
    : job.reviewTargetLocale
      ? [job.reviewTargetLocale]
      : getInputPayloadStringArray(job, "targetLocales");
  return getCrowdinTargetLocales(null, fallbackTargetLocales);
}

export function taskDetailSummary(job: ApiJob, intl?: IntlShape) {
  const locales = formatLocaleList(getJobTargetLocaleIds(job));
  const people = assignees(job, intl);
  const assignmentSummary =
    locales === "—" && people === "—"
      ? intl
        ? intl.formatMessage(jobsPageViewMessages.noLocalesOrAssignees)
        : "No locales or assignees"
      : locales === "—"
        ? people
        : people === "—"
          ? locales
          : `${locales} · ${people}`;
  const failure = readJobFailureDetails(job);
  const failureParts = shouldShowJobFailureDetails(job, failure)
    ? [
        failure.reason ? formatJobFailureReason(failure.reason) : null,
        failure.failedLocales.length > 0
          ? intl
            ? intl.formatMessage(jobsPageViewMessages.unfinishedLocales, {
                locales: failure.failedLocales.join(", "),
              })
            : `Unfinished: ${failure.failedLocales.join(", ")}`
          : null,
      ].filter((part): part is string => Boolean(part))
    : [];
  if (failureParts.length === 0) {
    return assignmentSummary;
  }
  if (locales === "—" && people === "—") {
    return failureParts.join(" · ");
  }
  return `${assignmentSummary} · ${failureParts.join(" · ")}`;
}
