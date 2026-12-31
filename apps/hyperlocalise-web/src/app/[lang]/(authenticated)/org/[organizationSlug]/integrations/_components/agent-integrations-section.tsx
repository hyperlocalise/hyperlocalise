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

import { useMemo } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { BrandLogomark } from "@/components/brand/brand-logomark";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import {
  resolveWorkspaceIntegrationsBySlugs,
  workspaceComingSoonCollaborationSlugs,
  workspaceComingSoonCustomerEngagementSlugs,
  workspaceComingSoonExperimentationSlugs,
  workspaceComingSoonGuidelineSlugs,
  workspacePipesCollaborationSlugs,
  workspacePipesCustomerEngagementSlugs,
  workspacePipesGuidelineSlugs,
  workspacePipesSourceControlSlugs,
  type WorkspaceIntegrationSummary,
} from "@/lib/integrations/workspace-integrations";
import { JIRA_PIPES_SLUG } from "@/lib/jira/constants";
import { LINEAR_PIPES_SLUG } from "@/lib/linear/constants";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { gitlabServerConnectionPanelMessages } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel.messages";

import { integrationsPageContentMessages } from "./integrations-page-content.messages";
import { PipesConnectionPanel, usePipesStatus } from "./pipes-connection-panel";
import { useGitLabServerConnection } from "./use-gitlab-server-connection";
import { WorkspaceBitbucketConnectionPanel } from "./workspace-bitbucket-connection-panel";
import { WorkspaceBrazeConnectionPanel } from "./workspace-braze-connection-panel";
import { WorkspaceCustomerIoConnectionPanel } from "./workspace-customer-io-connection-panel";
import { WorkspaceEmailIntegrationRow } from "./workspace-email-integration-row";
import { WorkspaceGitHubIntegrationRow } from "./workspace-github-integration-row";
import { WorkspaceGitLabServerConnectionPanel } from "./workspace-gitlab-server-connection-panel";
import { WorkspaceGoogleDriveConnectionPanel } from "./workspace-google-drive-connection-panel";
import { WorkspaceHubspotConnectionPanel } from "./workspace-hubspot-connection-panel";
import { WorkspaceIntercomConnectionPanel } from "./workspace-intercom-connection-panel";
import { WorkspaceIterableConnectionPanel } from "./workspace-iterable-connection-panel";
import { WorkspaceLoopsConnectionPanel } from "./workspace-loops-connection-panel";
import { WorkspaceMailchimpConnectionPanel } from "./workspace-mailchimp-connection-panel";
import { WorkspaceSlackIntegrationRow } from "./workspace-slack-integration-row";

const ISSUE_TRACKER_SLUGS = [JIRA_PIPES_SLUG, LINEAR_PIPES_SLUG];

type AgentIntegrationsSectionProps = {
  organizationSlug: string;
  userCanManage: boolean;
};

function ComingSoonIntegrationRow({ integration }: { integration: WorkspaceIntegrationSummary }) {
  return (
    <IntegrationRow
      name={integration.name}
      description={integration.detail}
      icon={
        integration.logoSrc ? (
          <IntegrationLogo src={integration.logoSrc} />
        ) : integration.icon ? (
          <SimpleBrandIcon icon={integration.icon} colored />
        ) : null
      }
      action="coming-soon"
    />
  );
}

function PipesIntegrationList({
  organizationSlug,
  slugs,
  disabled,
  enabledSlugs = [],
  name,
  description,
}: {
  organizationSlug: string;
  slugs: readonly PipesProviderSlug[];
  disabled?: boolean;
  /** The providers this person may connect even when `disabled` is set. */
  enabledSlugs?: readonly PipesProviderSlug[];
  name?: string;
  description?: string;
}) {
  return (
    <>
      {slugs.map((slug) => (
        <PipesConnectionPanel
          key={slug}
          organizationSlug={organizationSlug}
          provider={slug}
          disabled={disabled && !enabledSlugs.includes(slug)}
          name={name}
          description={description}
        />
      ))}
    </>
  );
}

function useWorkspaceIntegrations(slugs: readonly string[]) {
  const intl = useIntl();

  return useMemo(() => resolveWorkspaceIntegrationsBySlugs(intl, slugs), [intl, slugs]);
}

export function SourceControlIntegrationsSection({
  organizationSlug,
  userCanManage,
  userIsAdmin,
}: AgentIntegrationsSectionProps & { userIsAdmin: boolean }) {
  const intl = useIntl();
  const gitlabServerConnection = useGitLabServerConnection(organizationSlug);
  // Only admins and localization managers can sign in, so the row is theirs. Unknown while
  // loading or after a failed load, so it stays out until the answer is no.
  const workspaceConnected =
    gitlabServerConnection.isSuccess && gitlabServerConnection.data !== null;
  const workspaceUnconnected =
    gitlabServerConnection.isSuccess && gitlabServerConnection.data === null;
  // Once the workspace connects GitLab (GitLab.com included) everything uses that token; the
  // sign-in row then stays only for someone whose own sign-in is stored, so they can remove it.
  const ownSignIn = usePipesStatus(
    organizationSlug,
    "gitlab",
    false,
    userIsAdmin && workspaceConnected,
  );
  const showGitLabComSignIn =
    userIsAdmin &&
    (workspaceUnconnected ||
      (workspaceConnected &&
        (ownSignIn.data?.connected === true || ownSignIn.data?.needsReauthorization === true)));

  return (
    <>
      <WorkspaceGitHubIntegrationRow
        organizationSlug={organizationSlug}
        userCanManage={userCanManage}
      />
      <WorkspaceGitLabServerConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      {showGitLabComSignIn ? (
        <PipesIntegrationList
          organizationSlug={organizationSlug}
          slugs={workspacePipesSourceControlSlugs}
          disabled={!userIsAdmin}
          name={intl.formatMessage(gitlabServerConnectionPanelMessages.gitlabComSignInName)}
          description={intl.formatMessage(
            workspaceConnected
              ? gitlabServerConnectionPanelMessages.gitlabComNotUsed
              : gitlabServerConnectionPanelMessages.gitlabComSignIn,
          )}
        />
      ) : null}
      <WorkspaceBitbucketConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
    </>
  );
}

export function CollaborationIntegrationsSection({
  organizationSlug,
  userCanManage,
  userIsAdmin,
  userCanSeeConnections,
  userCanConnectIssueTrackers,
}: AgentIntegrationsSectionProps & {
  userIsAdmin: boolean;
  /** Without it, only the issue trackers people connect with their own account show. */
  userCanSeeConnections: boolean;
  userCanConnectIssueTrackers: boolean;
}) {
  const comingSoonCollaborationAgents = useWorkspaceIntegrations(
    workspaceComingSoonCollaborationSlugs,
  );
  const issueTrackerSlugs = userCanConnectIssueTrackers ? ISSUE_TRACKER_SLUGS : [];

  if (!userCanSeeConnections) {
    return <PipesIntegrationList organizationSlug={organizationSlug} slugs={issueTrackerSlugs} />;
  }
  return (
    <>
      <WorkspaceSlackIntegrationRow
        organizationSlug={organizationSlug}
        userCanManage={userCanManage}
      />
      <WorkspaceEmailIntegrationRow
        organizationSlug={organizationSlug}
        userCanManage={userCanManage}
      />
      <PipesIntegrationList
        organizationSlug={organizationSlug}
        slugs={workspacePipesCollaborationSlugs}
        disabled={!userIsAdmin}
        enabledSlugs={issueTrackerSlugs}
      />
      {comingSoonCollaborationAgents.map((agent) => (
        <ComingSoonIntegrationRow key={agent.slug} integration={agent} />
      ))}
    </>
  );
}

export function GuidelineIntegrationsSection({
  organizationSlug,
  userIsAdmin,
}: {
  organizationSlug: string;
  userIsAdmin: boolean;
}) {
  const comingSoonGuidelineSources = useWorkspaceIntegrations(workspaceComingSoonGuidelineSlugs);

  return (
    <>
      <WorkspaceGoogleDriveConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <PipesIntegrationList
        organizationSlug={organizationSlug}
        slugs={workspacePipesGuidelineSlugs}
        disabled={!userIsAdmin}
      />
      {comingSoonGuidelineSources.map((source) => (
        <ComingSoonIntegrationRow key={source.slug} integration={source} />
      ))}
    </>
  );
}

export function CustomerEngagementIntegrationsSection({
  organizationSlug,
  userIsAdmin,
}: {
  organizationSlug: string;
  userIsAdmin: boolean;
}) {
  const comingSoonCustomerEngagementAgents = useWorkspaceIntegrations(
    workspaceComingSoonCustomerEngagementSlugs,
  );

  return (
    <>
      <WorkspaceIntercomConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <WorkspaceBrazeConnectionPanel organizationSlug={organizationSlug} disabled={!userIsAdmin} />
      <WorkspaceCustomerIoConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <WorkspaceIterableConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <WorkspaceLoopsConnectionPanel organizationSlug={organizationSlug} disabled={!userIsAdmin} />
      <WorkspaceHubspotConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <WorkspaceMailchimpConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
      />
      <PipesIntegrationList
        organizationSlug={organizationSlug}
        slugs={workspacePipesCustomerEngagementSlugs.filter(
          (slug) =>
            slug !== "intercom" &&
            slug !== "braze" &&
            slug !== "customer-io" &&
            slug !== "iterable" &&
            slug !== "loops" &&
            slug !== "hubspot" &&
            slug !== "mailchimp",
        )}
        disabled={!userIsAdmin}
      />
      {comingSoonCustomerEngagementAgents.map((agent) => (
        <ComingSoonIntegrationRow key={agent.slug} integration={agent} />
      ))}
    </>
  );
}

export function ExperimentationIntegrationsSection({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const comingSoonExperimentation = useWorkspaceIntegrations(
    workspaceComingSoonExperimentationSlugs,
  );

  return (
    <>
      <IntegrationRow
        name={intl.formatMessage(integrationsPageContentMessages.hyperlabName)}
        description={intl.formatMessage(integrationsPageContentMessages.hyperlabDetail)}
        icon={<BrandLogomark alt="" width={20} height={20} />}
        action="open"
        openLink={<OrgNavLink href={`/org/${organizationSlug}/hyperlab`} />}
      />
      {comingSoonExperimentation.map((integration) => (
        <ComingSoonIntegrationRow key={integration.slug} integration={integration} />
      ))}
    </>
  );
}
