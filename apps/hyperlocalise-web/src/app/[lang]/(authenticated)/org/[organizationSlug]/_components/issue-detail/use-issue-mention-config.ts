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
import type { MarkdownMentionConfig } from "@/components/markdown-editor/markdown-editor";
import { markdownEditorMessages } from "@/components/markdown-editor/markdown-editor.messages";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { issueCommentMessages as messages } from "./issue-comment.messages";

/** Whom and what a query comment can mention: people, other queries and, where it is on, the agent. */
export function useIssueMentionConfig({
  organizationSlug,
  projectId,
  issueId,
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}): MarkdownMentionConfig {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const canAskAgent = useOptionalAppShellSession()?.canAskAgentInQueries ?? false;

  return useMemo(() => {
    const agentLabel = intl.formatMessage(markdownEditorMessages.mentionAgent);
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

    return {
      emptyLabel: intl.formatMessage(markdownEditorMessages.mentionEmpty),
      agentLabel,
      usersSectionLabel: intl.formatMessage(markdownEditorMessages.mentionUsersSection),
      issuesSectionLabel: intl.formatMessage(markdownEditorMessages.mentionIssuesSection),
      search: async (query) => {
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
          issues: (body?.mentionSuggestions.issues ?? []).map((issue) => ({
            kind: "issue" as const,
            id: `issue:${issue.issueId}`,
            issueId: issue.issueId,
            projectId: issue.projectId,
            displayKey: issue.displayKey,
            title: issue.title,
            status: issue.status,
          })),
        };
      },
    };
  }, [canAskAgent, goSvcClient, intl, issueId, organizationSlug, projectId]);
}
