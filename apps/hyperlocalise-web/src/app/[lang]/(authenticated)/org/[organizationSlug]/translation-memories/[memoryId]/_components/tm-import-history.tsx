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
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import type { MemoryInterchangeAttemptStatus } from "@/lib/go-svc/go-svc-client.types";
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
  const variant =
    status === "completed"
      ? "success"
      : status === "partially_successful"
        ? "warning"
        : status === "failed"
          ? "destructive"
          : "secondary";

  return (
    <Badge variant={variant}>
      <FormattedMessage {...message} />
    </Badge>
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
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      {!isControlled ? (
        <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
          <FormattedMessage {...messages.action} />
        </DialogTrigger>
      ) : null}
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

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
          <ScrollArea maxHeight="screen">
            <Box paddingEnd="0.5u" display="flex" flexDirection="column" spacing="1.5u">
              {attempts.map((attempt) => {
                const filename = memoryInterchangeHistoryFilename(attempt);
                const summary = memoryInterchangeHistorySummary(attempt);
                return (
                  <Box
                    key={attempt.id}
                    display="flex"
                    spacing="1.5u"
                    alignY="center"
                    alignX="spaceBetween"
                    collapseBelow="small"
                    border="standard"
                    borderRadius="panel"
                    padding="2u"
                  >
                    <Rows spacing="0.5u" minWidth="0">
                      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                        <TypographyP lineClamp={1} weight="medium">
                          {filename ||
                            (attempt.operation === "export"
                              ? intl.formatMessage(messages.unnamedExport, {
                                  format: attempt.format.toUpperCase(),
                                })
                              : intl.formatMessage(messages.unknownFile))}
                        </TypographyP>
                        <Badge variant="outline">
                          <FormattedMessage
                            {...(attempt.operation === "export"
                              ? messages.exportOperation
                              : messages.importOperation)}
                          />
                        </Badge>
                        <ImportStatusBadge status={attempt.status} />
                      </Row>
                      <TypographyP size="xsmall" tone="subtle">
                        <FormattedMessage
                          {...messages.attemptMeta}
                          values={{
                            actor:
                              attempt.actorDisplayName || intl.formatMessage(messages.unknownActor),
                            date: intl.formatDate(new Date(attempt.createdAt), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }),
                          }}
                        />
                      </TypographyP>
                      {summary?.kind === "import" ? (
                        <TypographyP size="xsmall" tone="subtle">
                          <FormattedMessage {...messages.counts} values={summary} />
                        </TypographyP>
                      ) : summary?.kind === "export" ? (
                        <TypographyP size="xsmall" tone="subtle">
                          <FormattedMessage {...messages.exportCounts} values={summary} />
                        </TypographyP>
                      ) : null}
                    </Rows>
                    <Button
                      size="sm"
                      variant="outline"
                      render={
                        <OrgNavLink
                          href={`/org/${organizationSlug}/translation-memories/${memoryId}/imports/${attempt.id}`}
                        />
                      }
                    >
                      <FormattedMessage {...messages.viewReport} />
                    </Button>
                  </Box>
                );
              })}
              {attemptsQuery.hasNextPage ? (
                <Box display="flex" alignX="center" paddingTop="0.5u">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={attemptsQuery.isFetchingNextPage}
                    onClick={() => attemptsQuery.fetchNextPage()}
                  >
                    <FormattedMessage {...messages.loadMore} />
                  </Button>
                </Box>
              ) : null}
            </Box>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  );
}
