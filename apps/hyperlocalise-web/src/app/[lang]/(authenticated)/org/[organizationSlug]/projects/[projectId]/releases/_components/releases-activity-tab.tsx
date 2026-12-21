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
import { useState } from "react";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { TypographyP } from "@/components/ui/typography";

import { isReleasesAccessDenied, useOtaDistributionsQuery } from "./release-distributions-tab";
import { releasesOverviewMessages as messages } from "./releases-overview.messages";
import {
  buildReleaseActivity,
  paginate,
  type ReleaseActivityKind,
} from "./releases-overview-model";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesPagination,
} from "./releases-states";

const ACTIVITY_MESSAGES = {
  created: messages.activityCreated,
  released: messages.activityReleased,
  release_failed: messages.activityReleaseFailed,
  revoked: messages.activityRevoked,
} as const satisfies Record<ReleaseActivityKind, MessageDescriptor>;

export function ReleasesActivityTab({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const [page, setPage] = useState(1);
  const listQuery = useOtaDistributionsQuery(organizationSlug, projectId);

  if (listQuery.isPending) {
    return <ReleasesLoadingRows />;
  }
  if (listQuery.isError) {
    return isReleasesAccessDenied(listQuery.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void listQuery.refetch()} />
    );
  }

  const entries = buildReleaseActivity(listQuery.data.distributions);
  if (entries.length === 0) {
    return (
      <ReleasesEmpty
        icon={ClockCounterClockwiseIcon}
        title={<FormattedMessage {...messages.activityEmptyTitle} />}
        description={<FormattedMessage {...messages.activityEmptyDescription} />}
      />
    );
  }

  const current = paginate(entries, page);
  return (
    <div className="flex flex-col gap-3">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.activityLatestOnly} />
      </TypographyP>
      <ol className="divide-y divide-border rounded-xl ring-1 ring-border">
        {current.items.map((entry) => (
          <li
            key={entry.id}
            className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3"
          >
            <TypographyP size="small" className="min-w-0 break-words">
              <FormattedMessage
                {...ACTIVITY_MESSAGES[entry.kind]}
                values={{ name: <span className="font-medium">{entry.distributionName}</span> }}
              />
            </TypographyP>
            <time dateTime={entry.at} className="text-xs text-muted-foreground">
              {intl.formatDate(entry.at, { dateStyle: "medium", timeStyle: "short" })}
            </time>
          </li>
        ))}
      </ol>
      <ReleasesPagination page={current} onPageChange={setPage} />
    </div>
  );
}
