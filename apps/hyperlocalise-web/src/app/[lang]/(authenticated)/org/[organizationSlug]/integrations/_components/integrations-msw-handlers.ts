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
import { delay, http, HttpResponse } from "msw";

import {
  integrationsAccountSyncsFixture,
  integrationsContentfulConnectionsFixture,
  integrationsCrowdinCredentialFixture,
  integrationsEmailAgentFixture,
  integrationsExternalTmsCredentialsFixture,
  integrationsGitHubInstallationFixture,
  integrationsGitHubRepositoriesFixture,
  integrationsProviderCredentialFixture,
  integrationsSlackAgentFixture,
} from "./integrations.fixture";

type IntegrationsSlackAgentFixture = typeof integrationsSlackAgentFixture;

type IntegrationsEmailAgentFixture = typeof integrationsEmailAgentFixture;

function disconnectedPipe(provider: string | readonly string[] | undefined) {
  return { provider, connected: false, needsReauthorization: false, apiKeyLast4: null };
}

function createIntegrationsGetHandlers({
  providerCredential = integrationsProviderCredentialFixture,
  providerCredentials = providerCredential ? [providerCredential] : [],
  externalTmsCredentials = integrationsExternalTmsCredentialsFixture,
  activeExternalTmsProviderCredential = integrationsCrowdinCredentialFixture,
  githubInstallation = integrationsGitHubInstallationFixture,
  githubRepositories = integrationsGitHubRepositoriesFixture,
  slackAgent = integrationsSlackAgentFixture,
  emailAgent = integrationsEmailAgentFixture,
  contentfulConnections = integrationsContentfulConnectionsFixture,
}: {
  providerCredential?: typeof integrationsProviderCredentialFixture | null;
  providerCredentials?: (typeof integrationsProviderCredentialFixture)[];
  externalTmsCredentials?: typeof integrationsExternalTmsCredentialsFixture;
  activeExternalTmsProviderCredential?: typeof integrationsCrowdinCredentialFixture | null;
  githubInstallation?: typeof integrationsGitHubInstallationFixture | null;
  githubRepositories?: typeof integrationsGitHubRepositoriesFixture;
  slackAgent?: IntegrationsSlackAgentFixture;
  emailAgent?: IntegrationsEmailAgentFixture;
  contentfulConnections?: typeof integrationsContentfulConnectionsFixture;
} = {}) {
  return [
    http.get("/api/orgs/:organizationSlug/account-syncs", () =>
      HttpResponse.json({ accountSyncs: integrationsAccountSyncsFixture }),
    ),
    http.get("/api/orgs/:organizationSlug/provider-credential", () =>
      HttpResponse.json({
        providerCredentials,
        providerCredential: providerCredentials[0] ?? null,
      }),
    ),
    http.get("/api/orgs/:organizationSlug/external-tms-provider-credential", () =>
      HttpResponse.json({
        externalTmsProviderCredentials: externalTmsCredentials,
        activeExternalTmsProviderCredential,
      }),
    ),
    http.get("/api/orgs/:organizationSlug/external-tms-provider-credential/saved", () =>
      HttpResponse.json({ providerKinds: [] }),
    ),
    http.get("/api/orgs/:organizationSlug/github-installation", () =>
      HttpResponse.json({ installation: githubInstallation }),
    ),
    http.get("/api/orgs/:organizationSlug/github-installation/repositories", () =>
      HttpResponse.json({ repositories: githubRepositories }),
    ),
    http.get("/api/orgs/:organizationSlug/agent-slack", () => HttpResponse.json({ slackAgent })),
    http.get("*/v1/orgs/:organizationSlug/agent-email", () => HttpResponse.json({ emailAgent })),
    http.get("/api/orgs/:organizationSlug/contentful-connections", () =>
      HttpResponse.json({ contentfulConnections }),
    ),
    http.get("*/v1/orgs/:organizationSlug/webflow-connections", () =>
      HttpResponse.json({ webflowConnections: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/storyblok-connections", () =>
      HttpResponse.json({ storyblokConnections: [] }),
    ),
    http.get("*/api/orgs/:organizationSlug/zendesk-connections", () =>
      HttpResponse.json({ zendeskConnections: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/sanity/projects", () =>
      HttpResponse.json({ projects: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/intercom/help-centers", () =>
      HttpResponse.json({
        restEndpoint: "us",
        helpCenters: [
          { id: "123", displayName: "Customer Support", defaultLocale: "en", locales: ["en"] },
        ],
      }),
    ),
    http.get("/api/orgs/:organizationSlug/canva-connections", () =>
      HttpResponse.json({ canvaConnections: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/figma-connections", () =>
      HttpResponse.json({ figmaConnections: [] }),
    ),
    http.get("/api/orgs/:organizationSlug/semrush-connections", () =>
      HttpResponse.json({ semrushConnections: [] }),
    ),
    http.get("/api/orgs/:organizationSlug/zernio-connections", () =>
      HttpResponse.json({ zernioConnections: [] }),
    ),
    http.get("/api/orgs/:organizationSlug/gitlab/projects", () =>
      HttpResponse.json({ projects: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/pipes/:provider/settings", ({ params }) =>
      HttpResponse.json({ settings: null, pipe: disconnectedPipe(params.provider) }),
    ),
    http.put(
      "*/v1/orgs/:organizationSlug/pipes/:provider/settings",
      async ({ params, request }) => {
        const { secret, ...settings } = (await request.json()) as {
          secret?: string;
          restEndpoint?: string;
          region?: string;
        };
        const apiKeyLast4 = secret?.slice(-4) ?? "abcd";
        return HttpResponse.json({
          settings: { ...settings, apiKeyLast4 },
          pipe: { ...disconnectedPipe(params.provider), connected: true, apiKeyLast4 },
        });
      },
    ),
    http.get("/api/orgs/:organizationSlug/gitlab/connection", () =>
      HttpResponse.json({ gitlabConnection: null }),
    ),
    http.get("/api/orgs/:organizationSlug/gitlab/connections", () =>
      HttpResponse.json({ gitlabConnections: [] }),
    ),
    http.get("*/v1/orgs/:organizationSlug/pipes/:provider", ({ params }) =>
      HttpResponse.json({
        pipe: {
          provider: params.provider,
          connected: params.provider === "intercom",
          needsReauthorization: false,
          apiKeyLast4: params.provider === "intercom" ? "abcd" : null,
        },
      }),
    ),
    http.get("*/v1/orgs/:organizationSlug/pipes/:provider/authorize-url", () =>
      HttpResponse.json({
        url: "https://api.workos.com/data-integrations/intercom/authorize-redirect",
      }),
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/pipes/:provider",
      () => new HttpResponse(null, { status: 204 }),
    ),
    http.get("/api/orgs/:organizationSlug/mcp-server-connections", () =>
      HttpResponse.json({ mcpServerConnections: [] }),
    ),
  ];
}

export const integrationsConnectedMswHandlers = createIntegrationsGetHandlers();

/** Crowdin was connected before the workspace's TMSs were turned off, until it is disconnected. */
export function createIntegrationsSavedTmsMswHandlers() {
  let providerKinds = ["crowdin"];
  return [
    http.get("/api/orgs/:organizationSlug/external-tms-provider-credential/saved", () =>
      HttpResponse.json({ providerKinds }),
    ),
    http.delete("/api/orgs/:organizationSlug/external-tms-provider-credential/crowdin", () => {
      providerKinds = [];
      return new HttpResponse(null, { status: 204 });
    }),
    ...integrationsConnectedMswHandlers,
  ];
}

const EXPIRED_PIPES = ["google-drive", "loops"];

/** Google Drive and Loops stopped accepting what was saved. The rest works. */
export const integrationsExpiredMswHandlers = [
  http.get("*/v1/orgs/:organizationSlug/pipes/:provider", ({ params }) =>
    HttpResponse.json({
      pipe: {
        ...disconnectedPipe(params.provider),
        connected: params.provider === "intercom" || params.provider === "notion",
        needsReauthorization: EXPIRED_PIPES.includes(String(params.provider)),
      },
    }),
  ),
  ...integrationsConnectedMswHandlers,
];

export const integrationsDisconnectedMswHandlers = createIntegrationsGetHandlers({
  providerCredential: null,
  providerCredentials: [],
  externalTmsCredentials: [],
  activeExternalTmsProviderCredential: null,
  githubInstallation: null,
  githubRepositories: [],
  slackAgent: {
    enabled: false,
    teamId: null,
    teamName: null,
  },
  emailAgent: {
    enabled: false,
    inboundEmailAddress: null,
  },
  contentfulConnections: [],
});

export const integrationsLoadingMswHandlers = [
  http.get("/api/orgs/:organizationSlug/provider-credential", async () => {
    await delay("infinite");
    return HttpResponse.json({ providerCredentials: [], providerCredential: null });
  }),
  http.get("/api/orgs/:organizationSlug/external-tms-provider-credential", async () => {
    await delay("infinite");
    return HttpResponse.json({
      externalTmsProviderCredentials: [],
      activeExternalTmsProviderCredential: null,
    });
  }),
  http.get("/api/orgs/:organizationSlug/github-installation", async () => {
    await delay("infinite");
    return HttpResponse.json({ installation: null });
  }),
  http.get("/api/orgs/:organizationSlug/github-installation/repositories", async () => {
    await delay("infinite");
    return HttpResponse.json({ repositories: [] });
  }),
  http.get("/api/orgs/:organizationSlug/agent-slack", async () => {
    await delay("infinite");
    return HttpResponse.json({
      slackAgent: {
        enabled: false,
        teamId: null,
        teamName: null,
      },
    });
  }),
  http.get("*/v1/orgs/:organizationSlug/agent-email", async () => {
    await delay("infinite");
    return HttpResponse.json({
      emailAgent: {
        enabled: false,
        inboundEmailAddress: null,
      },
    });
  }),
  http.get("/api/orgs/:organizationSlug/contentful-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ contentfulConnections: [] });
  }),
  http.get("*/v1/orgs/:organizationSlug/webflow-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ webflowConnections: [] });
  }),
  http.get("*/v1/orgs/:organizationSlug/storyblok-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ storyblokConnections: [] });
  }),
  http.get("*/api/orgs/:organizationSlug/zendesk-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ zendeskConnections: [] });
  }),
  http.get("/api/orgs/:organizationSlug/canva-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ canvaConnections: [] });
  }),
  http.get("*/v1/orgs/:organizationSlug/figma-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ figmaConnections: [] });
  }),
  http.get("/api/orgs/:organizationSlug/semrush-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ semrushConnections: [] });
  }),
  http.get("/api/orgs/:organizationSlug/zernio-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ zernioConnections: [] });
  }),
  http.get("/api/orgs/:organizationSlug/gitlab/projects", async () => {
    await delay("infinite");
    return HttpResponse.json({ projects: [] });
  }),
  http.get("/api/orgs/:organizationSlug/gitlab/connection", async () => {
    await delay("infinite");
    return HttpResponse.json({ gitlabConnection: null });
  }),
  http.get("/api/orgs/:organizationSlug/gitlab/connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ gitlabConnections: [] });
  }),
  http.get("*/v1/orgs/:organizationSlug/pipes/:provider/settings", async ({ params }) => {
    await delay("infinite");
    return HttpResponse.json({ settings: null, pipe: disconnectedPipe(params.provider) });
  }),
  http.get("*/v1/orgs/:organizationSlug/pipes/:provider", async () => {
    await delay("infinite");
    return HttpResponse.json({
      pipe: {
        provider: "ahrefs",
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      },
    });
  }),
  http.get("/api/orgs/:organizationSlug/mcp-server-connections", async () => {
    await delay("infinite");
    return HttpResponse.json({ mcpServerConnections: [] });
  }),
];
