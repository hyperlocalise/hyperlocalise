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
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import type { TmsProviderLiveJobComment } from "@/lib/providers/jobs/tms-provider-live";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";

import { formatJobDetailDate } from "../job-detail-types";
import { tmsLiveJobCommentsSectionMessages as messages } from "./tms-live-job-comments-section.messages";

function tmsLiveJobCommentsQueryKey(organizationSlug: string, encodedJobId: string) {
  return ["tms-provider-job-comments", organizationSlug, encodedJobId] as const;
}

function formatTimeSpent(seconds: number | null, intl: IntlShape) {
  if (!seconds || seconds <= 0) {
    return null;
  }

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return intl.formatMessage(messages.timeSpentMinutes, { minutes });
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0
    ? intl.formatMessage(messages.timeSpentHoursMinutes, {
        hours,
        minutes: remainingMinutes,
      })
    : intl.formatMessage(messages.timeSpentHours, { hours });
}

export function TmsLiveJobCommentsSection({
  organizationSlug,
  encodedJobId,
}: {
  organizationSlug: string;
  encodedJobId: string;
}) {
  const intl = useIntl();
  const commentsQuery = useQuery({
    queryKey: tmsLiveJobCommentsQueryKey(organizationSlug, encodedJobId),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs[
        ":encodedJobId"
      ].comments.$get({
        param: { organizationSlug, encodedJobId },
      });

      if (!response.ok) {
        throw new Error(
          intl.formatMessage(messages.failedToLoadComments, { status: response.status }),
        );
      }

      const body = (await response.json()) as { comments: TmsProviderLiveJobComment[] };
      return body.comments;
    },
  });

  if (commentsQuery.isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.loadingComments} />
      </Text>
    );
  }

  if (commentsQuery.isError) {
    return (
      <Text size="small" tone="critical">
        <FormattedMessage {...messages.unableToLoadComments} />
      </Text>
    );
  }

  const comments = commentsQuery.data ?? [];

  if (comments.length === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noCommentsYet} />
      </Text>
    );
  }

  return (
    <List variant="divided" frame="card">
      {comments.map((comment) => {
        const timeSpent = formatTimeSpent(comment.timeSpentSeconds, intl);

        return (
          <ListItem key={comment.id}>
            <Row
              spacing="1u"
              alignX="spaceBetween"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
            >
              <Text tagName="span" size="small" weight="medium" tone="content">
                <FormattedMessage {...messages.userLabel} values={{ userId: comment.userId }} />
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                {formatJobDetailDate(comment.createdAt, intl)}
              </Text>
            </Row>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
              {comment.text}
            </p>
            {timeSpent ? (
              <p className="mt-2 text-xs text-muted-foreground">
                <FormattedMessage {...messages.timeSpentLabel} values={{ duration: timeSpent }} />
              </p>
            ) : null}
          </ListItem>
        );
      })}
    </List>
  );
}
