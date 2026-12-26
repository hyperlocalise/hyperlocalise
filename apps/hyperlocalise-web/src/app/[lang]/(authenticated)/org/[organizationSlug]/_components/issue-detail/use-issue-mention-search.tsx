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
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";
import { mentionGroups } from "@/packages/documents/editing-markdown/mention-groups";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import { issueCommentMessages as messages } from "@/packages/queries/answering-queries/issue-comment.messages";

/** Whom and what a query comment can mention: people, teams, other queries and, where it is on, the agent. */
export function useIssueMentionSearch({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}): MarkdownMentions["search"] {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const canAskAgent = useOptionalAppShellSession()?.canAskAgentInQueries ?? false;

  return useMemo(() => {
    const agentLabel = intl.formatMessage(messages.agentName);
    const agentNames = [AGENT_DISPLAY_NAME, agentLabel].map((name) => name.toLowerCase());
    const agentFor = (query: string) =>
      canAskAgent && agentNames.some((name) => name.startsWith(query.trim().toLowerCase()))
        ? [
            {
              kind: "agent" as const,
              id: "agent:hyperlocalise",
              displayName: AGENT_DISPLAY_NAME,
              description: intl.formatMessage(messages.agentDescription),
            },
          ]
        : [];

    return async (query) => {
      const body = await goSvcClient.inbox
        .mentions(organizationSlug, { q: query, projectId, issueId, limit: 5 })
        .catch(() => null);
      return {
        users: [
          ...agentFor(query),
          ...(body?.mentionSuggestions.users ?? []).map((user) => ({
            kind: "user" as const,
            id: `user:${user.userId}`,
            userId: user.userId,
            displayName: user.displayName,
            email: user.email,
            avatarUrl: user.avatarUrl,
            isAgent: false,
          })),
        ],
        groups: body ? mentionGroups(intl, query, body.mentionSuggestions) : [],
        issues: (body?.mentionSuggestions.issues ?? []).map((issue) => ({
          kind: "issue" as const,
          id: `issue:${issue.issueId}`,
          issueId: issue.issueId,
          projectId: issue.projectId,
          displayKey: issue.displayKey,
          title: issue.title,
          icon: <IssueStatusIcon status={issue.status} className="size-3.5" />,
        })),
      };
    };
  }, [canAskAgent, goSvcClient, intl, issueId, organizationSlug, projectId]);
}
