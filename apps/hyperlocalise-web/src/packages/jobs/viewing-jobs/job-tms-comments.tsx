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
import { NoValue } from "@/components/ui/no-value";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { jobTmsCommentsMessages as messages } from "./job-tms-comments.messages";

export type JobTmsComment = {
  id: string;
  userId: string;
  text: string;
  createdAt: string | null;
  timeSpentSeconds: number | null;
};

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

/** The comments that people wrote on a job in the connected TMS. */
export function JobTmsComments({
  comments,
  isLoading = false,
  loadFailed = false,
}: {
  comments: readonly JobTmsComment[];
  isLoading?: boolean;
  loadFailed?: boolean;
}) {
  const intl = useIntl();

  if (isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.loadingComments} />
      </Text>
    );
  }

  if (loadFailed) {
    return (
      <Text size="small" tone="critical">
        <FormattedMessage {...messages.unableToLoadComments} />
      </Text>
    );
  }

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
                {comment.createdAt ? formatTimestamp(comment.createdAt, intl) : <NoValue />}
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
