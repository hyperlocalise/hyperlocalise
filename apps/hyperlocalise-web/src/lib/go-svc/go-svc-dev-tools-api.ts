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

/** A project in a Jira site. The connected account can have several sites. */
export type JiraProjectOption = {
  siteId: string;
  siteName: string;
  id: string;
  key: string;
  name: string;
};

/** An issue in Linear or Jira. */
export type TrackerIssue = { identifier: string; url: string };

/** An issue a workflow step creates, with the account of the person who set up the step. */
export type WorkflowIssueBody = {
  organizationId: string;
  workosUserId: string;
  /** A Linear team or a Jira project, as the step stores it. */
  destination: string;
  title: string;
  description: string;
  priority: string;
};

/** The issue of a query. `alreadySent`: it had one before, so no new one was made. */
export type QueryIssue = { issue: TrackerIssue; alreadySent: boolean };

export type QaFindingIssues = {
  issues: Array<TrackerIssue & { findingId: string }>;
  /** Findings that had an issue before, so nothing new was made for them. */
  alreadySent?: Array<TrackerIssue & { findingId: string }>;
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
    return this.request.json<QaFindingIssues>(
      orgPath(organizationSlug, "linear", "qa-finding-issues"),
      { method: "POST", body },
    );
  }

  /** Files a query in Linear. A query that has an issue keeps it, and that one comes back. */
  createLinearQueryIssue(
    organizationSlug: string,
    body: { teamId: string; projectId: string; queryId: string },
  ) {
    return this.request.json<QueryIssue>(orgPath(organizationSlug, "linear", "query-issues"), {
      method: "POST",
      body,
    });
  }

  /** Files a UX audit's problem in Linear. A problem that has an issue keeps it. */
  createLinearUxProblemIssue(
    organizationSlug: string,
    body: { teamId: string; problemId: string },
  ) {
    return this.request.json<QueryIssue>(orgPath(organizationSlug, "linear", "ux-problem-issues"), {
      method: "POST",
      body,
    });
  }

  listJiraProjects(organizationSlug: string) {
    return this.request.json<{ projects: JiraProjectOption[] }>(
      orgPath(organizationSlug, "jira", "projects"),
    );
  }

  createJiraQaFindingIssues(
    organizationSlug: string,
    body: { siteId: string; jiraProjectId: string; findingIds: string[] },
  ) {
    return this.request.json<QaFindingIssues>(
      orgPath(organizationSlug, "jira", "qa-finding-issues"),
      { method: "POST", body },
    );
  }

  /** Files a query in Jira. A query that has an issue keeps it, and that one comes back. */
  createJiraQueryIssue(
    organizationSlug: string,
    body: { siteId: string; jiraProjectId: string; projectId: string; queryId: string },
  ) {
    return this.request.json<QueryIssue>(orgPath(organizationSlug, "jira", "query-issues"), {
      method: "POST",
      body,
    });
  }

  /** Files a UX audit's problem in Jira. A problem that has an issue keeps it. */
  createJiraUxProblemIssue(
    organizationSlug: string,
    body: { siteId: string; jiraProjectId: string; problemId: string },
  ) {
    return this.request.json<QueryIssue>(orgPath(organizationSlug, "jira", "ux-problem-issues"), {
      method: "POST",
      body,
    });
  }

  /** Server only: a workflow runs without a session, so this takes the service token. */
  createWorkflowIssue(
    tracker: "linear" | "jira",
    body: WorkflowIssueBody,
    options: { signal?: AbortSignal } = {},
  ) {
    return this.request.json<{ issue: TrackerIssue }>(
      `/internal/issue-trackers/${encodeURIComponent(tracker)}/issues`,
      { method: "POST", body, signal: options.signal },
    );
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
