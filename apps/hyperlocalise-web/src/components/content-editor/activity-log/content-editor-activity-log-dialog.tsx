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
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { WorkspaceActivityLogList } from "@/components/activity-log/workspace-activity-log-list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";

import {
  ActivityFilterBar,
  activityFilterQuery,
  hasActivityFilters,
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
    // The list stays while a filter is on its way, so that the dialog keeps its height.
    placeholderData: keepPreviousData,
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={
        <FormattedMessage {...(allFiles ? messages.allFilesDescription : messages.description)} />
      }
      showDescription
      top={<ActivityFilterBar filters={filters} onChange={setFilters} showFileEvents />}
      closeOnly={<FormattedMessage {...messages.close} />}
    >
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
      ) : activityLogs.length === 0 && hasActivityFilters(filters) ? (
        <Box display="flex" flexDirection="column" alignY="start" spacing="1u" paddingY="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.emptyFiltered} />
          </TypographyP>
          <Button variant="outline" size="sm" onClick={() => setFilters({})}>
            <FormattedMessage {...messages.clearFilters} />
          </Button>
        </Box>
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
        <Box pending={activityQuery.isPlaceholderData}>
          <WorkspaceActivityLogList
            activityLogs={activityLogs}
            now={now}
            organizationSlug={organizationSlug}
            variant="plain"
          />
        </Box>
      )}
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
    </FormDialog>
  );
}
