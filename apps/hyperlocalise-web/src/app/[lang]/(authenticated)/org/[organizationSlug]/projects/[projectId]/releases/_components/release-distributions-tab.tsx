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

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { ReleasesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { useCopy } from "@/components/ui/use-copy";
import { hasUnreleasedChanges } from "@/packages/releases/browsing-distributions/distribution";
import { DistributionList } from "@/packages/releases/browsing-distributions/distribution-list";
import { distributionsMessages as messages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
} from "@/packages/releases/browsing-distributions/releases-states";
import { releasesStatesMessages } from "@/packages/releases/browsing-distributions/releases-states.messages";
import {
  EMPTY_REVIEW_FILTERS,
  type ReviewFilters,
} from "@/packages/releases/reviewing-releases/release-review";
import { DistributionSettingsDialog } from "@/packages/releases/setting-up-distributions/distribution-settings-dialog";

import { DistributionPath, ReleasesLink } from "./distribution-path";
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
  views,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  /** The views of the page, which start the line above the list. */
  views?: ReactNode;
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
  const { copy } = useCopy();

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
    // Each is a page of its own, so the browser's Back leaves it again.
    window.history.pushState(null, "", url);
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
    <Button
      type="button"
      size="sm"
      // A distribution that waits for a release has the solid button.
      variant={distributions.some(hasUnreleasedChanges) ? "outline" : "default"}
      onClick={() => setIsCreateOpen(true)}
    >
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.addButton} />
    </Button>
  ) : null;

  const detailHref = (distributionId: string) =>
    `${buildProjectPath(organizationSlug, projectId, "releases")}${distributionLocationSearch({
      distributionId,
      view: "overview",
      releaseId: null,
    })}`;

  // A failed reload keeps what is here.
  const isMissing = !listQuery.data || isReleasesAccessDenied(listQuery.error);
  const loadState = listQuery.isPending ? (
    <ReleasesLoadingRows />
  ) : listQuery.isError && isMissing ? (
    isReleasesAccessDenied(listQuery.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void listQuery.refetch()} />
    )
  ) : undefined;

  let body;
  if (detail && !loadState) {
    body = (
      <WorkspaceDistributionDetail
        key={detail.id}
        scope={param}
        distribution={detail}
        data={listQuery.data!}
        canManage={canManage}
        view={location.view}
        releaseId={location.releaseId}
        onNavigate={(to) => openLocation({ ...to, distributionId: detail.id })}
        onOpenSettings={() => setSettingsId(detail.id)}
        settingsMark={done.markAt(detail.id)}
        onReview={() => updateReview(detail.id, EMPTY_REVIEW_FILTERS)}
        onChanged={invalidate}
      />
    );
  } else if (detailId !== null) {
    body = (
      <>
        <DistributionPath
          scope={param}
          name={listQuery.isPending ? undefined : intl.formatMessage(messages.notFoundTitle)}
          isLoading={listQuery.isPending}
          distributionHref={detailHref(detailId)}
          page={undefined}
        />
        {loadState ?? (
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
        )}
      </>
    );
  } else {
    body = (
      <>
        <PageHeader title={intl.formatMessage(releasesStatesMessages.pageTitle)} />
        <DistributionList
          distributions={distributions}
          canManage={canManage}
          views={views}
          createAction={createButton}
          instead={
            loadState ??
            (distributions.length > 0 ? undefined : (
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
            ))
          }
          renderMark={(distribution) => done.markAt(distribution.id)}
          distributionLink={(distribution) => (
            <ReleasesLink
              href={detailHref(distribution.id)}
              onOpen={() => openDetail(distribution.id)}
            />
          )}
          onCopyUrl={async ({ id, manifestUrl }) => {
            if (manifestUrl && (await copy(manifestUrl))) {
              done.show(intl.formatMessage(messages.copied), id);
            }
          }}
          onOpenSettings={(distribution) => setSettingsId(distribution.id)}
          onReview={(distribution) => updateReview(distribution.id, EMPTY_REVIEW_FILTERS)}
        />
      </>
    );
  }

  return (
    <Rows spacing="2u">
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
