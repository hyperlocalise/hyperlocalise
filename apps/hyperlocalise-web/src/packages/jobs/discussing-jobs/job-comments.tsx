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
import { useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { CommentList } from "@/components/ui/comment";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { JobReadersLabel } from "@/packages/jobs/editing-jobs/job-readers-label";

import {
  groupJobComments,
  type JobComment,
  type JobCommentActions,
  type JobCommentThread,
} from "./job-comment";
import { NewJobComment } from "./job-comment-box";
import { JobCommentThreadRow } from "./job-comment-thread";
import { jobCommentsMessages as messages } from "./job-comments.messages";

const threadKey = (thread: JobCommentThread) => thread.root.id;

/** What the people on a job write to each other, and the box to write more. */
export function JobComments({
  jobId,
  comments,
  actions,
  showReaders = false,
  loadError = null,
}: {
  /** Keeps what someone writes apart from what they write on another job. */
  jobId: string;
  /** In the order they were written. Null while they load. */
  comments: readonly JobComment[] | null;
  actions: JobCommentActions;
  /** Says that everyone on the job reads them. For the team, who may forget a vendor. */
  showReaders?: boolean;
  /** When they did not load. */
  loadError?: { retrying: boolean; onRetry: () => void } | null;
}) {
  const intl = useIntl();
  const threads = useMemo(() => groupJobComments(comments ?? []), [comments]);
  const shown = useRemovedRow(threads, threadKey);

  return (
    <Box tagName="section" aria-labelledby="job-comments-heading">
      <Rows spacing="2u">
        <Row spacing="1u" alignY="center" alignX="spaceBetween" wrap="wrap">
          <Row spacing="1u" alignY="baseline" width="auto">
            <Title tagName="h2" typographyRole="card-title" id="job-comments-heading">
              <FormattedMessage {...messages.heading} />
            </Title>
            {comments?.length ? (
              <Text tagName="span" size="small" tone="subtle" numeric="tabular">
                {intl.formatNumber(comments.length)}
              </Text>
            ) : null}
          </Row>
          {showReaders ? (
            <JobReadersLabel>
              <FormattedMessage {...messages.readers} />
            </JobReadersLabel>
          ) : null}
        </Row>

        {comments ? (
          shown.rows.length > 0 ? (
            <CommentList>
              {shown.rows.map((thread) => (
                <JobCommentThreadRow
                  key={threadKey(thread)}
                  thread={thread}
                  jobId={jobId}
                  actions={actions}
                  deletedMark={shown.markAt(threadKey(thread))}
                  onDeleted={() => shown.remove(thread, intl.formatMessage(messages.deleted))}
                />
              ))}
            </CommentList>
          ) : (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.empty} />
            </Text>
          )
        ) : loadError ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadFailed} />}
            retrying={loadError.retrying}
            onRetry={loadError.onRetry}
          />
        ) : (
          <Skeleton shape="control" height={48} width="full" />
        )}

        {/* Also while they load, so that the box doesn't move under someone's hands later. */}
        <NewJobComment key={jobId} actions={actions} jobId={jobId} />
      </Rows>
    </Box>
  );
}
