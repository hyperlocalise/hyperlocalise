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
import type { ReactElement } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ImportIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import type { MemoryImportAttempt, MemoryImportStatus } from "./memory-import-attempt";
import {
  memoryImportHistoryFilename,
  memoryImportHistorySummary,
} from "./memory-import-history-summary";
import { memoryImportHistoryMessages as messages } from "./memory-import-history.messages";
import { MEMORY_IMPORT_STATUS_KINDS } from "./memory-import-status";

function ImportStatusBadge({ status }: { status: MemoryImportStatus }) {
  const message =
    status === "upload_pending"
      ? messages.uploadPending
      : status === "queued"
        ? messages.queued
        : status === "preview_completed"
          ? messages.previewCompleted
          : status === "running"
            ? messages.running
            : status === "completed"
              ? messages.completed
              : status === "partially_successful"
                ? messages.partiallySuccessful
                : messages.failed;

  return (
    <StatusBadge status={MEMORY_IMPORT_STATUS_KINDS[status]}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}

function ImportAttemptRow({
  attempt,
  reportLink,
}: {
  attempt: MemoryImportAttempt;
  reportLink: ReactElement;
}) {
  const intl = useIntl();
  const filename = memoryImportHistoryFilename(attempt);
  const summary = memoryImportHistorySummary(attempt);
  const isExport = attempt.operation === "export";
  const actor = attempt.actorDisplayName || intl.formatMessage(messages.unknownActor);
  const OperationIcon = isExport ? DownloadSimpleIcon : ImportIcon;
  return (
    <ListItem>
      <Box display="flex" spacing="1.5u" alignX="spaceBetween" collapseBelow="small">
        <Row spacing="1.5u" alignY="start" width="auto">
          <FileKindIcon path={filename ?? ""} format={attempt.format} />
          <Column alignY="start">
            <Rows spacing="0.5u">
              <Text size="small" weight="medium" breakBehavior="anywhere">
                {filename ||
                  (isExport
                    ? intl.formatMessage(messages.unnamedExport, {
                        format: attempt.format.toUpperCase(),
                      })
                    : intl.formatMessage(messages.unknownFile))}
              </Text>
              <Row
                spacing="1.5u"
                spacingY="0.5u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                width="auto"
                textSize="xsmall"
                textTone="subtle"
              >
                <ImportStatusBadge status={attempt.status} />
                <Row spacing="0.5u" alignY="center" width="auto">
                  <OperationIcon aria-hidden className="size-3.5 shrink-0" />
                  <FormattedMessage
                    {...(isExport ? messages.exportOperation : messages.importOperation)}
                  />
                </Row>
                <Row spacing="0.5u" alignY="center" width="auto">
                  <PersonAvatar name={actor} size="xs" />
                  <FormattedMessage
                    {...messages.attemptMeta}
                    values={{
                      actor,
                      date: intl.formatDate(new Date(attempt.createdAt), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    }}
                  />
                </Row>
              </Row>
              {summary ? (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...(summary.kind === "import" ? messages.counts : messages.exportCounts)}
                    values={summary}
                  />
                </Text>
              ) : null}
            </Rows>
          </Column>
        </Row>
        <Box flexSize="fixed">
          <Button size="sm" variant="outline" render={reportLink}>
            <FormattedMessage {...messages.viewReport} />
          </Button>
        </Box>
      </Box>
    </ListItem>
  );
}

/** The imports into a memory and the exports from it, the latest first. */
export function MemoryImportHistory({
  open,
  attempts,
  failure = null,
  hasMore,
  isLoadingMore,
  renderReportLink,
  onRetry,
  onLoadMore,
  onClose,
}: {
  open: boolean;
  /** Null while they load. */
  attempts: readonly MemoryImportAttempt[] | null;
  /** Why there is no list: people may not see it, or it did not load. */
  failure?: "unauthorized" | "failed" | null;
  hasMore: boolean;
  isLoadingMore: boolean;
  /** The link to the report of an import or export. */
  renderReportLink: (attempt: MemoryImportAttempt) => ReactElement;
  onRetry: () => void;
  onLoadMore: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const isUnauthorized = failure === "unauthorized";

  return (
    <FormDialog
      size="2xl"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      closeOnly={<FormattedMessage {...messages.close} />}
    >
      {failure ? (
        <LoadError
          title={
            <FormattedMessage
              {...(isUnauthorized ? messages.unauthorizedTitle : messages.errorTitle)}
            />
          }
          description={
            <FormattedMessage
              {...(isUnauthorized ? messages.unauthorizedDescription : messages.errorDescription)}
            />
          }
          onRetry={isUnauthorized ? undefined : onRetry}
        />
      ) : !attempts ? (
        <Box
          role="status"
          display="grid"
          spacing="1.5u"
          aria-label={intl.formatMessage(messages.loading)}
        >
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} height={24} width="full" />
          ))}
        </Box>
      ) : attempts.length === 0 ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.emptyDescription} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <List variant="divided" frame="outline">
            {attempts.map((attempt) => (
              <ImportAttemptRow
                key={attempt.id}
                attempt={attempt}
                reportLink={renderReportLink(attempt)}
              />
            ))}
          </List>
          {hasMore ? (
            <Box display="flex" alignX="center" paddingTop="0.5u">
              <Button type="button" variant="outline" pending={isLoadingMore} onClick={onLoadMore}>
                <FormattedMessage {...messages.loadMore} />
              </Button>
            </Box>
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
