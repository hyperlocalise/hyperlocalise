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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { TmsProviderLiveJobComment } from "@/lib/providers/jobs/tms-provider-live";
import { Box } from "@/components/ui/layout/box";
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
  const { client: goSvcClient } = useGoSvcClient();
  const commentsQuery = useQuery({
    queryKey: tmsLiveJobCommentsQueryKey(organizationSlug, encodedJobId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listJobComments<TmsProviderLiveJobComment>(
          organizationSlug,
          encodedJobId,
        );
        return body.comments;
      } catch (error) {
        const status = error instanceof GoSvcClientError ? (error.status ?? 0) : 0;
        throw new Error(intl.formatMessage(messages.failedToLoadComments, { status }), {
          cause: error,
        });
      }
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
            <Box paddingTop="1u">
              <Text tagName="p" size="small" lineHeight="loose" tone="content" preserveWhitespace>
                {comment.text}
              </Text>
            </Box>
            {timeSpent ? (
              <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="1u">
                <FormattedMessage {...messages.timeSpentLabel} values={{ duration: timeSpent }} />
              </Box>
            ) : null}
          </ListItem>
        );
      })}
    </List>
  );
}
