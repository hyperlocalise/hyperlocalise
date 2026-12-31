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

import { useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import type { CleanupStatus } from "@/packages/releases/changing-distributions/distribution-change";
import { EMPTY_HISTORY_FILTERS } from "@/packages/releases/comparing-releases/release-comparisons";
import { distributionDeliveryMessages } from "@/packages/releases/delivering-languages/distribution-delivery.messages";
import { DistributionDetail } from "@/packages/releases/viewing-distributions/distribution-detail";
import { distributionDetailMessages as messages } from "@/packages/releases/viewing-distributions/distribution-detail.messages";
import { LinkedExperiments } from "@/packages/releases/viewing-distributions/linked-experiments";
import { PreviousAddresses } from "@/packages/releases/viewing-distributions/previous-addresses";

import { useDeliveryQuery } from "./delivery-api";
import { DistributionPath, ReleasesLink } from "./distribution-path";
import {
  distributionsApi,
  requireOk,
  withRefusal,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";
import { useReleaseHistoryQuery } from "./release-history-api";
import {
  ACTIVITY_DISTRIBUTION_SEARCH_PARAM,
  distributionLocationSearch,
  RELEASES_TAB_SEARCH_PARAM,
  type DistributionLocation,
} from "./releases-overview-model";
import { useReleaseReviewQuery } from "./use-release-publishing";
import {
  experimentLink,
  WithDistributionImpact,
  WorkspaceDistributionChangeDialog,
} from "./workspace-distribution-change-dialogs";
import {
  WorkspaceDistributionDelivery,
  WorkspaceLanguageMapping,
} from "./workspace-distribution-delivery";
import { WorkspaceDistributionIntegration } from "./workspace-distribution-integration";
import { WorkspaceReleaseComparison, WorkspaceReleaseHistory } from "./workspace-release-history";

/** One distribution, or a page under it, with what each of its parts loads and saves. */
export function WorkspaceDistributionDetail({
  scope,
  distribution,
  data,
  canManage,
  view,
  releaseId,
  onNavigate,
  onOpenSettings,
  settingsMark,
  onReview,
  onChanged,
}: {
  scope: DistributionsScope;
  distribution: Distribution;
  data: OtaDistributionsData;
  canManage: boolean;
  view: DistributionLocation["view"];
  releaseId: string | null;
  onNavigate: (to: Pick<DistributionLocation, "view" | "releaseId">) => void;
  onOpenSettings: () => void;
  /** "Saved" beside the Settings button. */
  settingsMark?: ReactNode;
  onReview: () => void;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  // Here, not in the history: opening a comparison replaces it, and going back must find the same filters.
  const [historyFilters, setHistoryFilters] = useState(EMPTY_HISTORY_FILTERS);
  const { organizationSlug, projectId } = scope;
  const isRevoked = distribution.revokedAt !== null;
  const canEdit = canManage && !isRevoked;
  const releasesPath = buildProjectPath(organizationSlug, projectId, "releases");
  const pageHref = (to: DistributionLocation["view"]) =>
    `${releasesPath}${distributionLocationSearch({
      distributionId: distribution.id,
      view: to,
      releaseId: null,
    })}`;

  const renderPath = (page?: string) => (
    <DistributionPath
      scope={scope}
      name={distribution.name}
      isLoading={false}
      distributionHref={pageHref("overview")}
      page={page}
    />
  );

  if (view === "history" && releaseId !== null) {
    return (
      <WorkspaceReleaseComparison
        key={releaseId}
        scope={scope}
        distribution={distribution}
        releaseId={releaseId}
        renderPath={renderPath}
        onBack={() => onNavigate({ view: "overview", releaseId: null })}
      />
    );
  }
  if (view === "mapping") {
    return (
      <>
        {renderPath(intl.formatMessage(distributionDeliveryMessages.openMapping))}
        <WorkspaceLanguageMapping
          scope={scope}
          distribution={distribution}
          canEdit={canEdit}
          onOpenSettings={onOpenSettings}
          onReview={onReview}
          onChanged={onChanged}
        />
      </>
    );
  }
  if (view === "integration") {
    return (
      <Rows spacing="3u">
        {renderPath(intl.formatMessage(messages.connectApp))}
        <PageHeader
          titleVisibility="visible"
          title={<FormattedMessage {...messages.connectApp} />}
        />
        <WorkspaceDistributionIntegration
          scope={scope}
          distribution={distribution}
          onReview={onReview}
        />
      </Rows>
    );
  }
  return (
    <>
      {renderPath()}
      <DistributionOverview
        scope={scope}
        distribution={distribution}
        data={data}
        canManage={canManage}
        settingsMark={settingsMark}
        connectLink={
          <ReleasesLink
            href={pageHref("integration")}
            onOpen={() => onNavigate({ view: "integration", releaseId: null })}
          />
        }
        mappingLink={
          <ReleasesLink
            href={pageHref("mapping")}
            onOpen={() => onNavigate({ view: "mapping", releaseId: null })}
          />
        }
        releases={
          <WorkspaceReleaseHistory
            scope={scope}
            distributionId={distribution.id}
            filters={historyFilters}
            onFiltersChange={setHistoryFilters}
            actions={
              <Button
                size="sm"
                variant="quiet"
                render={
                  <OrgNavLink
                    href={`${releasesPath}?${new URLSearchParams({
                      [RELEASES_TAB_SEARCH_PARAM]: "activity",
                      [ACTIVITY_DISTRIBUTION_SEARCH_PARAM]: distribution.id,
                    }).toString()}`}
                  />
                }
              >
                <FormattedMessage {...messages.allActivity} />
              </Button>
            }
            onOpenRelease={(id) => onNavigate({ view: "history", releaseId: id })}
          />
        }
        onOpenSettings={onOpenSettings}
        onReview={onReview}
        onChanged={onChanged}
      />
    </>
  );
}

function DistributionOverview({
  scope,
  distribution,
  data,
  canManage,
  mappingLink,
  onChanged,
  ...detail
}: Pick<
  ComponentProps<typeof DistributionDetail>,
  | "distribution"
  | "canManage"
  | "settingsMark"
  | "connectLink"
  | "releases"
  | "onOpenSettings"
  | "onReview"
> & {
  scope: DistributionsScope;
  data: OtaDistributionsData;
  mappingLink: ReactElement;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const { organizationSlug, projectId } = scope;
  const param = { ...scope, distributionId: distribution.id };
  const actionFailed = intl.formatMessage(distributionsMessages.actionFailed);
  const isRevoked = distribution.revokedAt !== null;
  const pathById = new Map(data.files.map((file) => [file.id, file.sourcePath]));
  const sourcePaths = distribution.fileIds
    .map((fileId) => pathById.get(fileId))
    .filter((path): path is string => path !== undefined);
  const [firstSourcePath] = sourcePaths;

  const delivery = useDeliveryQuery(scope, distribution.id);
  // The newest releases without filters, so the live one is among them whatever people filter.
  const history = useReleaseHistoryQuery(scope, distribution.id, EMPTY_HISTORY_FILTERS);
  const review = useReleaseReviewQuery(
    scope,
    distribution.id,
    intl.formatMessage(messages.reviewFailed),
    { enabled: !isRevoked, refetchOnWindowFocus: false },
  );

  return (
    <DistributionDetail
      {...detail}
      distribution={distribution}
      sourcePaths={sourcePaths}
      canManage={canManage}
      delivery={delivery}
      liveRelease={history.data?.pages[0]?.releases.find(({ isLive }) => isLive)}
      next={review}
      languages={
        <WorkspaceDistributionDelivery
          scope={scope}
          distribution={distribution}
          canEdit={canManage && !isRevoked}
          next={isRevoked ? null : review}
          renderEditorLink={
            firstSourcePath === undefined
              ? undefined
              : (locale) => (
                  <OrgNavLink
                    href={buildProjectSourceFileContentEditorHref(
                      organizationSlug,
                      projectId,
                      firstSourcePath,
                      locale,
                      distribution.branchName,
                    )}
                  />
                )
          }
          mappingLink={mappingLink}
          onChanged={onChanged}
        />
      }
      experiments={
        <WithDistributionImpact scope={scope} distributionId={distribution.id}>
          {(impact) => (
            <LinkedExperiments
              impact={impact}
              renderExperimentLink={experimentLink(organizationSlug)}
            />
          )}
        </WithDistributionImpact>
      }
      previousAddresses={
        (distribution.retiredLocations?.length ?? 0) > 0 ? (
          <PreviousAddresses
            distribution={distribution}
            canManage={canManage}
            onDeleteFiles={async (locationId) => {
              await requireOk(
                await distributionsApi()[":distributionId"].locations[":locationId"].$delete({
                  param: { ...param, locationId },
                }),
                actionFailed,
              );
              await onChanged();
            }}
            onCleanUp={async () => {
              const response = await withRefusal(
                requireOk(
                  await distributionsApi()[":distributionId"].cleanup.$post({ param }),
                  actionFailed,
                ),
              );
              const { cleanup } = (await response.json()) as { cleanup: CleanupStatus };
              await onChanged();
              return cleanup;
            }}
          />
        ) : null
      }
      renderChangeDialog={(change, onClose) => (
        <WorkspaceDistributionChangeDialog
          change={change}
          scope={scope}
          distribution={distribution}
          destinations={data.destinations}
          hostedPublicBaseUrl={data.hostedPublicBaseUrl}
          onClose={onClose}
          onChanged={onChanged}
        />
      )}
    />
  );
}
