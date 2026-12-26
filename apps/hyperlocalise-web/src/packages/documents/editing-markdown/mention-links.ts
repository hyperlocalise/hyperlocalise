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

import type { ReactNode } from "react";

export type MarkdownMentionUserSuggestion = {
  kind: "user";
  id: string;
  userId: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  isAgent?: boolean;
};

export type MarkdownMentionIssueSuggestion = {
  kind: "issue";
  id: string;
  issueId: string;
  projectId: string;
  displayKey: string;
  title: string;
  /** Shown before the issue's key, such as its status. */
  icon?: ReactNode;
};

/** The Hyperlocalise agent, listed with the people. */
export type MarkdownMentionAgentSuggestion = {
  kind: "agent";
  id: string;
  displayName: string;
  /** What it does when someone mentions it here. */
  description: string;
};

/** Everyone on the project, or a team: one mention that tells all of them. */
export type MarkdownMentionGroupSuggestion = {
  kind: "group";
  id: string;
  /** `EVERYONE_MENTION_HREF` or `mentionHrefForTeam`. */
  href: string;
  displayName: string;
  /** How many people it tells. */
  description: string;
};

export type MarkdownMentionSuggestion =
  | MarkdownMentionUserSuggestion
  | MarkdownMentionGroupSuggestion
  | MarkdownMentionAgentSuggestion
  | MarkdownMentionIssueSuggestion;

export type MarkdownMentionSearchResult = {
  users: (MarkdownMentionUserSuggestion | MarkdownMentionAgentSuggestion)[];
  groups?: MarkdownMentionGroupSuggestion[];
  issues: MarkdownMentionIssueSuggestion[];
};

export type MarkdownMentions = {
  /** Finds what to suggest while someone types after @. */
  search: (query: string) => Promise<MarkdownMentionSearchResult> | MarkdownMentionSearchResult;
  /** Opens a mention that someone clicks. */
  onOpen?: (mention: ParsedMarkdownMention) => void;
};

export type ParsedMarkdownMention =
  | { kind: "user"; id: string }
  | { kind: "agent" }
  | { kind: "everyone" }
  | { kind: "team"; id: string }
  | { kind: "issue"; id: string; projectId: string };

export function mentionHrefForUser(userId: string) {
  return `mention:user:${userId}`;
}

/** go-svc looks for this address in a new comment (`issue-comment-agent-reply.go`). */
export const AGENT_MENTION_HREF = "mention:agent:hyperlocalise";

/**
 * go-svc reads the addresses of groups from a comment's text and tells their people
 * (`internal/contenteditor/mentioned-groups.go`).
 */
export const EVERYONE_MENTION_HREF = "mention:everyone";

export function mentionHrefForTeam(teamId: string) {
  return `mention:team:${teamId}`;
}

export function mentionHrefForIssue(issueId: string, projectId: string) {
  return `mention:issue:${issueId}:${encodeURIComponent(projectId)}`;
}

function tryDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function parseMentionHref(href: string): ParsedMarkdownMention | null {
  const userMatch = /^mention:user:(.+)$/.exec(href);
  if (userMatch?.[1]) {
    return { kind: "user", id: userMatch[1] };
  }

  if (href === AGENT_MENTION_HREF) {
    return { kind: "agent" };
  }

  if (href === EVERYONE_MENTION_HREF) {
    return { kind: "everyone" };
  }

  const teamMatch = /^mention:team:(.+)$/.exec(href);
  if (teamMatch?.[1]) {
    return { kind: "team", id: teamMatch[1] };
  }

  const issueMatch = /^mention:issue:([^:]+):(.+)$/.exec(href);
  if (issueMatch?.[1] && issueMatch[2]) {
    const projectId = tryDecodeURIComponent(issueMatch[2]);
    if (!projectId) {
      return null;
    }
    return {
      kind: "issue",
      id: issueMatch[1],
      projectId,
    };
  }

  return null;
}

export function extractMentionIdsFromMarkdown(markdown: string): {
  mentionedUserIds: string[];
  mentionedIssueIds: string[];
} {
  const mentionedUserIds: string[] = [];
  const mentionedIssueIds: string[] = [];
  const pattern = /mention:(user|issue):([0-9a-fA-F-]{36})/g;
  for (const match of markdown.matchAll(pattern)) {
    const kind = match[1];
    const id = match[2]!;
    if (kind === "user") {
      mentionedUserIds.push(id);
    } else {
      mentionedIssueIds.push(id);
    }
  }
  return {
    mentionedUserIds: [...new Set(mentionedUserIds)],
    mentionedIssueIds: [...new Set(mentionedIssueIds)],
  };
}
