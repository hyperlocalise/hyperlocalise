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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Alert } from "@/components/ui/alert";
import { DownloadSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiResponseError } from "@/lib/api-error";
import type { GoSvcDownload } from "@/lib/go-svc/go-svc-client.types";

import { reportsPageMessages as messages } from "./reports-page.messages";
import { isRefusedRead } from "./reports-queries";

/** A panel of the Reports page: a title, an optional note, actions, and its content. */
export function ReportSection({
  title,
  description,
  actions,
  children,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Rows tagName="section" aria-label={title} spacing="2u" minWidth="0">
      {title || actions ? (
        <Row
          spacing="1.5u"
          alignX="spaceBetween"
          alignY="end"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {title ? (
            <Rows spacing="0.25u">
              <Title tagName="h2" typographyRole="row-title" tone="content">
                {title}
              </Title>
              {description ? (
                <Text size="small" tone="subtle">
                  {description}
                </Text>
              ) : null}
            </Rows>
          ) : null}
          {actions ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {actions}
            </Row>
          ) : null}
        </Row>
      ) : null}
      {children}
    </Rows>
  );
}

function failureMessage(error: unknown, kept: boolean) {
  if (kept) return messages.refreshFailed;
  const code = error instanceof ApiResponseError ? error.code : null;
  if (code === "reports_busy") return messages.reportsBusy;
  if (code === "report_timed_out") return messages.reportTooSlow;
  return messages.loadFailed;
}

/** A failed read, with a way to try again. `kept` says figures from earlier are on screen. */
export function ReportLoadFailed({
  error,
  kept = false,
  retry,
}: {
  error?: unknown;
  kept?: boolean;
  retry: () => unknown;
}) {
  return (
    <Alert announce="urgent" intent="destructive" size="compact">
      <WarningCircleIcon aria-hidden />
      <Row spacing="1u" alignY="start">
        <Text minWidth="0" flexSize="grow" tone="content" size="inherit">
          <FormattedMessage {...failureMessage(error, kept)} />
        </Text>
        <Button size="xs" variant="ghost" onClick={() => void retry()}>
          <FormattedMessage {...messages.retry} />
        </Button>
      </Row>
    </Alert>
  );
}

/**
 * A section's loading, failed and empty states, or its content once loaded. A reload that fails
 * keeps what was loaded under the failure, so a slow moment after a save takes nothing away,
 * unless go-svc refused it.
 */
export function ReportSectionState<T>({
  query,
  isEmpty,
  skeletonHeight = 40,
  showFailure = true,
  children,
}: {
  query: {
    data: T | undefined;
    isPending: boolean;
    isError: boolean;
    error?: unknown;
    refetch: () => unknown;
  };
  isEmpty?: (data: T) => boolean;
  /** A step on the spacing scale, like the `height` of `Skeleton`. */
  skeletonHeight?: number;
  /**
   * Whether this wrapper says the query failed. Several wrappers of one query leave it to the
   * first, so a failed reload does not stack the same warning.
   */
  showFailure?: boolean;
  children: (data: T) => React.ReactNode;
}) {
  if (query.isPending && query.data === undefined)
    return <Skeleton width="full" height={skeletonHeight} />;
  if (query.data === undefined || (query.isError && isRefusedRead(query.error)))
    return showFailure ? <ReportLoadFailed error={query.error} retry={query.refetch} /> : null;
  return (
    <>
      {showFailure && query.isError ? <ReportLoadFailed kept retry={query.refetch} /> : null}
      {isEmpty?.(query.data) ? <ReportEmpty /> : children(query.data)}
    </>
  );
}

export function ReportEmpty({ title, description }: { title?: string; description?: string }) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      alignY="center"
      spacing="0.25u"
      paddingX="3u"
      paddingY="4u"
      textAlign="center"
    >
      <Text size="small" weight="medium" tone="content">
        {title ?? <FormattedMessage {...messages.noDataTitle} />}
      </Text>
      <Text size="small" tone="subtle">
        {description ?? <FormattedMessage {...messages.noData} />}
      </Text>
    </Box>
  );
}

/** Previous and Next under a paged table. */
export function ReportPager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <Row
      spacing="1.5u"
      alignX="spaceBetween"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      textSize="small"
      textTone="subtle"
      width="auto"
    >
      <Text tagName="span" size="inherit">
        <FormattedMessage {...messages.showingRows} values={{ from: first, to: last, total }} />
      </Text>
      <Row spacing="1u" width="auto">
        <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <FormattedMessage {...messages.previousPage} />
        </Button>
        <Button variant="ghost" size="sm" disabled={last >= total} onClick={() => onPage(page + 1)}>
          <FormattedMessage {...messages.nextPage} />
        </Button>
      </Row>
    </Row>
  );
}

const DOWNLOAD_RELEASE_MS = 40_000;

/**
 * A button that downloads a table as CSV. The file is fetched with the viewer's sign-in and
 * then saved, so a report that go-svc refuses or cannot finish in time says so instead.
 */
export function DownloadCsvButton({ download }: { download: () => Promise<GoSvcDownload> }) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);
  const run = async () => {
    failure.clear();
    setPending(true);
    try {
      saveReportDownload(await download());
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), error);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <Button variant="ghost" size="sm" pending={pending} onClick={() => void run()}>
        <DownloadSimpleIcon
          data-icon="inline-start"
          aria-hidden
          className="size-3.5 text-muted-foreground"
        />
        <FormattedMessage {...messages.downloadCsv} />
      </Button>
      {/* As wide as the row of actions, so it goes on a line under them. */}
      {failure.notice ? <Box width="full">{failure.notice}</Box> : null}
    </>
  );
}

export function saveReportDownload(file: GoSvcDownload) {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.filename ?? "report.csv";
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Released well after the click: some browsers cancel a download whose file goes too soon.
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_RELEASE_MS);
}
