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
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { ImportIcon } from "@/components/ui/app-icons";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Column } from "@/components/ui/layout/column";
import { List, ListItem } from "@/components/ui/list";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import type {
  MemoryInterchangeAttempt,
  MemoryInterchangeAttemptStatus,
} from "@/lib/go-svc/go-svc-client.types";

import { TM_IMPORT_STATUS_KINDS } from "./tm-import-status-kind";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { tmImportHistoryMessages as messages } from "./tm-import-history.messages";
import {
  ACTIVE_MEMORY_INTERCHANGE_STATUSES,
  memoryInterchangeHistoryFilename,
  memoryInterchangeHistorySummary,
} from "./tm-import-history-summary";

const PAGE_SIZE = 20;

const HISTORY_PARAM = "history";

/** The address of a memory with its import and export history open. */
export function tmImportHistoryHref(organizationSlug: string, memoryId: string) {
  return `/org/${organizationSlug}/translation-memories/${memoryId}?${HISTORY_PARAM}=1`;
}

export const tmImportAttemptsQueryKey = (organizationSlug: string, memoryId: string) =>
  ["translation-memory-import-attempts", organizationSlug, memoryId] as const;

function ImportStatusBadge({ status }: { status: MemoryInterchangeAttemptStatus }) {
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
    <StatusBadge status={TM_IMPORT_STATUS_KINDS[status]}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}

function ImportAttemptRow({ attempt, href }: { attempt: MemoryInterchangeAttempt; href: string }) {
  const intl = useIntl();
  const filename = memoryInterchangeHistoryFilename(attempt);
  const summary = memoryInterchangeHistorySummary(attempt);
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
          <Button size="sm" variant="outline" render={<OrgNavLink href={href} />}>
            <FormattedMessage {...messages.viewReport} />
          </Button>
        </Box>
      </Box>
    </ListItem>
  );
}

export function TmImportHistory({
  organizationSlug,
  memoryId,
  open,
  onOpenChange,
}: {
  organizationSlug: string;
  memoryId: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = open !== undefined;
  const dialogOpen = isControlled ? open : internalOpen;
  const handleOpenChange = (nextOpen: boolean) => {
    if (!isControlled) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };
  const requested = useSearchParams()?.get(HISTORY_PARAM) === "1";
  const openRequested = useEffectEvent(() => handleOpenChange(true));
  useEffect(() => {
    if (!requested) return;
    // Taken out of the address, so a reload or Back does not open the history again.
    const url = new URL(window.location.href);
    url.searchParams.delete(HISTORY_PARAM);
    window.history.replaceState(null, "", url.toString());
    openRequested();
  }, [requested]);
  const attemptsQuery = useInfiniteQuery({
    queryKey: tmImportAttemptsQueryKey(organizationSlug, memoryId),
    enabled: dialogOpen && !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.memory.importAttempts.list(
        organizationSlug,
        memoryId,
        {
          limit: PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.memoryImportAttempts.some((attempt) =>
          ACTIVE_MEMORY_INTERCHANGE_STATUSES.has(attempt.status),
        ),
      )
        ? 3_000
        : false,
  });
  const attempts = useMemo(
    () => attemptsQuery.data?.pages.flatMap((page) => page.memoryImportAttempts) ?? [],
    [attemptsQuery.data?.pages],
  );
  const isUnauthorized =
    attemptsQuery.error instanceof GoSvcClientError &&
    attemptsQuery.error.status !== null &&
    [401, 403, 404].includes(attemptsQuery.error.status);

  return (
    <>
      {!isControlled ? (
        <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(true)}>
          <FormattedMessage {...messages.action} />
        </Button>
      ) : null}
      <FormDialog
        size="2xl"
        open={dialogOpen}
        onOpenChange={(nextOpen) => handleOpenChange(nextOpen)}
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        showDescription
        closeOnly={<FormattedMessage {...messages.close} />}
      >
        {loading || attemptsQuery.isPending ? (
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
        ) : attemptsQuery.isError ? (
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
            onRetry={isUnauthorized ? undefined : () => void attemptsQuery.refetch()}
          />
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
                  href={`/org/${organizationSlug}/translation-memories/${memoryId}/imports/${attempt.id}`}
                />
              ))}
            </List>
            {attemptsQuery.hasNextPage ? (
              <Box display="flex" alignX="center" paddingTop="0.5u">
                <Button
                  type="button"
                  variant="outline"
                  pending={attemptsQuery.isFetchingNextPage}
                  onClick={() => void attemptsQuery.fetchNextPage()}
                >
                  <FormattedMessage {...messages.loadMore} />
                </Button>
              </Box>
            ) : null}
          </>
        )}
      </FormDialog>
    </>
  );
}
