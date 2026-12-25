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
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { WorkspaceActivityLogList } from "@/components/activity-log/workspace-activity-log-list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";

import {
  ActivityFilterBar,
  activityFilterQuery,
  type ActivityFilters,
} from "@/packages/content-editor/viewing-activity/activity-filters";
import { fetchContentEditorActivityLogs } from "./content-editor-activity-log-api";
import { contentEditorActivityLogMessages as messages } from "./content-editor-activity-log.messages";

function contentEditorActivityLogsQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  filters: ActivityFilters,
) {
  return [
    "content-editor-activity-logs",
    organizationSlug,
    projectId,
    sourcePath,
    filters,
  ] as const;
}

export function ContentEditorActivityLogButton({
  organizationSlug,
  projectId,
  sourcePath,
}: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-sm"

              aria-label={intl.formatMessage(messages.openAria)}
              onClick={() => setOpen(true)}
            />
          }
        >
          <ClockCounterClockwiseIcon className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.openAria)}</TooltipContent>
      </Tooltip>

      <ContentEditorActivityLogDialog
        open={open}
        onOpenChange={setOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        sourcePath={sourcePath}
      />
    </>
  );
}

export function ContentEditorActivityLogDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [now] = useState(() => Date.now());
  const [filters, setFilters] = useState<ActivityFilters>({});
  const allFiles = isContentEditorAllFilesSourcePath(sourcePath);

  const activityQuery = useInfiniteQuery({
    queryKey: contentEditorActivityLogsQueryKey(organizationSlug, projectId, sourcePath, filters),
    initialPageParam: undefined as string | undefined,
    enabled: open,
    queryFn: ({ pageParam, signal }) =>
      fetchContentEditorActivityLogs({
        goSvcClient,
        organizationSlug,
        projectId,
        query: { sourcePath, cursor: pageParam, limit: 50, ...activityFilterQuery(filters) },
        errorMessage: intl.formatMessage(messages.loadError),
        signal,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const activityLogs = useMemo(
    () => activityQuery.data?.pages.flatMap((page) => page.activityLogs) ?? [],
    [activityQuery.data?.pages],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...(allFiles ? messages.allFilesDescription : messages.description)}
            />
          </DialogDescription>
        </DialogHeader>

        <ActivityFilterBar filters={filters} onChange={setFilters} showFileEvents />

        <ScrollArea overscroll="contain" maxHeight="screen">
          {activityQuery.isLoading ? (
            <Box display="flex" alignY="center" alignX="center" spacing="1u" paddingY="4u">
              <Spinner />
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.loading} />
              </TypographyP>
            </Box>
          ) : activityQuery.isError ? (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.loadError} />}
              onRetry={() => void activityQuery.refetch()}
            />
          ) : activityLogs.length === 0 ? (
            <Box display="flex" flexDirection="column" spacing="0.5u" paddingY="2u">
              <TypographyP size="small" weight="medium" tone="content">
                <FormattedMessage {...messages.emptyTitle} />
              </TypographyP>
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.emptyDescription} />
              </TypographyP>
            </Box>
          ) : (
            <WorkspaceActivityLogList
              activityLogs={activityLogs}
              now={now}
              organizationSlug={organizationSlug}
              variant="plain"
            />
          )}
        </ScrollArea>

        {activityQuery.hasNextPage ? (
          <Row spacing="0" alignX="center" width="auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => activityQuery.fetchNextPage()}
              pending={activityQuery.isFetchingNextPage}
            >
              <FormattedMessage {...messages.loadMore} />
            </Button>
          </Row>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
