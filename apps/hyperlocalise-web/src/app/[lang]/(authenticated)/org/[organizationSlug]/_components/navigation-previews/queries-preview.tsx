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
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import {
  HoverPreviewNote,
  HoverPreviewRow,
  HoverPreviewSection,
  HoverPreviewSkeleton,
} from "@/components/ui/hover-preview";
import { RelativeTime } from "@/components/ui/relative-time";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { buildIssueDetailHref } from "../issue-detail/issue-detail-utils";
import { issueStatusLabel } from "@/packages/queries/tracking-queries/issue-labels";
import { navigationPreviewsMessages as messages } from "./navigation-previews.messages";
import { PREVIEW_ROW_LIMIT, PREVIEW_STALE_TIME_MS } from "./preview-limits";

/** Open and in progress queries assigned to the person, the latest change first. */
export function QueriesPreview({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const queriesQuery = useQuery({
    queryKey: ["assigned-queries-preview", organizationSlug],
    staleTime: PREVIEW_STALE_TIME_MS,
    queryFn: () =>
      goSvcClient.issueSheet.listOrg(organizationSlug, {
        view: "my_work",
        limit: PREVIEW_ROW_LIMIT,
      }),
  });

  if (!queriesQuery.data) {
    return queriesQuery.isError ? (
      <HoverPreviewNote>
        <FormattedMessage {...messages.loadFailed} />
      </HoverPreviewNote>
    ) : (
      <HoverPreviewSkeleton label={intl.formatMessage(messages.loading)} />
    );
  }

  const { issues, total } = queriesQuery.data;
  if (issues.length === 0) {
    return (
      <HoverPreviewNote>
        <FormattedMessage {...messages.queriesClear} />
      </HoverPreviewNote>
    );
  }

  return (
    <HoverPreviewSection
      label={<FormattedMessage {...messages.assignedToYou} />}
      count={intl.formatNumber(total)}
    >
      {issues.map((issue) => (
        <HoverPreviewRow
          key={issue.id}
          render={
            <OrgNavLink
              href={buildIssueDetailHref({
                organizationSlug,
                issueId: issue.identifier,
                scope: "organization",
              })}
            />
          }
          icon={
            <>
              <IssueStatusIcon status={issue.status} />
              <VisuallyHidden>{issueStatusLabel(intl, issue.status)}</VisuallyHidden>
            </>
          }
          title={issue.title}
          detail={[issue.identifier, issue.priority, issue.projectName, issue.targetLocale]
            .filter(Boolean)
            .join(" · ")}
          meta={<RelativeTime value={issue.updatedAt} format="compact" showTooltip={false} />}
        />
      ))}
    </HoverPreviewSection>
  );
}
