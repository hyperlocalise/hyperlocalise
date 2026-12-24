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
import type { db } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { RepositoryAgentBitbucketContext } from "@/lib/agent-contracts/bitbucket-repository-task";
import type { RepositoryAgentGitLabContext } from "@/lib/agent-contracts/gitlab-repository-task";
import type {
  RepositoryAgentActor,
  RepositoryAgentGitHubContext,
  RepositoryAgentTaskSource,
  RepositoryAgentWorkMode,
} from "@/lib/agent-contracts/repository-task";

export type AgentTodoItem = {
  id: string;
  content: string;
  status: "todo" | "in-progress" | "completed";
};

export type AgentSessionState = {
  todos: AgentTodoItem[];
};

export type ToolProgressUpdate = {
  toolCallId: string;
  message: string;
};

export type ToolProgressEmitter = (update: ToolProgressUpdate) => void;

export function ensureAgentSession(ctx: { agentSession?: AgentSessionState }): AgentSessionState {
  if (!ctx.agentSession) {
    ctx.agentSession = { todos: [] };
  }
  return ctx.agentSession;
}

/**
 * Request-scoped context passed to every chat tool.
 *
 * Tools use this object to scope database queries and side effects
 * to the current organization, conversation, and project.
 */
export type ToolContext = {
  conversationId: string;
  workflowRunId?: string | null;
  organizationId: string;
  /** Hyperlocalise user id for team-scoped project and asset access. */
  localUserId: string;
  membershipRole: OrganizationMembershipRole;
  projectId: string | null;
  /**
   * Also opens projects shared with the person, not only those of their teams. Set it only where
   * the caller checks what the share allows: its level and its languages.
   */
  includeProjectGrants?: boolean;
  /**
   * Counts only projects the person reads in this language: through shares that cover it (with
   * `includeProjectGrants`), or an owning team that is not limited to other languages.
   */
  projectGrantLocale?: string;
  db: typeof db;
  /** Resolved at the web API boundary; omitted and false both disable Knowledge Memory tools. */
  knowledgeMemoryEnabled?: boolean;
  /** Resolved at the web API boundary; omitted and false both disable glossary search tools. */
  glossarySearchEnabled?: boolean;
  /** The Slack thread the person writes in, as the Slack adapter names it. Unset elsewhere. */
  slackThreadId?: string;
  /** Repository agent context (optional, populated for repository workflows). */
  workMode?: RepositoryAgentWorkMode;
  repositorySource?: RepositoryAgentTaskSource;
  actor?: RepositoryAgentActor;
  sandboxId?: string | null;
  githubContext?: RepositoryAgentGitHubContext | null;
  gitlabContext?: RepositoryAgentGitLabContext | null;
  bitbucketContext?: RepositoryAgentBitbucketContext | null;
  /** Mutable per-run session state (todos, etc.). */
  agentSession?: AgentSessionState;
  /** Request-scoped live progress for web chat tools. Other channels omit it. */
  reportToolProgress?: ToolProgressEmitter;
};
