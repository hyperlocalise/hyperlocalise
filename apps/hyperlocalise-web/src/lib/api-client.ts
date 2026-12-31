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
  OrgProjectsRpcAppType,
  OrgTmsRpcAppType,
  OrgWorkspaceRpcAppType,
  V1RpcAppType,
} from "@/api/rpc-apps";
import { watchedFetch } from "@/lib/connection/watched-fetch";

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
  const inbox = hc<OrgInboxRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[
    ":organizationSlug"
  ];
  const projects = hc<OrgProjectsRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[
    ":organizationSlug"
  ];
  const tms = hc<OrgTmsRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[":organizationSlug"];
  const integrations = hc<OrgIntegrationsRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[
    ":organizationSlug"
  ];
  const agents = hc<OrgAgentsRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[
    ":organizationSlug"
  ];
  const workspace = hc<OrgWorkspaceRpcAppType>(origin, { fetch: watchedFetch }).api.orgs[
    ":organizationSlug"
  ];

  return {
    ...pickClientPaths(inbox, ["conversations", "workflow-approvals"]),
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
      "ai-action-costs",
    ]),
    ...pickClientPaths(tms, [
      "external-tms-provider-credential",
      "tms-provider",
      "tms-dashboard-summary",
      "provider-credential",
    ]),
    ...pickClientPaths(integrations, [
      "contentful-connections",
      "zendesk-connections",
      "account-syncs",
      "mcp-server-connections",
      "semrush-connections",
      "zernio-connections",
      "canva-connections",
    ]),
    ...pickClientPaths(agents, [
      "agent-slack",
      "slack-connect",
      "slack-direct-messages",
      "github-installation",
      "gitlab",
    ]),
    ...pickClientPaths(workspace, ["webhook-endpoints", "notification-emails", "sample-workspace"]),
  };
}

export function createApiClient() {
  const origin = apiOrigin();

  return {
    api: {
      orgs: {
        ":organizationSlug": createOrgSlugClient(origin),
      },
      v1: hc<V1RpcAppType>(origin, { fetch: watchedFetch }).api.v1,
      auth: hc<AuthRpcAppType>(origin, { fetch: watchedFetch }).api.auth,
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
