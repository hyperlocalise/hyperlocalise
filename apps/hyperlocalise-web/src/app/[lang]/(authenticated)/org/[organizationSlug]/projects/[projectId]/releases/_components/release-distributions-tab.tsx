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
"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { ReleasesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Title, TypographyP } from "@/components/ui/typography";
import { DistributionList } from "@/packages/releases/browsing-distributions/distribution-list";
import { distributionsMessages as messages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
} from "@/packages/releases/browsing-distributions/releases-states";
import {
  EMPTY_REVIEW_FILTERS,
  type ReviewFilters,
} from "@/packages/releases/reviewing-releases/release-review";
import { DistributionSettingsDialog } from "@/packages/releases/setting-up-distributions/distribution-settings-dialog";

import {
  distributionsApi,
  isReleasesAccessDenied,
  requireOk,
  useOtaDistributionsQuery,
} from "./distributions-api";
import { invalidateReleaseData } from "./release-history-api";
import { readReviewState, writeReviewState } from "./release-review-location";
import {
  type DistributionLocation,
  distributionLocationSearch,
  readDistributionLocation,
  writeDistributionLocation,
} from "./releases-overview-model";
import { releaseReviewQueryKey } from "./use-release-publishing";
import { WorkspaceCreateDistributionDialog } from "./workspace-create-distribution-dialog";
import { WorkspaceDistributionDetail } from "./workspace-distribution-detail";
import { WorkspaceReleaseReviewDialog } from "./workspace-release-review-dialog";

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
      <WorkspaceDistributionDetail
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
      <DistributionList
        distributions={distributions}
        canManage={canManage}
        renderMark={(distribution) => done.markAt(distribution.id)}
        onOpen={(distribution) => openDetail(distribution.id)}
        onOpenSettings={(distribution) => setSettingsId(distribution.id)}
        onReview={(distribution) => updateReview(distribution.id, EMPTY_REVIEW_FILTERS)}
      />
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

      {/* The detail above is a sibling with this id as its key, so the dialogs' keys must differ. */}
      {reviewDistribution ? (
        <WorkspaceReleaseReviewDialog
          key={`review-${reviewDistribution.id}`}
          scope={param}
          distribution={reviewDistribution}
          filters={reviewState.filters}
          canPublish={canManage}
          onFiltersChange={(next) => updateReview(reviewDistribution.id, next)}
          onClose={() => updateReview(null, EMPTY_REVIEW_FILTERS)}
          onPublished={invalidate}
        />
      ) : null}

      {settingsDistribution ? (
        <DistributionSettingsDialog
          key={`settings-${settingsDistribution.id}`}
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
                queryKey: releaseReviewQueryKey(param, settingsDistribution.id),
              }),
            ]);
            done.show(intl.formatMessage(doneMarkMessages.saved), settingsDistribution.id);
          }}
        />
      ) : null}

      {canManage && isCreateOpen && listQuery.data ? (
        <WorkspaceCreateDistributionDialog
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
