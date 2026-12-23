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

import Link from "next/link";
import { ChatCircleDotsIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Text } from "@/components/ui/typography";

import { jobOpenQueriesNoticeMessages as messages } from "./job-open-queries-notice.messages";

export function jobOpenQueriesQueryKey(
  organizationSlug: string,
  projectId: string,
  targetLocales: readonly string[],
) {
  return ["job-open-queries", organizationSlug, projectId, [...targetLocales].sort()] as const;
}

/**
 * Open queries on a task's languages, so the person finishing it sees them first. Hidden when
 * there are none, or when the person cannot read the project's queries.
 */
export function JobOpenQueriesNotice({
  organizationSlug,
  projectId,
  targetLocales,
}: {
  organizationSlug: string;
  projectId: string;
  targetLocales: readonly string[];
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const openQueries = useQuery({
    queryKey: jobOpenQueriesQueryKey(organizationSlug, projectId, targetLocales),
    enabled: targetLocales.length > 0,
    retry: false,
    queryFn: async () => {
      const totals = await Promise.all(
        targetLocales.map(async (locale) => {
          const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
            view: "all_open",
            locale,
            limit: 1,
          });
          return body.total;
        }),
      );
      return totals.reduce((sum, total) => sum + total, 0);
    },
  });

  const count = openQueries.data ?? 0;
  if (count === 0) {
    return null;
  }

  return (
    <Alert announce="static">
      <ChatCircleDotsIcon />
      <AlertTitle>
        <FormattedMessage {...messages.title} values={{ count }} />
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <Text size="inherit">
          <FormattedMessage
            {...messages.description}
            values={{ locales: intl.formatList([...targetLocales]) }}
          />
        </Text>
        <Link
          href={buildProjectPath(organizationSlug, projectId, "issue-sheet")}
          className="w-fit font-medium text-foreground underline underline-offset-4"
        >
          <FormattedMessage {...messages.viewQueries} />
        </Link>
      </AlertDescription>
    </Alert>
  );
}
