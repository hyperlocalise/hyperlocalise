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
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GlobeHemisphereWestIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";

import { ProjectPageShell, ProjectSectionHeader } from "../../_components/project-page-shell";
import { ReleaseDistributionsTab } from "./release-distributions-tab";
import type { ReleasesAccess } from "./releases-access";
import { ReleasesActivityTab } from "./releases-activity-tab";
import { releasesOverviewMessages as messages } from "./releases-overview.messages";
import {
  RELEASES_TABS,
  RELEASES_TAB_SCOPE,
  RELEASES_TAB_SEARCH_PARAM,
  parseReleasesTab,
  type ReleasesTab,
} from "./releases-overview-model";
import { ReleasesAccessDenied, ReleasesEmpty } from "./releases-states";
import {
  ReleasesAudiencesTab,
  ReleasesExperimentsTab,
  ReleasesFlagsTab,
} from "./releases-workspace-tabs";

const TAB_MESSAGES = {
  distributions: messages.tabDistributions,
  experiments: messages.tabExperiments,
  audiences: messages.tabAudiences,
  flags: messages.tabFlags,
  activity: messages.tabActivity,
} as const satisfies Record<ReleasesTab, MessageDescriptor>;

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

  const title = intl.formatMessage(messages.pageTitle);

  if (access.kind !== "ready") {
    return (
      <ProjectPageShell data-testid="page-project-releases">
        <ProjectSectionHeader section={title} />
        {access.kind === "access_denied" ? (
          <ReleasesAccessDenied />
        ) : (
          <ReleasesEmpty
            icon={GlobeHemisphereWestIcon}
            title={<FormattedMessage {...messages.unsupportedTitle} />}
            description={<FormattedMessage {...messages.unsupportedDescription} />}
            action={
              <Button
                size="sm"
                variant="outline"
                nativeButton={false}
                render={<Link href={buildHyperlabPath(organizationSlug)} />}
              >
                <FormattedMessage {...messages.openInHyperlab} />
              </Button>
            }
          />
        )}
      </ProjectPageShell>
    );
  }

  const workspaceProps = {
    organizationSlug,
    access: access.hyperlab,
    canCreate: access.canManageExperiments,
  };

  return (
    <ProjectPageShell data-testid="page-project-releases">
      <ProjectSectionHeader section={title} />
      <Tabs value={tab} onValueChange={(value) => selectTab(parseReleasesTab(String(value)))}>
        <TabsList variant="line" aria-label={intl.formatMessage(messages.tabsLabel)}>
          {RELEASES_TABS.map((item) => (
            <TabsTrigger key={item} value={item}>
              <FormattedMessage {...TAB_MESSAGES[item]} />
            </TabsTrigger>
          ))}
        </TabsList>

        {RELEASES_TABS.map((item) => (
          <TabsContent key={item} value={item} className="flex flex-col gap-4 pt-4">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <Badge variant="outline">
                {RELEASES_TAB_SCOPE[item] === "project" ? (
                  <FormattedMessage {...messages.scopeProject} />
                ) : (
                  <FormattedMessage {...messages.scopeWorkspace} />
                )}
              </Badge>
              {RELEASES_TAB_SCOPE[item] === "workspace" ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.workspaceScopeNote} />
                </TypographyP>
              ) : null}
            </Row>
            {item === "distributions" ? (
              <ReleaseDistributionsTab
                organizationSlug={organizationSlug}
                projectId={projectId}
                canManage={access.canManageDistributions}
              />
            ) : item === "experiments" ? (
              <ReleasesExperimentsTab {...workspaceProps} projectId={projectId} />
            ) : item === "audiences" ? (
              <ReleasesAudiencesTab {...workspaceProps} projectId={projectId} />
            ) : item === "flags" ? (
              <ReleasesFlagsTab {...workspaceProps} projectId={projectId} />
            ) : (
              <ReleasesActivityTab organizationSlug={organizationSlug} projectId={projectId} />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </ProjectPageShell>
  );
}
