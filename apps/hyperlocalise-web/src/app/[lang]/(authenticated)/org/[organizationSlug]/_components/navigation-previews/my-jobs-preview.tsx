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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { createElement, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  HoverPreviewNote,
  HoverPreviewRow,
  HoverPreviewSection,
  HoverPreviewSkeleton,
} from "@/components/ui/hover-preview";
import { DueDate } from "@/components/ui/due-date";
import { RelativeTime } from "@/components/ui/relative-time";
import { LanguageList } from "@/components/ui/language";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { isOverviewJobKind } from "@/packages/workspace/viewing-overview/overview";
import { JOB_STATUS_STYLES, isJobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import {
  buildMyJobsSections,
  type MyJobsItem,
  type SortableJob,
} from "@/packages/jobs/tracking-jobs/my-jobs-sections";

import { formatOverviewJobKind } from "../../dashboard/_components/overview-titles";
import { getJobName, type JobRow } from "../../jobs/_components/job-row";
import { jobsPageContentMessages } from "../../jobs/_components/jobs-page-content.messages";
import { getJobDisplayStatusMessage } from "../../jobs/_components/jobs-page-view.messages";
import { buildJobDetailHref } from "../../jobs/_components/jobs-view-helpers";
import { myJobFacts, stripDefaultTitleTimestamp } from "../../jobs/_components/my-job-facts";
import {
  fetchTmsWorkspaceJobs,
  fetchUnfinishedJobs,
  nativeJobsQueryKey,
  tmsJobsQueryKey,
  toJobRows,
  toNativeJobRows,
} from "../../jobs/_components/workspace-jobs-query";
import { navigationPreviewsMessages as messages } from "./navigation-previews.messages";
import { PREVIEW_ROW_LIMIT, PREVIEW_STALE_TIME_MS } from "./preview-limits";

/** Read live from the connected TMS, which limits how often it may be asked. */
const PROVIDER_STALE_TIME_MS = 5 * 60_000;

const VISIBLE_LOCALES = 3;

function JobStatusIcon({ job, intl }: { job: JobRow; intl: IntlShape }) {
  const style = JOB_STATUS_STYLES[isJobStatus(job.status) ? job.status : "other"];
  return createElement(style.icon, {
    "aria-label": isJobStatus(job.status)
      ? intl.formatMessage(getJobDisplayStatusMessage(job))
      : job.status,
    role: "img",
    className: cn("size-4", style.iconClassName),
  });
}

function JobPreviewRow({
  item,
  now,
  organizationSlug,
}: {
  item: MyJobsItem<JobRow & SortableJob>;
  now: number;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const job = item.jobs[0]!;
  const href = buildJobDetailHref(organizationSlug, job.projectId, job.id);
  const due = job.dueDate;
  const locales = [...new Set(item.jobs.flatMap((related) => related.locales))];

  return (
    <HoverPreviewRow
      render={href ? <OrgNavLink href={href} /> : undefined}
      icon={<JobStatusIcon job={job} intl={intl} />}
      title={stripDefaultTitleTimestamp(getJobName(job, intl))}
      detail={
        <>
          {[
            job.projectName,
            formatOverviewJobKind(isOverviewJobKind(job.kind) ? job.kind : null, null, intl),
          ]
            .filter(Boolean)
            .join(" · ")}
          {locales.length > 0 ? (
            <>
              {" "}
              · <LanguageList locales={locales} show="code" limit={VISIBLE_LOCALES} />
            </>
          ) : null}
        </>
      }
      meta={
        due ? (
          <DueDate value={due} now={now} showTooltip={false} />
        ) : (
          <RelativeTime value={job.updatedAt} format="compact" showTooltip={false} />
        )
      }
    />
  );
}

/** The person's open jobs, in the sections and order of My Jobs. */
export function MyJobsPreview({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [now] = useState(() => Date.now());
  const externalTmsEnabled = useExternalTmsEnabled();
  const loadTmsJobsFailedMessage = intl.formatMessage(jobsPageContentMessages.loadTmsJobsFailed);

  // The same keys as the workspace overview, so both read one cached list.
  const nativeQuery = useQuery({
    queryKey: [
      ...nativeJobsQueryKey(organizationSlug, { scope: "personal", statusFilter: "all" }),
      "assigned",
      "unfinished",
    ],
    staleTime: PREVIEW_STALE_TIME_MS,
    queryFn: () => fetchUnfinishedJobs(goSvcClient.job, organizationSlug, "assigned"),
  });
  const connectedQuery = useQuery({
    queryKey: tmsJobsQueryKey(organizationSlug, { scope: "personal" }),
    staleTime: PROVIDER_STALE_TIME_MS,
    enabled: externalTmsEnabled,
    // Without external TMS access there are none, and nothing is left to load.
    placeholderData: externalTmsEnabled ? undefined : [],
    queryFn: () =>
      fetchTmsWorkspaceJobs(goSvcClient.tms, organizationSlug, loadTmsJobsFailedMessage, true),
  });

  if (nativeQuery.isLoading || connectedQuery.isLoading) {
    return <HoverPreviewSkeleton label={intl.formatMessage(messages.loading)} />;
  }
  if (!nativeQuery.data && !connectedQuery.data) {
    return (
      <HoverPreviewNote>
        <FormattedMessage {...messages.loadFailed} />
      </HoverPreviewNote>
    );
  }

  const jobs = [
    ...toNativeJobRows(toJobRows(nativeQuery.data?.jobs ?? [])),
    ...toJobRows(connectedQuery.data ?? []),
  ].map((job) => ({ ...job, ...myJobFacts(job) }));
  const isIncomplete = !nativeQuery.data || !connectedQuery.data;
  const isCapped = nativeQuery.data?.isCapped ?? false;
  let rowsLeft = PREVIEW_ROW_LIMIT;
  const sections = buildMyJobsSections(jobs, "assigned", now)
    .filter(({ intent }) => intent === "attention" || intent === "in_progress")
    .map((section) => {
      const items = section.items.slice(0, rowsLeft);
      rowsLeft -= items.length;
      return { ...section, items };
    })
    .filter((section) => section.items.length > 0);

  return (
    <>
      {sections.map((section) => (
        <HoverPreviewSection
          key={section.intent}
          label={
            <FormattedMessage
              {...(section.intent === "attention" ? messages.needsAttention : messages.inProgress)}
            />
          }
          count={
            isCapped
              ? intl.formatMessage(messages.cappedCount, { count: section.jobCount })
              : intl.formatNumber(section.jobCount)
          }
        >
          {section.items.map((item) => (
            <JobPreviewRow
              key={item.key}
              item={item}
              now={now}
              organizationSlug={organizationSlug}
            />
          ))}
        </HoverPreviewSection>
      ))}
      {isIncomplete ? (
        <HoverPreviewNote>
          <FormattedMessage {...messages.someJobsFailed} />
        </HoverPreviewNote>
      ) : sections.length === 0 ? (
        <HoverPreviewNote>
          <FormattedMessage {...messages.jobsClear} />
        </HoverPreviewNote>
      ) : null}
    </>
  );
}
