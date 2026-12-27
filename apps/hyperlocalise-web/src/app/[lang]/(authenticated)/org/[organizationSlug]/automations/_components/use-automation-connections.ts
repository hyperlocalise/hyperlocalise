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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { useActiveTmsProvider } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-active-tms-provider";
import { useTmsLiveProjects } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-live-projects";
import type { ApiProject } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/_components/project-list";
import type { WorkspaceAutomationSkillConnections } from "@/lib/agents/workspace-automation-skills";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { selectableAutomationRepositories } from "@/lib/agents/workspace-automation-view-model";
import { createApiClient } from "@/lib/api-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AHREFS_PIPES_SLUG } from "@/lib/ahrefs/constants";
import { BRAZE_PIPES_SLUG } from "@/lib/braze/constants";
import { CUSTOMER_IO_PIPES_SLUG } from "@/lib/customer-io/constants";
import { GITLAB_PIPES_SLUG } from "@/lib/gitlab/constants";
import { GOOGLE_DRIVE_PIPES_SLUG } from "@/lib/google-drive/constants";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { INTERCOM_PIPES_SLUG } from "@/lib/intercom/constants";
import { ITERABLE_PIPES_SLUG } from "@/lib/iterable/constants";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";
import { NOTION_PIPES_SLUG } from "@/lib/notion/constants";
import { SANITY_PIPES_SLUG } from "@/lib/sanity/constants";
import type { ContentfulConnectionOption } from "@/packages/automations/choosing-triggers/contentful-content-types";
import type { GithubRepositoryOption } from "@/packages/automations/choosing-triggers/github-repository";
import type {
  AutomationConnections,
  BitbucketRepositoryOption,
  GitlabProjectOption,
  McpServerConnectionOption,
  ProjectOption,
  SemrushConnectionOption,
  ZernioConnectionOption,
} from "@/packages/automations/setting-up-automations/automation-connections";
import type { AutomationToolId } from "@/packages/automations/setting-up-automations/automation-tool";
import { isCrowdinAutomationConnected } from "@/packages/automations/setting-up-automations/crowdin-projects";

import { useGitLabServerConnection } from "../../integrations/_components/use-gitlab-server-connection";

const api = createApiClient();

function toCrowdinProjectOption(project: ApiProject): ProjectOption {
  return {
    id: project.id,
    name: project.name,
    source: project.source,
    externalProviderKind: project.externalProviderKind,
    sourceLocale: project.sourceLocale ?? null,
    targetLocales: project.targetLocales ?? [],
  };
}

/** Loads what the workspace has connected, which an automation can use. */
export function useAutomationConnections(
  organizationSlug: string,
  form: Pick<WorkspaceAutomationFormState, "emailProvider" | "githubInstallationRepositoryId">,
) {
  const { client: goSvcClient, loading: accessTokenLoading } = useGoSvcClient();

  const projectsQuery = useQuery({
    queryKey: ["projects", organizationSlug],
    queryFn: async () => {
      const body = await goSvcClient.project.list(organizationSlug);
      return body.projects;
    },
  });

  const githubInstallationQuery = useQuery({
    queryKey: ["github-installation", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["github-installation"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load GitHub installation");
      }
      const body = await response.json();
      return body.installation as { githubInstallationId: string } | null;
    },
  });

  const externalTmsEnabled = useExternalTmsEnabled();
  const githubConnected = Boolean(githubInstallationQuery.data);
  const tmsProviderQuery = useActiveTmsProvider(organizationSlug);
  const crowdinConnected = isCrowdinAutomationConnected(tmsProviderQuery.data?.providerKind);
  const tmsLiveProjectsQuery = useTmsLiveProjects(organizationSlug, {
    enabled: crowdinConnected,
  });

  const repositoriesQuery = useQuery({
    queryKey: ["github-installation-repositories", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"][
        "github-installation"
      ].repositories.$get({
        param: { organizationSlug },
        query: {},
      });
      if (!response.ok) {
        throw new Error("Couldn't load GitHub repositories");
      }
      const body = await response.json();
      return body.repositories as GithubRepositoryOption[];
    },
    enabled: githubConnected,
  });

  const slackQuery = useQuery({
    queryKey: ["slack-agent", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["agent-slack"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load Slack settings");
      }
      const body = await response.json();
      return body.slackAgent;
    },
  });

  const resendPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, "resend"],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, "resend");
        return pipe;
      } catch {
        throw new Error("Couldn't load Resend connection");
      }
    },
  });

  const sendgridPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, "sendgrid"],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, "sendgrid");
        return pipe;
      } catch {
        throw new Error("Couldn't load SendGrid connection");
      }
    },
  });

  const contentfulConnectionsQuery = useQuery({
    queryKey: ["contentful-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["contentful-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load Contentful connections");
      }
      const body = await response.json();
      return body.contentfulConnections as ContentfulConnectionOption[];
    },
  });

  const webflowConnectionsQuery = useQuery({
    queryKey: ["webflow-connections", organizationSlug],
    enabled: !accessTokenLoading,
    queryFn: async () => {
      const body = await goSvcClient.cms.listWebflowConnections(organizationSlug);
      return body.webflowConnections;
    },
  });

  const storyblokConnectionsQuery = useQuery({
    queryKey: ["storyblok-connections", organizationSlug],
    enabled: !accessTokenLoading,
    queryFn: async () => {
      const body = await goSvcClient.cms.listStoryblokConnections(organizationSlug);
      return body.storyblokConnections;
    },
  });

  const zendeskConnectionsQuery = useQuery({
    queryKey: ["zendesk-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["zendesk-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load Zendesk connections");
      }
      const body = await response.json();
      return body.zendeskConnections;
    },
  });

  const mcpServerConnectionsQuery = useQuery({
    queryKey: ["mcp-server-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["mcp-server-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load MCP server connections");
      }
      const body = await response.json();
      return body.mcpServerConnections as McpServerConnectionOption[];
    },
  });

  const semrushConnectionsQuery = useQuery({
    queryKey: ["semrush-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["semrush-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load Semrush connections");
      }
      const body = await response.json();
      return body.semrushConnections as SemrushConnectionOption[];
    },
  });

  const zernioConnectionsQuery = useQuery({
    queryKey: ["zernio-connections", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["zernio-connections"].$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load Zernio connections");
      }
      const body = await response.json();
      return body.zernioConnections as ZernioConnectionOption[];
    },
  });

  const brazePipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, BRAZE_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, BRAZE_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Braze connection");
      }
    },
  });

  const customerIoPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, CUSTOMER_IO_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, CUSTOMER_IO_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Customer.io connection");
      }
    },
  });

  const iterablePipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, ITERABLE_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, ITERABLE_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Iterable connection");
      }
    },
  });

  const loopsPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, LOOPS_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, LOOPS_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Loops connection");
      }
    },
  });

  const hubspotPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, HUBSPOT_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, HUBSPOT_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load HubSpot connection");
      }
    },
  });

  const mailchimpPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, MAILCHIMP_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, MAILCHIMP_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Mailchimp connection");
      }
    },
  });

  const intercomPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, INTERCOM_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, INTERCOM_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Intercom connection");
      }
    },
  });

  const sanityPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, SANITY_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, SANITY_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Sanity connection");
      }
    },
  });

  const googleDrivePipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, GOOGLE_DRIVE_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, GOOGLE_DRIVE_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Google Drive connection");
      }
    },
  });

  const notionPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, NOTION_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, NOTION_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Notion connection");
      }
    },
  });

  const ahrefsPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, AHREFS_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, AHREFS_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load Ahrefs connection");
      }
    },
  });

  const gitlabPipesQuery = useQuery({
    queryKey: ["pipes", organizationSlug, GITLAB_PIPES_SLUG],
    queryFn: async () => {
      try {
        const { pipe } = await goSvcClient.pipes.get(organizationSlug, GITLAB_PIPES_SLUG);
        return pipe;
      } catch {
        throw new Error("Couldn't load GitLab connection");
      }
    },
  });

  const gitlabServerConnectionQuery = useGitLabServerConnection(organizationSlug);
  const gitlabProjectsQuery = useQuery({
    queryKey: ["gitlab-projects", organizationSlug],
    queryFn: async () => {
      const response = await api.api.orgs[":organizationSlug"].gitlab.projects.$get({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw new Error("Couldn't load GitLab projects");
      }
      const body = await response.json();
      return body.projects as GitlabProjectOption[];
    },
  });

  const bitbucketRepositoriesQuery = useQuery({
    queryKey: ["bitbucket-repositories", organizationSlug],
    enabled: !accessTokenLoading,
    queryFn: async () => {
      return goSvcClient.devTools.listBitbucketRepositories(organizationSlug);
    },
  });

  const repositories = useMemo(
    () =>
      selectableAutomationRepositories(
        repositoriesQuery.data ?? [],
        form.githubInstallationRepositoryId,
      ),
    [form.githubInstallationRepositoryId, repositoriesQuery.data],
  );
  const slackConnected = Boolean(slackQuery.data?.enabled);
  const emailProviderConnected =
    form.emailProvider === "sendgrid"
      ? Boolean(sendgridPipesQuery.data?.connected)
      : Boolean(resendPipesQuery.data?.connected);
  const emailConnected =
    Boolean(resendPipesQuery.data?.connected) || Boolean(sendgridPipesQuery.data?.connected);
  const contentfulConnections = contentfulConnectionsQuery.data ?? [];
  const contentfulConnected = contentfulConnections.length > 0;
  const webflowConnections = webflowConnectionsQuery.data ?? [];
  const webflowConnected = webflowConnections.length > 0;
  const storyblokConnections = storyblokConnectionsQuery.data ?? [];
  const storyblokConnected = storyblokConnections.length > 0;
  const zendeskConnections = zendeskConnectionsQuery.data ?? [];
  const zendeskConnected = zendeskConnections.length > 0;
  const notionConnected = Boolean(notionPipesQuery.data?.connected);
  const mcpServerConnections = mcpServerConnectionsQuery.data ?? [];
  const semrushConnections = semrushConnectionsQuery.data ?? [];
  const zernioConnections = zernioConnectionsQuery.data ?? [];
  const ahrefsConnected = Boolean(ahrefsPipesQuery.data?.connected);
  const intercomConnected = Boolean(intercomPipesQuery.data?.connected);
  const sanityConnected = Boolean(sanityPipesQuery.data?.connected);
  const googleDriveConnected = Boolean(googleDrivePipesQuery.data?.connected);
  const brazeConnected = Boolean(brazePipesQuery.data?.connected);
  const customerIoConnected = Boolean(customerIoPipesQuery.data?.connected);
  const iterableConnected = Boolean(iterablePipesQuery.data?.connected);
  const loopsConnected = Boolean(loopsPipesQuery.data?.connected);
  const hubspotConnected = Boolean(hubspotPipesQuery.data?.connected);
  const mailchimpConnected = Boolean(mailchimpPipesQuery.data?.connected);
  const gitlabConnected =
    Boolean(gitlabPipesQuery.data?.connected) || Boolean(gitlabServerConnectionQuery.data);
  const gitlabProjects = gitlabProjectsQuery.data ?? [];
  const gitlabProjectsFailed = gitlabProjectsQuery.isError;
  const bitbucketConnected = Boolean(bitbucketRepositoriesQuery.data?.connected);
  const bitbucketRepositories: BitbucketRepositoryOption[] =
    bitbucketRepositoriesQuery.data?.repositories ?? [];
  const bitbucketRepositoriesFailed = bitbucketRepositoriesQuery.isError;
  const crowdinLiveProjects = (tmsLiveProjectsQuery.data ?? []).map(toCrowdinProjectOption);
  // Undefined while a status is loading or failed to load, so only a known gap greys a skill out.
  const skillConnections: WorkspaceAutomationSkillConnections = {
    github: githubInstallationQuery.isSuccess ? githubConnected : undefined,
    crowdin: tmsProviderQuery.isSuccess ? crowdinConnected : undefined,
    contentful: contentfulConnectionsQuery.isSuccess ? contentfulConnected : undefined,
    intercom: intercomPipesQuery.isSuccess ? intercomConnected : undefined,
    sanity: sanityPipesQuery.isSuccess ? sanityConnected : undefined,
    webflow: webflowConnectionsQuery.isSuccess ? webflowConnected : undefined,
    storyblok: storyblokConnectionsQuery.isSuccess ? storyblokConnected : undefined,
    zendesk: zendeskConnectionsQuery.isSuccess ? zendeskConnected : undefined,
    notion: notionPipesQuery.isSuccess ? notionConnected : undefined,
    google_drive: googleDrivePipesQuery.isSuccess ? googleDriveConnected : undefined,
    braze: brazePipesQuery.isSuccess ? brazeConnected : undefined,
    customer_io: customerIoPipesQuery.isSuccess ? customerIoConnected : undefined,
    iterable: iterablePipesQuery.isSuccess ? iterableConnected : undefined,
    loops: loopsPipesQuery.isSuccess ? loopsConnected : undefined,
    hubspot: hubspotPipesQuery.isSuccess ? hubspotConnected : undefined,
    mailchimp: mailchimpPipesQuery.isSuccess ? mailchimpConnected : undefined,
    slack: slackQuery.isSuccess ? slackConnected : undefined,
    email: emailConnected
      ? true
      : resendPipesQuery.isSuccess && sendgridPipesQuery.isSuccess
        ? false
        : undefined,
  };
  const unknownTools: AutomationToolId[] = [
    ...(gitlabPipesQuery.isSuccess || gitlabConnected ? [] : ["gitlab" as const]),
    ...(bitbucketRepositoriesQuery.isPending ? ["bitbucket" as const] : []),
    ...(ahrefsPipesQuery.isSuccess ? [] : ["ahrefs" as const]),
    ...(mcpServerConnectionsQuery.isSuccess ? [] : ["mcp" as const]),
    ...(semrushConnectionsQuery.isSuccess ? [] : ["semrush" as const]),
    ...(zernioConnectionsQuery.isSuccess ? [] : ["zernio" as const]),
  ];
  const hiddenTools: AutomationToolId[] = externalTmsEnabled ? [] : ["crowdin"];
  // The assistant waits for these before its first turn, so it knows what is connected.
  const skillConnectionsSettled =
    !projectsQuery.isPending &&
    !githubInstallationQuery.isPending &&
    !(githubConnected && repositoriesQuery.isPending) &&
    !tmsProviderQuery.isPending &&
    !(crowdinConnected && tmsLiveProjectsQuery.isPending) &&
    !contentfulConnectionsQuery.isPending &&
    !slackQuery.isPending &&
    !resendPipesQuery.isPending &&
    !sendgridPipesQuery.isPending &&
    !intercomPipesQuery.isPending &&
    !sanityPipesQuery.isPending &&
    !webflowConnectionsQuery.isPending &&
    !storyblokConnectionsQuery.isPending &&
    !zendeskConnectionsQuery.isPending &&
    !notionPipesQuery.isPending &&
    !brazePipesQuery.isPending &&
    !customerIoPipesQuery.isPending &&
    !iterablePipesQuery.isPending &&
    !loopsPipesQuery.isPending &&
    !hubspotPipesQuery.isPending;

  const connections = {
    projects: projectsQuery.data ?? [],
    projectsLoading: projectsQuery.isLoading,
    projectsFailed: projectsQuery.isError,
    repositories,
    gitlabProjects,
    gitlabProjectsFailed,
    bitbucketRepositories,
    bitbucketRepositoriesFailed,
    crowdinLiveProjects,
    contentfulConnections,
    webflowConnections,
    storyblokConnections,
    zendeskConnections,
    mcpServerConnections,
    semrushConnections,
    zernioConnections,
    githubConnected,
    gitlabConnected,
    bitbucketConnected,
    crowdinConnected,
    slackConnected,
    emailConnected,
    emailProviderConnected,
    ahrefsConnected,
    intercomConnected,
    googleDriveConnected,
    sanityConnected,
    webflowConnected,
    storyblokConnected,
    zendeskConnected,
    notionConnected,
    brazeConnected,
    customerIoConnected,
    iterableConnected,
    loopsConnected,
    hubspotConnected,
    mailchimpConnected,
    skillConnections,
    unknownTools,
    hiddenTools,
  } satisfies AutomationConnections;
  return { connections, skillConnectionsSettled };
}
