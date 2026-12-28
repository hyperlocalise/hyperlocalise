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
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Comment, CommentList, CommentThread } from "@/components/ui/comment";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";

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
      <LoadingRows
        label={<FormattedMessage {...messages.loadingComments} />}
        rows={2}
        density="two-lines"
        icon
        flush
      />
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
    <CommentList separator="space">
      {comments.map((comment) => {
        const timeSpent = formatTimeSpent(comment.timeSpentSeconds, intl);

        return (
          <CommentThread key={comment.id}>
            <Comment
              author={{
                kind: "person",
                userId: comment.userId,
                name: intl.formatMessage(messages.userLabel, { userId: comment.userId }),
              }}
              at={comment.createdAt}
            >
              <Text
                tagName="p"
                size="small"
                lineHeight="loose"
                tone="content"
                breakBehavior="anywhere"
                preserveWhitespace
              >
                {comment.text}
              </Text>
              {timeSpent ? (
                <Text tagName="p" size="xsmall" tone="subtle">
                  <FormattedMessage {...messages.timeSpentLabel} values={{ duration: timeSpent }} />
                </Text>
              ) : null}
            </Comment>
          </CommentThread>
        );
      })}
    </CommentList>
  );
}
