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
import { hc } from "hono/client";

import type {
  AuthRpcAppType,
  OrgAgentsRpcAppType,
  OrgInboxRpcAppType,
  OrgIntegrationsRpcAppType,
  OrgKnowledgeRpcAppType,
  OrgProjectsRpcAppType,
  OrgTmsRpcAppType,
  OrgWorkspaceRpcAppType,
  V1RpcAppType,
} from "@/api/rpc-apps";

/**
 * Copy named paths off a Hono RPC proxy. Spreading the proxy itself yields an
 * empty object because the client is a `get`-trap Proxy, not an enumerable map.
 */
function pickClientPaths<T extends object, const K extends readonly (keyof T)[]>(
  client: T,
  keys: K,
): Pick<T, K[number]> {
  const result = {} as Pick<T, K[number]>;
  for (const key of keys) {
    result[key] = client[key];
  }
  return result;
}

function apiOrigin() {
  return typeof window !== "undefined" ? window.location.origin : "";
}

function createOrgSlugClient(origin: string) {
  const inbox = hc<OrgInboxRpcAppType>(origin).api.orgs[":organizationSlug"];
  const knowledge = hc<OrgKnowledgeRpcAppType>(origin).api.orgs[":organizationSlug"];
  const projects = hc<OrgProjectsRpcAppType>(origin).api.orgs[":organizationSlug"];
  const tms = hc<OrgTmsRpcAppType>(origin).api.orgs[":organizationSlug"];
  const integrations = hc<OrgIntegrationsRpcAppType>(origin).api.orgs[":organizationSlug"];
  const agents = hc<OrgAgentsRpcAppType>(origin).api.orgs[":organizationSlug"];
  const workspace = hc<OrgWorkspaceRpcAppType>(origin).api.orgs[":organizationSlug"];

  return {
    ...pickClientPaths(inbox, ["conversations", "workflow-approvals"]),
    ...pickClientPaths(knowledge, ["glossaries", "knowledge-memory", "translation-memories"]),
    ...pickClientPaths(projects, [
      "projects",
      "jobs",
      "files",
      "automations",
      "visual-workflows",
      "visual-workflow-slack-channels",
      "visual-workflow-batches",
      "visual-workflow-scope",
      "language-groups",
    ]),
    ...pickClientPaths(tms, [
      "external-tms-provider-credential",
      "tms-provider",
      "tms-agent-automation",
      "tms-dashboard-summary",
      "provider-credential",
    ]),
    ...pickClientPaths(integrations, [
      "contentful-connections",
      "webflow-connections",
      "storyblok-connections",
      "mcp-server-connections",
      "semrush-connections",
      "zernio-connections",
      "ahrefs-connections",
      "pipes",
      "braze",
      "loops",
      "customer-io",
      "hubspot",
      "mailchimp",
      "linear",
      "iterable",
      "intercom-connections",
      "canva-connections",
      "figma-connections",
      "sanity-connections",
      "google-drive",
    ]),
    ...pickClientPaths(agents, [
      "agent-email",
      "agent-slack",
      "slack-connect",
      "github-installation",
      "gitlab",
      "bitbucket",
      "intercom",
      "sanity",
    ]),
    ...pickClientPaths(workspace, ["webhook-endpoints", "cdn-destinations", "sample-workspace"]),
  };
}

export function createApiClient() {
  const origin = apiOrigin();

  return {
    api: {
      orgs: {
        ":organizationSlug": createOrgSlugClient(origin),
      },
      v1: hc<V1RpcAppType>(origin).api.v1,
      auth: hc<AuthRpcAppType>(origin).api.auth,
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
