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
import Link from "next/link";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import type { CleanupStatus } from "@/packages/releases/changing-distributions/distribution-change";
import { EMPTY_HISTORY_FILTERS } from "@/packages/releases/comparing-releases/release-comparisons";
import { DistributionDetail } from "@/packages/releases/viewing-distributions/distribution-detail";
import { distributionDetailMessages as messages } from "@/packages/releases/viewing-distributions/distribution-detail.messages";
import { LinkedExperiments } from "@/packages/releases/viewing-distributions/linked-experiments";
import { PreviousAddresses } from "@/packages/releases/viewing-distributions/previous-addresses";
import { TranslationReadiness } from "@/packages/releases/viewing-distributions/translation-readiness";

import {
  distributionsApi,
  requireOk,
  withRefusal,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";
import {
  ACTIVITY_DISTRIBUTION_SEARCH_PARAM,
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

/** One distribution, with what each of its tabs loads and saves. */
export function WorkspaceDistributionDetail({
  scope,
  distribution,
  data,
  canManage,
  view,
  releaseId,
  onNavigate,
  onBack,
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
  onBack: () => void;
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
  const param = { ...scope, distributionId: distribution.id };
  const actionFailed = intl.formatMessage(distributionsMessages.actionFailed);
  const pathById = new Map(data.files.map((file) => [file.id, file.sourcePath]));
  const sourcePaths = distribution.fileIds
    .map((fileId) => pathById.get(fileId))
    .filter((path): path is string => path !== undefined);

  if (view === "history" && releaseId !== null) {
    return (
      <WorkspaceReleaseComparison
        key={releaseId}
        scope={scope}
        distribution={distribution}
        releaseId={releaseId}
        onBack={() => onNavigate({ view: "history", releaseId: null })}
      />
    );
  }

  const deliveryProps = {
    scope,
    distribution,
    canEdit: canManage && distribution.revokedAt === null,
    onChanged,
  };
  return (
    <DistributionDetail
      distribution={distribution}
      sourcePaths={sourcePaths}
      canManage={canManage}
      view={view === "mapping" ? "delivery" : view}
      settingsMark={settingsMark}
      renderActivityLink={({ className, children }) => (
        <Link
          className={className}
          href={`${buildProjectPath(organizationSlug, projectId, "releases")}?${new URLSearchParams(
            {
              [RELEASES_TAB_SEARCH_PARAM]: "activity",
              [ACTIVITY_DISTRIBUTION_SEARCH_PARAM]: distribution.id,
            },
          ).toString()}`}
        >
          {children}
        </Link>
      )}
      history={
        <WorkspaceReleaseHistory
          scope={scope}
          distributionId={distribution.id}
          filters={historyFilters}
          onFiltersChange={setHistoryFilters}
          onOpenRelease={(id) => onNavigate({ view: "history", releaseId: id })}
        />
      }
      delivery={
        view === "mapping" ? (
          <WorkspaceLanguageMapping
            {...deliveryProps}
            onBack={() => onNavigate({ view: "delivery", releaseId: null })}
            onOpenSettings={onOpenSettings}
            onReview={onReview}
          />
        ) : (
          <WorkspaceDistributionDelivery
            {...deliveryProps}
            onOpenMapping={() => onNavigate({ view: "mapping", releaseId: null })}
          />
        )
      }
      integration={
        <WorkspaceDistributionIntegration
          scope={scope}
          distribution={distribution}
          onReview={onReview}
        />
      }
      readiness={
        <WorkspaceTranslationReadiness
          scope={scope}
          distribution={distribution}
          firstSourcePath={sourcePaths[0] ?? null}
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
      onViewChange={(next) => onNavigate({ view: next, releaseId: null })}
      onBack={onBack}
      onOpenSettings={onOpenSettings}
      onReview={onReview}
    />
  );
}

function WorkspaceTranslationReadiness({
  scope,
  distribution,
  firstSourcePath,
}: {
  scope: DistributionsScope;
  distribution: Distribution;
  firstSourcePath: string | null;
}) {
  const intl = useIntl();
  const review = useReleaseReviewQuery(
    scope,
    distribution.id,
    intl.formatMessage(messages.readinessFailed),
  );
  return (
    <TranslationReadiness
      review={review}
      renderEditorLink={
        firstSourcePath === null
          ? undefined
          : (locale) => (
              <Link
                href={buildProjectSourceFileContentEditorHref(
                  scope.organizationSlug,
                  scope.projectId,
                  firstSourcePath,
                  locale,
                  distribution.branchName,
                )}
              />
            )
      }
    />
  );
}
