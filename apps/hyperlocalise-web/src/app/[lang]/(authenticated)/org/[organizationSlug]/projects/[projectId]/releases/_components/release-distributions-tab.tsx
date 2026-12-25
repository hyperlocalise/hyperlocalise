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
import { GearIcon, PlusIcon } from "@phosphor-icons/react";
import { ReleasesIcon } from "@/components/ui/app-icons";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { HyperlabTable } from "@/packages/hyperlab/showing-pages/table";
import { HyperlabTableCell } from "@/packages/hyperlab/showing-pages/table";
import { HyperlabTableRow } from "@/packages/hyperlab/showing-pages/table";
import { CreateDistributionDialog } from "./create-distribution-dialog";
import { DistributionDetail } from "./distribution-detail";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-formats";
import { DistributionSettingsDialog } from "./distribution-settings-dialog";
import { distributionSettingsDialogMessages as settingsMessages } from "./distribution-settings-dialog.messages";
import { DISTRIBUTION_STATUS_MESSAGES, DistributionStatusBadge } from "./distribution-status-badge";
import {
  distributionsApi,
  isReleasesAccessDenied,
  requireOk,
  useOtaDistributionsQuery,
} from "./distributions-api";
import { releaseDistributionsTabMessages as messages } from "./release-distributions-tab.messages";
import { invalidateReleaseData } from "./release-history-api";
import { ReleaseReviewDialog, releaseReviewQueryKey } from "./release-review-dialog";
import { releaseReviewDialogMessages as reviewMessages } from "./release-review-dialog.messages";
import {
  EMPTY_REVIEW_FILTERS,
  readReviewState,
  writeReviewState,
  type ReviewFilters,
} from "./release-review-model";
import {
  EMPTY_DISTRIBUTION_FILTERS,
  distributionLocationSearch,
  distributionStatus,
  filterDistributions,
  readDistributionLocation,
  truncateHash,
  writeDistributionLocation,
  type DistributionFilters,
  type DistributionLocation,
  type DistributionStatus,
  type OtaDistributionFormat,
} from "./releases-overview-model";
import { paginate } from "@/packages/workspace/paging-lists/paginate";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
} from "./releases-states";
import { ListPagination } from "@/packages/workspace/paging-lists/list-pagination";

type DistributionFilterField = "status" | "format";

export function ReleaseDistributionsTab({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  // In the URL too, so a link opens one distribution, a revoked one included.
  // From the router, because `window.location` is still the previous page while a link opens this.
  const searchParams = useSearchParams();
  const urlLocation = readDistributionLocation(new URLSearchParams(searchParams.toString()));
  const urlKey = distributionLocationSearch(urlLocation);
  const [selection, setSelection] = useState({ urlKey, location: urlLocation });
  if (selection.urlKey !== urlKey) {
    setSelection({ urlKey, location: urlLocation });
  }
  const location = selection.urlKey === urlKey ? selection.location : urlLocation;
  const detailId = location.distributionId;
  const [settingsId, setSettingsId] = useState<string | null>(null);
  // The open review and its filters live in the URL, so they survive a trip to the Content Editor.
  const [reviewState, setReviewState] = useState<{
    distributionId: string | null;
    filters: ReviewFilters;
  }>(() => readReviewState(new URLSearchParams(searchParams.toString())));
  const [filters, setFilters] = useState<DistributionFilters>(EMPTY_DISTRIBUTION_FILTERS);
  const [page, setPage] = useState(1);
  const api = distributionsApi();
  const param = { organizationSlug, projectId };
  const listQuery = useOtaDistributionsQuery(organizationSlug, projectId);

  const done = useDoneMark();

  const invalidate = () => invalidateReleaseData(queryClient, param);

  function updateReview(distributionId: string | null, filters: ReviewFilters) {
    setReviewState({ distributionId, filters });
    const url = new URL(window.location.href);
    writeReviewState(url.searchParams, distributionId, filters);
    window.history.replaceState(window.history.state, "", url);
  }

  function openLocation(next: DistributionLocation) {
    setSelection({ urlKey, location: next });
    const url = new URL(window.location.href);
    writeDistributionLocation(url.searchParams, next);
    window.history.replaceState(window.history.state, "", url);
  }

  function openDetail(distributionId: string | null) {
    openLocation({ distributionId, view: "overview", releaseId: null });
  }

  function updateFilters(next: Partial<DistributionFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  }

  function toggleFilter(field: DistributionFilterField, value: string) {
    if (field === "status") {
      updateFilters({
        status: filters.status === value ? "all" : (value as DistributionStatus),
      });
    } else {
      updateFilters({
        format: filters.format === value ? "all" : (value as OtaDistributionFormat),
      });
    }
  }

  const statusLabel = intl.formatMessage(messages.columnStatus);
  const formatLabel = intl.formatMessage(messages.columnFormat);
  const filterCategories: ViewToolbarFilterCategory<DistributionFilterField>[] = [
    {
      id: "status",
      label: statusLabel,
      options: (Object.keys(DISTRIBUTION_STATUS_MESSAGES) as DistributionStatus[]).map(
        (status) => ({
          value: status,
          label: intl.formatMessage(DISTRIBUTION_STATUS_MESSAGES[status]),
        }),
      ),
    },
    {
      id: "format",
      label: formatLabel,
      options: (Object.keys(DISTRIBUTION_FORMAT_MESSAGES) as OtaDistributionFormat[]).map(
        (format) => ({
          value: format,
          label: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[format]),
        }),
      ),
    },
  ];
  const activeFilters: ViewToolbarActiveFilter<DistributionFilterField | "query">[] = [
    ...(filters.query.trim() !== ""
      ? [
          {
            id: "query",
            field: "query" as const,
            fieldLabel: intl.formatMessage(messages.searchChipLabel),
            valueLabel: filters.query.trim(),
          },
        ]
      : []),
    ...(filters.status !== "all"
      ? [
          {
            id: "status",
            field: "status" as const,
            fieldLabel: statusLabel,
            valueLabel: intl.formatMessage(DISTRIBUTION_STATUS_MESSAGES[filters.status]),
          },
        ]
      : []),
    ...(filters.format !== "all"
      ? [
          {
            id: "format",
            field: "format" as const,
            fieldLabel: formatLabel,
            valueLabel: intl.formatMessage(DISTRIBUTION_FORMAT_MESSAGES[filters.format]),
          },
        ]
      : []),
  ];

  const distributions = listQuery.data?.distributions ?? [];
  const reviewDistribution =
    reviewState.distributionId === null
      ? undefined
      : distributions.find(
          (distribution) =>
            distribution.id === reviewState.distributionId && distribution.revokedAt === null,
        );
  const settingsDistribution =
    settingsId === null
      ? undefined
      : distributions.find((distribution) => distribution.id === settingsId);
  const detail =
    detailId === null
      ? undefined
      : distributions.find((distribution) => distribution.id === detailId);
  const filtered = filterDistributions(distributions, filters);
  const current = paginate(filtered, page);

  const createButton = canManage ? (
    <Button type="button" size="sm" onClick={() => setIsCreateOpen(true)}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.addButton} />
    </Button>
  ) : null;

  let body;
  if (listQuery.isPending) {
    body = <ReleasesLoadingRows />;
  } else if (listQuery.isError && (!listQuery.data || isReleasesAccessDenied(listQuery.error))) {
    body = isReleasesAccessDenied(listQuery.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void listQuery.refetch()} />
    );
  } else if (detail) {
    body = (
      <DistributionDetail
        key={detail.id}
        scope={param}
        distribution={detail}
        data={listQuery.data}
        canManage={canManage}
        view={location.view}
        releaseId={location.releaseId}
        onNavigate={(to) => openLocation({ ...to, distributionId: detail.id })}
        onBack={() => openDetail(null)}
        onOpenSettings={() => setSettingsId(detail.id)}
        settingsMark={done.markAt(detail.id)}
        onReview={() => updateReview(detail.id, EMPTY_REVIEW_FILTERS)}
        onChanged={invalidate}
      />
    );
  } else if (detailId !== null) {
    body = (
      <ReleasesEmpty
        icon={ReleasesIcon}
        title={<FormattedMessage {...messages.notFoundTitle} />}
        description={<FormattedMessage {...messages.notFoundDescription} />}
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => openDetail(null)}>
            <FormattedMessage {...messages.showAll} />
          </Button>
        }
      />
    );
  } else if (distributions.length === 0) {
    body = (
      <ReleasesFirstUse
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={
          canManage ? (
            <FormattedMessage {...messages.emptyDescription} />
          ) : (
            <FormattedMessage {...messages.emptyReadOnlyDescription} />
          )
        }
        action={createButton}
      />
    );
  } else {
    body = (
      <Rows spacing="1.5u">
        <Rows spacing="0">
          <ViewToolbar variant="page">
            <SearchField
              pageSearch
              size="compact"
              width="medium"
              value={filters.query}
              onValueChange={(query) => updateFilters({ query })}
              label={intl.formatMessage(messages.searchLabel)}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
            />
            <ViewToolbarControls>
              <ViewToolbarFilterMenu
                categories={filterCategories}
                selectedValues={{
                  ...(filters.status !== "all" ? { status: [filters.status] } : {}),
                  ...(filters.format !== "all" ? { format: [filters.format] } : {}),
                }}
                onToggleValue={toggleFilter}
                activeCount={
                  (filters.status !== "all" ? 1 : 0) + (filters.format !== "all" ? 1 : 0)
                }
                ariaLabel={intl.formatMessage(messages.filterMenuLabel)}
              />
            </ViewToolbarControls>
          </ViewToolbar>
          <ViewToolbarActiveFilters
            variant="page"
            filters={activeFilters}
            onRemove={(field) =>
              updateFilters(field === "query" ? { query: "" } : { [field]: "all" })
            }
            onClearAll={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)}
          />
        </Rows>

        {filtered.length === 0 ? (
          <ReleasesNoMatches onClear={() => updateFilters(EMPTY_DISTRIBUTION_FILTERS)} />
        ) : (
          <>
            <HyperlabTable
              headers={[
                <FormattedMessage key="name" {...messages.columnName} />,
                <FormattedMessage key="hash" {...messages.columnHash} />,
                <FormattedMessage key="format" {...messages.columnFormat} />,
                <FormattedMessage key="branch" {...messages.columnBranch} />,
                <FormattedMessage key="destination" {...messages.columnDestination} />,
                <FormattedMessage key="release" {...messages.columnLastRelease} />,
                <FormattedMessage key="status" {...messages.columnStatus} />,
                <VisuallyHidden key="actions">
                  <FormattedMessage {...messages.columnActions} />
                </VisuallyHidden>,
              ]}
            >
              {current.items.map((distribution) => {
                const status = distributionStatus(distribution);
                return (
                  <HyperlabTableRow key={distribution.id}>
                    <HyperlabTableCell>
                      <button
                        type="button"
                        className="text-start font-medium break-words underline-offset-4 hover:underline focus-visible:underline"
                        onClick={() => openDetail(distribution.id)}
                      >
                        {distribution.name}
                      </button>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <CopyButton
                              value={distribution.publicHash}
                              label={intl.formatMessage(messages.copyHash, {
                                name: distribution.name,
                              })}
                              variant="ghost"
                            />
                          }
                        >
                          <Text font="mono" size="xsmall">
                            {truncateHash(distribution.publicHash)}
                          </Text>
                        </TooltipTrigger>
                        <TooltipContent>{distribution.publicHash}</TooltipContent>
                      </Tooltip>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <Badge variant="outline">{distribution.branchName}</Badge>
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      {distribution.destinationName ?? intl.formatMessage(messages.hostedCdn)}
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      {distribution.latestRelease ? (
                        <time dateTime={distribution.latestRelease.releasedAt}>
                          {intl.formatDate(distribution.latestRelease.releasedAt, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </time>
                      ) : (
                        intl.formatMessage(messages.neverReleased)
                      )}
                    </HyperlabTableCell>
                    <HyperlabTableCell>
                      <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
                        <DistributionStatusBadge status={status} />
                        {status !== "revoked" &&
                        (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
                          <Badge variant="outline">
                            <FormattedMessage {...settingsMessages.unreleasedBadge} />
                          </Badge>
                        ) : null}
                      </Row>
                    </HyperlabTableCell>
                    <HyperlabTableCell align="end">
                      <Row
                        spacing="1u"
                        alignX="end"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        {distribution.manifestUrl ? (
                          <CopyButton value={distribution.manifestUrl}>
                            <FormattedMessage {...messages.copyUrl} />
                          </CopyButton>
                        ) : null}
                        {done.markAt(distribution.id)}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={intl.formatMessage(settingsMessages.openSettingsLabel, {
                            name: distribution.name,
                          })}
                          onClick={() => setSettingsId(distribution.id)}
                        >
                          <GearIcon data-icon="inline-start" />
                          <FormattedMessage {...settingsMessages.openSettings} />
                        </Button>
                        {status !== "revoked" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={canManage ? "default" : "outline"}
                            onClick={() => updateReview(distribution.id, EMPTY_REVIEW_FILTERS)}
                          >
                            <FormattedMessage
                              {...(canManage
                                ? reviewMessages.openReview
                                : reviewMessages.openReviewReadOnly)}
                            />
                          </Button>
                        ) : null}
                      </Row>
                    </HyperlabTableCell>
                  </HyperlabTableRow>
                );
              })}
            </HyperlabTable>
            <ListPagination page={current} onPageChange={setPage} />
          </>
        )}
      </Rows>
    );
  }

  return (
    <Rows tagName="section" spacing="2u" aria-labelledby="releases-distributions-heading">
      {/* The detail has its own heading and actions. */}
      <div className={detail ? "sr-only" : "flex flex-wrap items-start justify-between gap-3"}>
        <Box display="grid" spacing="0.5u">
          <Title tagName="h2" id="releases-distributions-heading" typographyRole="group-title">
            <FormattedMessage {...messages.title} />
          </Title>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.description} />
          </TypographyP>
        </Box>
        {distributions.length > 0 && !detail ? createButton : null}
      </div>

      {/* A failed reload keeps the page: an open dialog may hold the only copy of its result. */}
      {listQuery.isError && listQuery.data && !isReleasesAccessDenied(listQuery.error) ? (
        <ReleasesLoadError size="compact" onRetry={() => void listQuery.refetch()} />
      ) : null}
      {body}

      {reviewDistribution ? (
        <ReleaseReviewDialog
          key={reviewDistribution.id}
          organizationSlug={organizationSlug}
          projectId={projectId}
          distribution={reviewDistribution}
          filters={reviewState.filters}
          canPublish={canManage}
          fallbackErrorMessage={intl.formatMessage(messages.actionFailed)}
          onFiltersChange={(next) => updateReview(reviewDistribution.id, next)}
          onClose={() => updateReview(null, EMPTY_REVIEW_FILTERS)}
          onPublished={invalidate}
        />
      ) : null}

      {settingsDistribution ? (
        <DistributionSettingsDialog
          key={settingsDistribution.id}
          open
          distribution={settingsDistribution}
          files={listQuery.data?.files ?? []}
          locales={listQuery.data?.locales ?? []}
          destinations={listQuery.data?.destinations ?? []}
          canManage={canManage}
          onOpenChange={(open) => {
            if (!open) {
              setSettingsId(null);
            }
          }}
          onSave={async (patch) => {
            await requireOk(
              await api[":distributionId"].$patch({
                param: { ...param, distributionId: settingsDistribution.id },
                json: patch,
              }),
              intl.formatMessage(messages.actionFailed),
            );
            setSettingsId(null);
            await Promise.all([
              invalidate(),
              // A new locale or file changes what a first release still needs.
              queryClient.invalidateQueries({
                queryKey: releaseReviewQueryKey(
                  organizationSlug,
                  projectId,
                  settingsDistribution.id,
                ),
              }),
            ]);
            done.show(intl.formatMessage(doneMarkMessages.saved), settingsDistribution.id);
          }}
        />
      ) : null}

      {canManage && isCreateOpen && listQuery.data ? (
        <CreateDistributionDialog
          canConnectStorage={canManage}
          scope={param}
          data={listQuery.data}
          onDestinationAdded={invalidate}
          onClose={() => setIsCreateOpen(false)}
          onCreated={async (distributionId) => {
            await invalidate();
            setIsCreateOpen(false);
            openDetail(distributionId);
          }}
        />
      ) : null}
    </Rows>
  );
}
