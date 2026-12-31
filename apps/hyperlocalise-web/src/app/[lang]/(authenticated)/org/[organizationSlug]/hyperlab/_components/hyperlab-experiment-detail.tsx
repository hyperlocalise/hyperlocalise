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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useLayoutEffect, useMemo, useState } from "react";
import { useIntl } from "react-intl";

import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { HyperlabExperimentPage } from "@/packages/hyperlab/editing-experiments/experiment-page";
import type { HyperlabAssignment } from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabExperiment,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabTestVisitorDialog } from "@/packages/hyperlab/testing-visitors/test-visitor-dialog";
import type {
  HyperlabTestVisitor,
  HyperlabVisitorResult,
} from "@/packages/hyperlab/testing-visitors/visitor";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { HyperlabExperimentActivity } from "./hyperlab-experiment-activity";
import { createExperimentChanges } from "./hyperlab-experiment-changes";
import { hyperlabLinks } from "./hyperlab-links";
import { HyperlabPackComparison } from "./hyperlab-pack-comparison";
import {
  loadedFrom,
  useHyperlabAudiencesQuery,
  useHyperlabDistributionsQuery,
  useHyperlabFlagsQuery,
  useHyperlabReadinessQuery,
} from "./hyperlab-queries";

type ExperimentDetail = { experiment: HyperlabExperiment; variants: HyperlabVariant[] };

const EMPTY_AUDIENCES: HyperlabAudience[] = [];

export const HyperlabExperimentDetail = observer(function HyperlabExperimentDetail({
  organizationSlug,
  experimentId,
  canWrite,
}: {
  organizationSlug: string;
  experimentId: string;
  canWrite: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const [store] = useState(() => new HyperlabExperimentStore());
  // One guard for the page's cards: only one can be active at a time.
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const changes = useMemo(
    () => createExperimentChanges(client, organizationSlug, experimentId),
    [client, experimentId, organizationSlug],
  );
  const links = hyperlabLinks(organizationSlug);
  const listPath = buildHyperlabPath(organizationSlug, "experiments");

  const detailQuery = useQuery({
    queryKey: hyperlabQueryKeys.experiment(organizationSlug, experimentId),
    queryFn: async () => {
      const response = await client.experiments[":experimentId"].$get({
        param: { organizationSlug, experimentId },
      });
      return readHyperlabJson<ExperimentDetail>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
    },
  });
  const flagsQuery = useHyperlabFlagsQuery(organizationSlug);
  const distributionsQuery = useHyperlabDistributionsQuery(organizationSlug);
  const readinessQuery = useHyperlabReadinessQuery(organizationSlug, experimentId);
  const assignmentsQuery = useQuery({
    queryKey: hyperlabQueryKeys.assignments(organizationSlug),
    queryFn: async () => {
      const response = await client.assignments.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ assignments: HyperlabAssignment[] }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.assignments;
    },
  });

  const audiences = useHyperlabAudiencesQuery(organizationSlug).data ?? EMPTY_AUDIENCES;

  const detail = detailQuery.data;
  useAppShellBreadcrumbAppend({
    id: "hyperlab-experiment",
    label: detail?.experiment.name,
    isLoading: detailQuery.isLoading,
  });
  useLayoutEffect(() => {
    if (detail) {
      store.applyServer(detail.experiment, detail.variants);
    }
  }, [detail, store]);

  async function refresh() {
    await Promise.all(
      [
        hyperlabQueryKeys.experiments(organizationSlug),
        hyperlabQueryKeys.experiment(organizationSlug, experimentId),
        hyperlabQueryKeys.readiness(organizationSlug, experimentId),
        hyperlabQueryKeys.activity(organizationSlug, experimentId),
        hyperlabQueryKeys.assignments(organizationSlug),
        hyperlabQueryKeys.flags(organizationSlug),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }

  const usedAudienceIds = [
    detail?.experiment.audienceId,
    ...(detail?.variants ?? []).map((variant) => variant.audienceId),
  ];

  async function checkVisitor(visitor: HyperlabTestVisitor) {
    const response = await client.experiments[":experimentId"]["test-visitor"].$post({
      param: { organizationSlug, experimentId },
      json: visitor,
    });
    const body = await readHyperlabJson<{ result: HyperlabVisitorResult }>(
      response,
      intl.formatMessage(loadErrorMessages.loadError),
    );
    return body.result;
  }

  return (
    <>
      {leaveGuardDialog}
      <HyperlabExperimentPage
        store={store}
        changes={changes}
        detail={loadedFrom(detailQuery)}
        readiness={loadedFrom(readinessQuery)}
        flags={loadedFrom(flagsQuery)}
        assignments={loadedFrom(assignmentsQuery)}
        distributions={loadedFrom(distributionsQuery)}
        audiences={audiences}
        canWrite={canWrite}
        onReload={refresh}
        onCheckReadiness={() => {
          void queryClient.invalidateQueries({
            queryKey: hyperlabQueryKeys.readiness(organizationSlug, experimentId),
          });
        }}
        onDeleted={() => {
          void queryClient.invalidateQueries({
            queryKey: hyperlabQueryKeys.experiments(organizationSlug),
          });
          leaveTo(listPath);
        }}
        visitorTest={
          <HyperlabTestVisitorDialog
            audiences={audiences.filter((audience) => usedAudienceIds.includes(audience.id))}
            onCheck={checkVisitor}
          />
        }
        packComparison={
          <HyperlabPackComparison
            organizationSlug={organizationSlug}
            variants={(detail?.variants ?? []).map((variant) => ({
              key: variant.key,
              isControl: variant.isControl,
              pack: variant.ota ?? null,
            }))}
          />
        }
        activity={
          <HyperlabExperimentActivity
            organizationSlug={organizationSlug}
            experimentId={experimentId}
          />
        }
        renderIssueLink={links.renderIssueLink}
        renderAudienceLink={links.renderAudienceLink}
        renderPackLink={(pack, label) => (
          <OrgNavLink
            href={`${buildProjectPath(organizationSlug, pack.projectId, "releases")}?distribution=${pack.distributionId}`}
            className="text-sm underline underline-offset-4"
          >
            {label}
          </OrgNavLink>
        )}
      />
    </>
  );
});
