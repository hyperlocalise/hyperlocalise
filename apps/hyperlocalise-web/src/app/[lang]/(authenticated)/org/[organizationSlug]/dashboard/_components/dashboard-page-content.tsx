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
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { UpdateAnnouncer } from "@/components/app-shell/update-announcer/update-announcer";
import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import { WorkspaceQaAttentionCard } from "@/components/qa/workspace-qa-attention-card";
import { WORKSPACE_FEATURE_UNAVAILABLE_REASON } from "@/lib/flags/workos-flag-entities";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  OVERVIEW_PROJECT_LIMIT,
  mergeOverviewProjectsWithLive,
  type OverviewLiveProjectSource,
} from "@/lib/workspace/overview-snapshot-model";
import type { OverviewFailureDismissal } from "@/packages/workspace/viewing-overview/overview-page";
import type { WorkspaceOverviewSnapshot } from "@/packages/workspace/viewing-overview/overview";
import {
  getStartedDownloadedMark,
  getStartedHiddenMark,
} from "@/packages/workspace/viewing-overview/get-started-marks";
import type { OverviewViewer } from "@/packages/workspace/viewing-overview/overview-mode";

import { useTmsLiveProjects } from "../../_hooks/use-tms-live-projects";
import { dashboardPageContentMessages } from "./dashboard-page-content.messages";
import { DashboardPageView } from "./dashboard-page-view";
import { SlackConnectInviteBanner } from "./slack-connect-invite-banner";
import {
  overviewQueryError,
  overviewSectionQueryKey,
  useOverviewAdaptiveState,
} from "./use-overview-adaptive-state";

const EMPTY_OVERVIEW: WorkspaceOverviewSnapshot = {
  metrics: {
    jobs: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
    translations: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
    automations: null,
    issues: { open: 0, p1: 0 },
  },
  activity: [],
  projects: [],
  board: [],
  automations: [],
};

const EMPTY_LIVE_PROJECTS: OverviewLiveProjectSource[] = [];

export function DashboardPageContent({
  organizationSlug,
  userId,
  automationsEnabled = false,
  queriesEnabled,
  viewer,
}: {
  organizationSlug: string;
  userId: string;
  automationsEnabled?: boolean;
  queriesEnabled: boolean;
  viewer: OverviewViewer;
}) {
  const intl = useIntl();
  const searchParams = useSearchParams();
  const { chatDock } = useAppShellStore();
  const { client: goSvcClient } = useGoSvcClient();
  const queryClient = useQueryClient();
  const handledFeatureUnavailableRef = useRef(false);

  useEffect(() => {
    if (
      searchParams.get("reason") !== WORKSPACE_FEATURE_UNAVAILABLE_REASON ||
      handledFeatureUnavailableRef.current
    ) {
      return;
    }

    handledFeatureUnavailableRef.current = true;

    const url = new URL(window.location.href);
    url.searchParams.delete("reason");
    window.history.replaceState(null, "", url.toString());

    toast.error(intl.formatMessage(dashboardPageContentMessages.featureUnavailable));
  }, [intl, searchParams]);

  const metricsQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "metrics"),
    queryFn: async () => {
      try {
        const body = await goSvcClient.overview.metrics(organizationSlug);
        return body.metrics;
      } catch (error) {
        throw overviewQueryError(error);
      }
    },
  });

  const activityQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "activity"),
    queryFn: async () => {
      try {
        const body = await goSvcClient.overview.activity(organizationSlug);
        return body.activity;
      } catch (error) {
        throw overviewQueryError(error);
      }
    },
  });

  const liveProjectsQuery = useTmsLiveProjects(organizationSlug);
  const liveProjects = liveProjectsQuery.data ?? EMPTY_LIVE_PROJECTS;
  const livePreviewIds = liveProjects.slice(0, OVERVIEW_PROJECT_LIMIT).map((project) => project.id);

  const storedProjectsQuery = useQuery({
    queryKey: [...overviewSectionQueryKey(organizationSlug, "projects"), livePreviewIds],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      try {
        const body = await goSvcClient.overview.projects(
          organizationSlug,
          livePreviewIds.length > 0 ? { query: { id: livePreviewIds } } : {},
        );
        return body.projects;
      } catch (error) {
        throw overviewQueryError(error);
      }
    },
  });

  const boardQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "board"),
    enabled: queriesEnabled,
    queryFn: async () => {
      try {
        const body = await goSvcClient.overview.board(organizationSlug);
        return body.board;
      } catch (error) {
        throw overviewQueryError(error);
      }
    },
  });

  const automationsQuery = useQuery({
    queryKey: overviewSectionQueryKey(organizationSlug, "automations"),
    enabled: automationsEnabled,
    queryFn: async () => {
      try {
        const body = await goSvcClient.overview.automations(organizationSlug);
        return body.automations;
      } catch (error) {
        throw overviewQueryError(error);
      }
    },
  });

  const storedProjects = storedProjectsQuery.data ?? EMPTY_OVERVIEW.projects;
  const projects = useMemo(
    () =>
      mergeOverviewProjectsWithLive({
        organizationSlug,
        stored: storedProjects,
        live: liveProjects,
      }),
    [liveProjects, organizationSlug, storedProjects],
  );

  const overview = useMemo(
    () => ({
      metrics: metricsQuery.data ?? EMPTY_OVERVIEW.metrics,
      activity: activityQuery.data ?? EMPTY_OVERVIEW.activity,
      projects,
      board: boardQuery.data ?? EMPTY_OVERVIEW.board,
      automations: automationsQuery.data ?? EMPTY_OVERVIEW.automations,
    }),
    [activityQuery.data, automationsQuery.data, boardQuery.data, metricsQuery.data, projects],
  );

  const account = useOptionalUserPreferences();
  const seen = account?.preferences.editorTipsSeen ?? [];
  const hiddenMark = getStartedHiddenMark(organizationSlug);
  const [isGetStartedHidden, setGetStartedHidden] = useState(false);

  const hideGetStarted = () => {
    setGetStartedHidden(true);
    // When this fails, the steps come back on the next visit.
    account?.update({ editorTipsSeen: [...seen, hiddenMark] }).catch(() => undefined);
  };

  const adaptive = useOverviewAdaptiveState({
    organizationSlug,
    viewer,
    automationsEnabled,
    queriesEnabled,
    metricsQuery,
    liveProjectsQuery: {
      data: liveProjectsQuery.data,
      isLoading: liveProjectsQuery.isLoading,
      isError: liveProjectsQuery.isError,
    },
    previewProjectIds: projects.map((project) => project.id),
    getStartedMarks: account?.isLoading
      ? null
      : {
          // Nobody knows whether they were hidden when the account did not load.
          isHidden: isGetStartedHidden || (account?.isError ?? false) || seen.includes(hiddenMark),
          hasDownloaded: seen.includes(getStartedDownloadedMark(organizationSlug)),
        },
  });

  const failureDismissal: OverviewFailureDismissal = {
    onSetDismissed: async (risk, dismissed) => {
      let result;
      try {
        const body = await goSvcClient.job.setFailuresDismissed(
          organizationSlug,
          [risk.id],
          dismissed,
        );
        result = body.jobs[0];
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(dashboardPageContentMessages.tryAgain)),
          { cause: error },
        );
      }
      if (result?.outcome === "updated") return;
      throw new Error(intl.formatMessage(dashboardPageContentMessages.failureChanged));
    },
    onReload: async () => {
      // The Jobs and project pages leave settled failures out too.
      for (const list of ["jobs", "project-overview-jobs"]) {
        void queryClient.invalidateQueries({ queryKey: [list, organizationSlug] });
      }
      await Promise.all(
        ["risks", "projects"].map((section) =>
          queryClient.invalidateQueries({
            queryKey: overviewSectionQueryKey(organizationSlug, section),
          }),
        ),
      );
    },
  };

  // A launch can wait while a workspace is being set up.
  const showsLaunches = adaptive.mode.kind !== "loading" && !adaptive.getStarted;

  return (
    <>
      <DashboardPageView
        adaptive={adaptive}
        canManageJobs={viewer.canManageJobs}
        queriesEnabled={queriesEnabled}
        organizationSlug={organizationSlug}
        overview={overview}
        automationsEnabled={automationsEnabled}
        sectionStatus={{
          metrics: {
            isLoading: metricsQuery.isLoading,
            isError: metricsQuery.isError && metricsQuery.data === undefined,
          },
          activity: { isLoading: activityQuery.isLoading, isError: activityQuery.isError },
          projects: {
            isLoading:
              (storedProjectsQuery.isLoading ||
                (storedProjectsQuery.isError && liveProjectsQuery.isFetching)) &&
              liveProjects.length === 0 &&
              storedProjects.length === 0,
            isError:
              storedProjectsQuery.isError &&
              liveProjects.length === 0 &&
              !liveProjectsQuery.isFetching,
          },
          board: { isLoading: boardQuery.isLoading, isError: boardQuery.isError },
          automations: {
            isLoading: automationsEnabled && automationsQuery.isLoading,
            isError: automationsEnabled && automationsQuery.isError,
          },
        }}
        onNewRequest={() => chatDock.openNewTab()}
        onHideGetStarted={hideGetStarted}
        failureDismissal={failureDismissal}
        qaAttentionCard={<WorkspaceQaAttentionCard organizationSlug={organizationSlug} />}
        slackConnectCard={<SlackConnectInviteBanner organizationSlug={organizationSlug} />}
      />
      {showsLaunches ? (
        <UpdateAnnouncer organizationSlug={organizationSlug} userId={userId} />
      ) : null}
    </>
  );
}
