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
import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** An agent the signed-in person connected to a workspace through MCP. */
export type ConnectedAgentSummary = {
  id: string;
  /** What the agent calls itself. Nobody has checked it. */
  name: string | null;
  /** Where the agent signed in from. */
  host: string | null;
  connectedAt: string;
  /** When it last refreshed its sign-in. Null until it first does. */
  lastUsedAt: string | null;
};

export class GoSvcConnectedAgentApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** The person's own agents in this workspace, newest first. */
  async list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    const { connectedAgents } = await this.request.json<{
      connectedAgents: ConnectedAgentSummary[];
    }>(orgPath(organizationSlug, "connected-agents"), options);
    return connectedAgents;
  }

  /** Ends the agent's sign-in at once. */
  disconnect(organizationSlug: string, agentId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "connected-agents", agentId), {
      method: "DELETE",
      ...options,
    });
  }
}
