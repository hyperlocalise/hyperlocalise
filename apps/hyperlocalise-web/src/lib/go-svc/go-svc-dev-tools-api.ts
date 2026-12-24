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

import type { FigmaConnectionSummary } from "@/lib/figma/types";

import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** The workspace's shared Bitbucket connection, as Integrations shows it. */
export type BitbucketConnection = {
  connected: boolean;
  /** Bitbucket must be connected again: the sign-in lapsed, or the admin who connected it left. */
  needsReconnect: boolean;
  /** The admin who connected it has left the workspace. */
  connectorLeft: boolean;
  accountName: string | null;
};

export type BitbucketRepositoryOption = {
  uuid: string;
  /** `workspace/repo-slug`. */
  fullName: string;
  mainBranch: string | null;
};

export type BitbucketRepositories = {
  connected: boolean;
  repositories: BitbucketRepositoryOption[];
};

export type LinearTeamOption = { id: string; key: string; name: string };

export type LinearQaFindingIssues = {
  issues: Array<{ findingId: string; identifier: string; url: string }>;
  /** Findings that had an issue before, so Linear got nothing new for them. */
  alreadySent?: Array<{ findingId: string; identifier: string; url: string }>;
  failedCount: number;
  skippedCount: number;
};

/** The connection token is only ever shown in the answer that made it. */
export type FigmaConnectionSecret = {
  figmaConnection: FigmaConnectionSummary;
  connectionToken: string;
};

export type EmailAgentState = {
  enabled: boolean;
  inboundEmailAddress: string | null;
};

/** Bitbucket, Linear, Figma and the email agent (`apps/go-svc/integrations-dev-tools.go`). */
export class GoSvcDevToolsApi {
  constructor(private readonly request: GoSvcRequest) {}

  getBitbucketConnection(organizationSlug: string) {
    return this.request.json<{ bitbucketConnection: BitbucketConnection }>(
      orgPath(organizationSlug, "bitbucket", "connection"),
    );
  }

  bitbucketAuthorizeUrl(organizationSlug: string) {
    return this.request.json<{ url: string }>(
      orgPath(organizationSlug, "bitbucket", "connection", "authorize-url"),
    );
  }

  disconnectBitbucket(organizationSlug: string) {
    return this.request.empty(orgPath(organizationSlug, "bitbucket", "connection"), {
      method: "DELETE",
    });
  }

  listBitbucketRepositories(organizationSlug: string) {
    return this.request.json<BitbucketRepositories>(
      orgPath(organizationSlug, "bitbucket", "repositories"),
    );
  }

  listLinearTeams(organizationSlug: string) {
    return this.request.json<{ teams: LinearTeamOption[] }>(
      orgPath(organizationSlug, "linear", "teams"),
    );
  }

  createLinearQaFindingIssues(
    organizationSlug: string,
    body: { teamId: string; findingIds: string[] },
  ) {
    return this.request.json<LinearQaFindingIssues>(
      orgPath(organizationSlug, "linear", "qa-finding-issues"),
      { method: "POST", body },
    );
  }

  /** Files a query in Linear. A query that has an issue keeps it, and that one comes back. */
  createLinearQueryIssue(
    organizationSlug: string,
    body: { teamId: string; projectId: string; queryId: string },
  ) {
    return this.request.json<{
      issue: { identifier: string; url: string };
      alreadySent: boolean;
    }>(orgPath(organizationSlug, "linear", "query-issues"), { method: "POST", body });
  }

  listFigmaConnections(organizationSlug: string) {
    return this.request.json<{ figmaConnections: FigmaConnectionSummary[] }>(
      orgPath(organizationSlug, "figma-connections"),
    );
  }

  createFigmaConnection(
    organizationSlug: string,
    body: { displayName: string; apiKeyId: string; enabled?: boolean },
  ) {
    return this.request.json<FigmaConnectionSecret>(
      orgPath(organizationSlug, "figma-connections"),
      { method: "POST", body },
    );
  }

  deleteFigmaConnection(organizationSlug: string, connectionId: string) {
    return this.request.empty(orgPath(organizationSlug, "figma-connections", connectionId), {
      method: "DELETE",
    });
  }

  regenerateFigmaConnectionToken(organizationSlug: string, connectionId: string) {
    return this.request.json<FigmaConnectionSecret>(
      orgPath(organizationSlug, "figma-connections", connectionId, "regenerate-token"),
      { method: "POST" },
    );
  }

  getEmailAgent(organizationSlug: string) {
    return this.request.json<{ emailAgent: EmailAgentState }>(
      orgPath(organizationSlug, "agent-email"),
    );
  }

  updateEmailAgent(organizationSlug: string, body: { enabled: boolean }) {
    return this.request.json<{ emailAgent: EmailAgentState }>(
      orgPath(organizationSlug, "agent-email"),
      { method: "PATCH", body },
    );
  }
}
