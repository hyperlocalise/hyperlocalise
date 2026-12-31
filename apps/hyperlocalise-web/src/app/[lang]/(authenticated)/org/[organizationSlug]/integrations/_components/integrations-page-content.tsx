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

import { useEffect } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { usePlanLimit } from "@/components/billing/use-plan-limits";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { hasCapability } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  workspacePipesCmsSlugs,
  workspacePipesSeoToolSlugs,
} from "@/lib/integrations/workspace-integrations";
import { closeReturnedSignInWindow } from "@/lib/pipes/sign-in-window";
import { PIPES_TMS_PROVIDER_KINDS } from "@/lib/providers/contracts/pipes-tms-provider";
import { getTmsUserOAuthErrorCopy } from "@/lib/providers/credentials/tms-user-oauth-error-copy";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { IntegrationsOverview } from "@/packages/integrations/browsing-integrations/integrations-overview";
import { cdnDestinationsPageContentMessages } from "@/packages/workspace/connecting-storage/destinations.messages";

import { StorageIntegrationsSection } from "../../settings/_components/storage-integrations-section";
import {
  CollaborationIntegrationsSection,
  CustomerEngagementIntegrationsSection,
  ExperimentationIntegrationsSection,
  GuidelineIntegrationsSection,
  SourceControlIntegrationsSection,
} from "./agent-integrations-section";
import { agentIntegrationsSectionMessages } from "./agent-integrations-section.messages";
import { AhrefsConnectionPanel } from "./ahrefs-connection-panel";
import { integrationsPageContentMessages } from "./integrations-page-content.messages";
import { PipesConnectionPanel } from "./pipes-connection-panel";
import { WorkspaceCanvaConnectionPanel } from "./workspace-canva-connection-panel";
import { WorkspaceContentfulConnectionPanel } from "./workspace-contentful-connection-panel";
import { WorkspaceFigmaConnectionPanel } from "./workspace-figma-connection-panel";
import { WorkspaceMcpServerConnectionPanel } from "./workspace-mcp-server-connection-panel";
import { WorkspaceSanityConnectionPanel } from "./workspace-sanity-connection-panel";
import { WorkspaceSemrushConnectionPanel } from "./workspace-semrush-connection-panel";
import { WorkspaceStoryblokConnectionPanel } from "./workspace-storyblok-connection-panel";
import { WorkspaceTranslationSystemsList } from "./workspace-translation-systems-list";
import { WorkspaceWebflowConnectionPanel } from "./workspace-webflow-connection-panel";
import { WorkspaceZendeskConnectionPanel } from "./workspace-zendesk-connection-panel";
import { WorkspaceZernioConnectionPanel } from "./workspace-zernio-connection-panel";

export function IntegrationsPageContent({
  organizationSlug,
  membershipRole,
  canSeeConnections,
  errorCode,
  fromTmsLink = false,
}: {
  organizationSlug: string;
  membershipRole: OrganizationMembershipRole;
  /** Without it, the services of the workspace stay out: their status is refused. */
  canSeeConnections: boolean;
  errorCode?: string | null;
  /** They followed a link to something in a TMS, which sent them here because it is off. */
  fromTmsLink?: boolean;
}) {
  const intl = useIntl();
  const externalTmsEnabled = useExternalTmsEnabled();
  const userIsAdmin = hasCapability(membershipRole, "integrations:write");
  const userCanManageAgents = hasCapability(membershipRole, "provider_credentials:write");
  // Members sign in to the workspace's TMS from other pages, also those who can't see connections.
  useEffect(() => PIPES_TMS_PROVIDER_KINDS.forEach(closeReturnedSignInWindow), []);
  const integrationLimit = usePlanLimit(organizationSlug, "integrations", {
    enabled: canSeeConnections,
  });
  const categories = [
    {
      id: "source-control",
      name: intl.formatMessage(agentIntegrationsSectionMessages.sourceControlCategory),
      rows: (
        <SourceControlIntegrationsSection
          organizationSlug={organizationSlug}
          userCanManage={userCanManageAgents}
          userIsAdmin={userIsAdmin}
        />
      ),
    },
    {
      id: "collaboration",
      // Reviewers connect their own Linear and Jira accounts here.
      shownWithoutConnections: true,
      name: intl.formatMessage(agentIntegrationsSectionMessages.collaborationCategory),
      rows: (
        <CollaborationIntegrationsSection
          organizationSlug={organizationSlug}
          userCanManage={userCanManageAgents}
          userIsAdmin={userIsAdmin}
          userCanSeeConnections={canSeeConnections}
          userCanConnectIssueTrackers={hasCapability(membershipRole, "reviews:approve")}
        />
      ),
    },
    {
      id: "tms",
      name: intl.formatMessage(integrationsPageContentMessages.tmsCategory),
      rows: (
        <WorkspaceTranslationSystemsList
          organizationSlug={organizationSlug}
          disabled={!userIsAdmin}
        />
      ),
    },
    {
      id: "cms",
      name: intl.formatMessage(integrationsPageContentMessages.cmsCategory),
      rows: (
        <>
          <IntegrationRow
            name={intl.formatMessage(integrationsPageContentMessages.contentPublishingFilesName)}
            description={intl.formatMessage(
              integrationsPageContentMessages.contentPublishingFilesDetail,
            )}
            icon={<BrandLogomark alt="" width={20} height={20} />}
            action="coming-soon"
          />
          <WorkspaceContentfulConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceCanvaConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceFigmaConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceSanityConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceWebflowConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceStoryblokConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <WorkspaceZendeskConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          {workspacePipesCmsSlugs.map((slug) => (
            <PipesConnectionPanel
              key={slug}
              organizationSlug={organizationSlug}
              provider={slug}
              disabled={!userIsAdmin}
            />
          ))}
        </>
      ),
    },
    {
      id: "guidelines",
      name: intl.formatMessage(agentIntegrationsSectionMessages.guidelinesCategory),
      rows: (
        <GuidelineIntegrationsSection
          organizationSlug={organizationSlug}
          userIsAdmin={userIsAdmin}
        />
      ),
    },
    {
      id: "customer-engagement",
      name: intl.formatMessage(agentIntegrationsSectionMessages.customerEngagementCategory),
      rows: (
        <>
          <WorkspaceZernioConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <CustomerEngagementIntegrationsSection
            organizationSlug={organizationSlug}
            userIsAdmin={userIsAdmin}
          />
        </>
      ),
    },
    {
      id: "experimentation",
      name: intl.formatMessage(integrationsPageContentMessages.experimentationCategory),
      rows: <ExperimentationIntegrationsSection organizationSlug={organizationSlug} />,
    },
    {
      id: "seo-tools",
      name: intl.formatMessage(integrationsPageContentMessages.seoToolsCategory),
      rows: (
        <>
          <IntegrationRow
            name={intl.formatMessage(integrationsPageContentMessages.hyperSeoName)}
            description={intl.formatMessage(integrationsPageContentMessages.hyperSeoDetail)}
            icon={<BrandLogomark alt="" width={20} height={20} />}
            action="coming-soon"
          />
          <WorkspaceSemrushConnectionPanel
            organizationSlug={organizationSlug}
            disabled={!userIsAdmin}
          />
          <AhrefsConnectionPanel organizationSlug={organizationSlug} disabled={!userIsAdmin} />
          {workspacePipesSeoToolSlugs.map((slug) => (
            <PipesConnectionPanel
              key={slug}
              organizationSlug={organizationSlug}
              provider={slug}
              disabled={!userIsAdmin}
            />
          ))}
        </>
      ),
    },
    {
      id: "mcp-servers",
      name: intl.formatMessage(integrationsPageContentMessages.mcpServersCategory),
      rows: (
        <WorkspaceMcpServerConnectionPanel
          organizationSlug={organizationSlug}
          disabled={!userIsAdmin}
        />
      ),
    },
    {
      id: "storage",
      shownWithoutConnections: true,
      name: intl.formatMessage(cdnDestinationsPageContentMessages.sectionTitle),
      rows: (
        <StorageIntegrationsSection
          organizationSlug={organizationSlug}
          canManage={hasCapability(membershipRole, "projects:write")}
        />
      ),
    },
  ];

  return (
    <IntegrationsOverview
      categories={
        canSeeConnections
          ? categories
          : categories.filter((category) => category.shownWithoutConnections)
      }
      integrationLimit={integrationLimit}
      hidesConnections={!canSeeConnections}
      notice={
        fromTmsLink && !externalTmsEnabled ? (
          <FormattedMessage {...integrationsPageContentMessages.tmsLinkClosed} />
        ) : null
      }
      failure={externalTmsEnabled ? getTmsUserOAuthErrorCopy(errorCode ?? null) : null}
    />
  );
}
