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
import { WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  HoverPreviewNote,
  HoverPreviewRow,
  HoverPreviewSection,
  HoverPreviewSkeleton,
} from "@/components/ui/hover-preview";
import { RelativeTime } from "@/components/ui/relative-time";
import { Text } from "@/components/ui/typography";
import type { WorkspaceQaReportRow } from "@/packages/qa/following-scans/qa-report";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { summarizeQaAttention } from "@/packages/qa/following-scans/qa-attention";

import { navigationPreviewsMessages as messages } from "./navigation-previews.messages";
import { PREVIEW_ROW_LIMIT } from "./preview-limits";

/** Errors and warnings from the latest scan that finished, counted as the rail's badge counts them. */
function latestCounts(row: WorkspaceQaReportRow) {
  const latest = row.report?.status === "succeeded" ? row.report : row.previousSuccessful;
  return {
    errors: summarizeQaAttention([row]).errors,
    warnings: latest?.warningCount ?? 0,
    scanFailed: row.report?.status === "failed",
  };
}

/** The projects with QA errors or a failed scan, most errors first. */
export function QaPreview({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const reportsQuery = useWorkspaceQaReports(organizationSlug);

  if (!reportsQuery.data) {
    return reportsQuery.isError ? (
      <HoverPreviewNote>
        <FormattedMessage {...messages.loadFailed} />
      </HoverPreviewNote>
    ) : (
      <HoverPreviewSkeleton label={intl.formatMessage(messages.loading)} />
    );
  }

  const { reports } = reportsQuery.data;
  const projects = reports
    .map((row) => ({ row, ...latestCounts(row) }))
    .filter(({ errors, scanFailed }) => errors > 0 || scanFailed)
    .toSorted((a, b) => b.errors - a.errors || a.row.projectName.localeCompare(b.row.projectName));

  if (projects.length === 0) {
    return (
      <HoverPreviewNote>
        <FormattedMessage
          {...(reports.some((row) => row.lastSuccessfulAt)
            ? messages.qaClear
            : messages.qaNotScanned)}
        />
      </HoverPreviewNote>
    );
  }

  return (
    <HoverPreviewSection
      label={<FormattedMessage {...messages.projectsToFix} />}
      count={intl.formatNumber(projects.length)}
    >
      {projects.slice(0, PREVIEW_ROW_LIMIT).map(({ row, errors, warnings, scanFailed }) => (
        <HoverPreviewRow
          key={row.projectId}
          render={<OrgNavLink href={buildProjectPath(organizationSlug, row.projectId, "qa")} />}
          icon={
            errors > 0 ? (
              <WarningCircleIcon weight="fill" className="size-4 text-destructive" aria-hidden />
            ) : (
              <WarningIcon weight="fill" className="size-4 text-warning" aria-hidden />
            )
          }
          title={row.projectName}
          detail={
            <>
              {intl.formatMessage(messages.qaWarnings, { count: warnings })}
              {" · "}
              {scanFailed ? (
                <FormattedMessage {...messages.qaScanFailed} />
              ) : (
                <FormattedMessage
                  {...messages.qaScanned}
                  values={{
                    time: (
                      <RelativeTime inSentence value={row.lastSuccessfulAt} showTooltip={false} />
                    ),
                  }}
                />
              )}
            </>
          }
          meta={
            errors > 0 ? (
              <Text tagName="span" size="inherit" weight="medium" tone="critical">
                {intl.formatMessage(messages.qaErrors, { count: errors })}
              </Text>
            ) : null
          }
        />
      ))}
    </HoverPreviewSection>
  );
}
