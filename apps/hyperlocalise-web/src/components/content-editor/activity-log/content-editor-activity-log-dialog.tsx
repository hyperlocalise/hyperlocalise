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
import { keepPreviousData, useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { workspaceActivityLogLinks } from "@/components/activity-log/workspace-activity-log-links";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { TimelineSkeleton } from "@/components/ui/timeline";
import { TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NothingFound } from "@/components/ui/nothing-found";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { fetchStoredFile } from "@/lib/go-svc/stored-file-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";

import {
  ActivityFilterBar,
  activityFilterQuery,
  hasActivityFilters,
  type ActivityFilters,
} from "@/packages/content-editor/viewing-activity/activity-filters";
import { FileHistory } from "@/packages/content-editor/viewing-activity/file-history";
import {
  fileHistoryItemText,
  readFileHistory,
  type FileHistoryItem,
} from "@/packages/content-editor/viewing-activity/file-history-entries";
import { fetchContentEditorActivityLogs } from "./content-editor-activity-log-api";
import { contentEditorActivityLogMessages as messages } from "./content-editor-activity-log.messages";

/** The most the server gives at once, since one job can fill a page. */
const PAGE_SIZE = 100;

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
          <ClockCounterClockwiseIcon />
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
        query: {
          sourcePath,
          cursor: pageParam,
          limit: PAGE_SIZE,
          include: "details",
          ...activityFilterQuery(filters),
        },
        errorMessage: intl.formatMessage(messages.loadError),
        signal,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const { hasNextPage } = activityQuery;
  const pages = activityQuery.data?.pages;
  const hiddenAfter = activityHiddenAfterDays(pages);
  const entries = useMemo(
    () =>
      readFileHistory({
        items: pages?.flatMap((page) => page.activityLogs) ?? [],
        hasMore: hasNextPage,
      }),
    [pages, hasNextPage],
  );

  const failure = useFailureNotice();
  const download = useMutation({
    onMutate: failure.clear,
    mutationFn: async (item: FileHistoryItem) => {
      if (!item.fileVersion) return;
      const blob = await fetchStoredFile(
        goSvcClient,
        organizationSlug,
        item.fileVersion.storedFileId,
      );
      const path = fileHistoryItemText(item, "sourcePath") ?? sourcePath;
      saveGoSvcDownload({ blob, filename: null }, path.slice(path.lastIndexOf("/") + 1));
    },
    onError: () => failure.show(intl.formatMessage(messages.downloadFailed)),
  });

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
        <TimelineSkeleton />
      ) : activityQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadError} />}
          onRetry={() => void activityQuery.refetch()}
        />
      ) : entries.length === 0 && hiddenAfter !== null ? null : entries.length === 0 &&
        hasActivityFilters(filters) ? (
        <NothingFound
          things="activity"
          size="compact"
          isFiltered
          onClearFilters={() => setFilters({})}
        />
      ) : entries.length === 0 ? (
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
          <FileHistory
            entries={entries}
            showFiles={allFiles}
            links={{
              renderFile: (href) => <OrgNavLink href={href} />,
              renderJob: workspaceActivityLogLinks(organizationSlug).renderJob,
            }}
            onDownload={download.mutate}
            downloadingId={download.isPending ? download.variables.id : undefined}
            noticeOf={(item) => (download.variables?.id === item.id ? failure.notice : null)}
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
      ) : hiddenAfter !== null && !activityQuery.isError ? (
        <PlanHistoryLimit organizationSlug={organizationSlug} days={hiddenAfter} />
      ) : null}
    </FormDialog>
  );
}
