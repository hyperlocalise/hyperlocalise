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

import { useEffect, useRef, useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useSearchParams } from "next/navigation";
import {
  ClockCounterClockwiseIcon,
  FlagIcon,
  FlaskIcon,
  GlobeIcon,
  UsersThreeIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { ReleasesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
} from "@/packages/releases/browsing-distributions/releases-states";
import { releasesStatesMessages } from "@/packages/releases/browsing-distributions/releases-states.messages";

import { ProjectPageShell, ProjectSectionHeader } from "../../_components/project-page-shell";
import { useOtaDistributionsQuery } from "./distributions-api";
import { ReleaseDistributionsTab } from "./release-distributions-tab";
import type { ReleasesAccess } from "./releases-access";
import { ReleasesActivityTab } from "./releases-activity-tab";
import {
  parseReleasesTab,
  RELEASES_TAB_SEARCH_PARAM,
  RELEASES_TABS,
  type ReleasesTab,
} from "./releases-overview-model";
import { releasesOverviewMessages as messages } from "./releases-overview.messages";
import {
  ReleasesAudiencesTab,
  ReleasesExperimentsTab,
  ReleasesFlagsTab,
  useWorkspaceResourceCounts,
} from "./releases-workspace-tabs";

const TAB_MESSAGES = {
  distributions: messages.tabDistributions,
  experiments: messages.tabExperiments,
  audiences: messages.tabAudiences,
  flags: messages.tabFlags,
  activity: messages.tabActivity,
} as const satisfies Record<ReleasesTab, MessageDescriptor>;

const TAB_ICONS = {
  distributions: ReleasesIcon,
  experiments: FlaskIcon,
  audiences: UsersThreeIcon,
  flags: FlagIcon,
  activity: ClockCounterClockwiseIcon,
} as const satisfies Record<ReleasesTab, Icon>;

export function ReleasesOverviewPageContent({
  organizationSlug,
  projectId,
  access,
}: {
  organizationSlug: string;
  projectId: string;
  access: ReleasesAccess;
}) {
  const intl = useIntl();
  const searchParams = useSearchParams();
  const urlTab = parseReleasesTab(searchParams.get(RELEASES_TAB_SEARCH_PARAM));
  // A click selects a tab at once; a later change to the query string (for example the Releases
  // sidebar link dropping `?tab=`) selects the URL's tab again, since the page does not remount.
  const [selection, setSelection] = useState({ urlTab, tab: urlTab });
  if (selection.urlTab !== urlTab) {
    // Reset, not just ignore: a link back to the first tab must not bring an old click back.
    setSelection({ urlTab, tab: urlTab });
  }
  const tab = selection.urlTab === urlTab ? selection.tab : urlTab;

  function selectTab(next: ReleasesTab) {
    setSelection({ urlTab, tab: next });
    const url = new URL(window.location.href);
    url.searchParams.set(RELEASES_TAB_SEARCH_PARAM, next);
    window.history.replaceState(null, "", url);
  }

  const title = intl.formatMessage(releasesStatesMessages.pageTitle);

  if (access.kind !== "ready") {
    return (
      <ProjectPageShell data-testid="page-project-releases">
        <ProjectSectionHeader section={title} />
        {access.kind === "access_denied" ? (
          <ReleasesAccessDenied />
        ) : (
          <ReleasesEmpty
            icon={GlobeIcon}
            title={<FormattedMessage {...messages.unsupportedTitle} />}
            description={<FormattedMessage {...messages.unsupportedDescription} />}
            action={
              <Button
                size="sm"
                variant="outline"
                render={<OrgNavLink href={buildHyperlabPath(organizationSlug)} />}
              >
                <FormattedMessage {...messages.openInHyperlab} />
              </Button>
            }
          />
        )}
      </ProjectPageShell>
    );
  }

  return (
    <ReleasesPage
      organizationSlug={organizationSlug}
      projectId={projectId}
      access={access}
      tab={tab}
      onSelectTab={selectTab}
    />
  );
}

/** The page once this member may see it: one list at a time, picked on the line above it. */
function ReleasesPage({
  organizationSlug,
  projectId,
  access,
  tab,
  onSelectTab,
}: {
  organizationSlug: string;
  projectId: string;
  access: Extract<ReleasesAccess, { kind: "ready" }>;
  tab: ReleasesTab;
  onSelectTab: (tab: ReleasesTab) => void;
}) {
  const intl = useIntl();
  const page = useRef<HTMLDivElement>(null);
  const distributions = useOtaDistributionsQuery(organizationSlug, projectId).data?.distributions;
  const counts: Partial<Record<ReleasesTab, number>> = {
    distributions: distributions?.length,
    ...useWorkspaceResourceCounts({ organizationSlug, projectId, access: access.hyperlab }),
  };

  // Each list brings the line with the views, so the button that was pressed is gone by now.
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    page.current
      ?.querySelector<HTMLElement>("[data-slot=list-toolbar] [aria-pressed=true]")
      ?.focus({ preventScroll: true });
  }, [tab]);

  const views = (
    <ViewToolbarViews
      label={intl.formatMessage(messages.tabsLabel)}
      views={RELEASES_TABS.map((item) => {
        const name = intl.formatMessage(TAB_MESSAGES[item]);
        const count = counts[item];
        const TabIcon = TAB_ICONS[item];
        return {
          id: item,
          kind: "system",
          icon: <TabIcon className="size-3.5" aria-hidden />,
          label:
            count === undefined
              ? name
              : intl.formatMessage(messages.viewCount, { view: name, count }),
        };
      })}
      selectedViewId={tab}
      onSelectView={(next) => {
        pressed.current = next !== tab;
        onSelectTab(parseReleasesTab(next));
      }}
    />
  );
  const workspaceProps = {
    organizationSlug,
    projectId,
    access: access.hyperlab,
    canCreate: access.canManageExperiments,
    views,
  };

  return (
    <ProjectPageShell data-testid="page-project-releases">
      <Box ref={page} display="contents">
        {tab === "distributions" ? (
          <ReleaseDistributionsTab
            organizationSlug={organizationSlug}
            projectId={projectId}
            canManage={access.canManageDistributions}
            views={views}
          />
        ) : (
          <>
            <ProjectSectionHeader section={intl.formatMessage(releasesStatesMessages.pageTitle)} />
            {tab === "experiments" ? (
              <ReleasesExperimentsTab {...workspaceProps} />
            ) : tab === "audiences" ? (
              <ReleasesAudiencesTab {...workspaceProps} />
            ) : tab === "flags" ? (
              <ReleasesFlagsTab {...workspaceProps} />
            ) : (
              <ReleasesActivityTab
                organizationSlug={organizationSlug}
                projectId={projectId}
                views={views}
              />
            )}
          </>
        )}
      </Box>
    </ProjectPageShell>
  );
}
