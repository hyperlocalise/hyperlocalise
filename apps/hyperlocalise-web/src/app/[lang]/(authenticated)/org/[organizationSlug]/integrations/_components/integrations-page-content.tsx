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

import { FormattedMessage, useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { hasCapability } from "@/api/auth/policy";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  workspacePipesCmsSlugs,
  workspacePipesSeoToolSlugs,
} from "@/lib/integrations/workspace-integrations";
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
  canManageProviderIntegrations,
  errorCode,
}: {
  organizationSlug: string;
  membershipRole: OrganizationMembershipRole;
  canManageProviderIntegrations: boolean;
  errorCode?: string | null;
}) {
  const intl = useIntl();
  const userIsAdmin = hasCapability(membershipRole, "integrations:write");
  const userCanManageAgents = hasCapability(membershipRole, "provider_credentials:write");
  const categories = [
    {
      id: "source-control",
      name: <FormattedMessage {...agentIntegrationsSectionMessages.sourceControlCategory} />,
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
      name: <FormattedMessage {...agentIntegrationsSectionMessages.collaborationCategory} />,
      rows: (
        <CollaborationIntegrationsSection
          organizationSlug={organizationSlug}
          userCanManage={userCanManageAgents}
          userIsAdmin={userIsAdmin}
          userCanConnectIssueTrackers={hasCapability(membershipRole, "reviews:approve")}
        />
      ),
    },
    {
      id: "tms",
      name: <FormattedMessage {...integrationsPageContentMessages.tmsCategory} />,
      forProviders: true,
      rows: (
        <WorkspaceTranslationSystemsList
          organizationSlug={organizationSlug}
          disabled={!userIsAdmin}
        />
      ),
    },
    {
      id: "cms",
      name: <FormattedMessage {...integrationsPageContentMessages.cmsCategory} />,
      forProviders: true,
      rows: (
        <>
          <IntegrationRow
            name={intl.formatMessage(integrationsPageContentMessages.contentPublishingFilesName)}
            description={intl.formatMessage(
              integrationsPageContentMessages.contentPublishingFilesDetail,
            )}
            icon={<IntegrationLogo src={brandLogomarkSrc} />}
            iconMuted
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
      name: <FormattedMessage {...agentIntegrationsSectionMessages.guidelinesCategory} />,
      rows: (
        <GuidelineIntegrationsSection
          organizationSlug={organizationSlug}
          userIsAdmin={userIsAdmin}
        />
      ),
    },
    {
      id: "customer-engagement",
      name: <FormattedMessage {...agentIntegrationsSectionMessages.customerEngagementCategory} />,
      rows: (
        <>
          {canManageProviderIntegrations ? (
            <WorkspaceZernioConnectionPanel
              organizationSlug={organizationSlug}
              disabled={!userIsAdmin}
            />
          ) : null}
          <CustomerEngagementIntegrationsSection
            organizationSlug={organizationSlug}
            userIsAdmin={userIsAdmin}
            showPipes={canManageProviderIntegrations}
          />
        </>
      ),
    },
    {
      id: "experimentation",
      name: <FormattedMessage {...integrationsPageContentMessages.experimentationCategory} />,
      forProviders: true,
      rows: <ExperimentationIntegrationsSection organizationSlug={organizationSlug} />,
    },
    {
      id: "seo-tools",
      name: <FormattedMessage {...integrationsPageContentMessages.seoToolsCategory} />,
      forProviders: true,
      rows: (
        <>
          <IntegrationRow
            name={intl.formatMessage(integrationsPageContentMessages.hyperSeoName)}
            description={intl.formatMessage(integrationsPageContentMessages.hyperSeoDetail)}
            icon={<IntegrationLogo src={brandLogomarkSrc} />}
            iconMuted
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
      name: <FormattedMessage {...integrationsPageContentMessages.mcpServersCategory} />,
      forProviders: true,
      rows: (
        <WorkspaceMcpServerConnectionPanel
          organizationSlug={organizationSlug}
          disabled={!userIsAdmin}
        />
      ),
    },
    {
      id: "storage",
      name: <FormattedMessage {...cdnDestinationsPageContentMessages.sectionTitle} />,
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
        canManageProviderIntegrations
          ? categories
          : categories.filter((category) => !category.forProviders)
      }
      failure={getTmsUserOAuthErrorCopy(errorCode ?? null)}
    />
  );
}
