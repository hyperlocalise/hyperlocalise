"use client";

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

import {
  MarkdownEditor,
  type MarkdownMentionConfig,
} from "@/components/markdown-editor/markdown-editor";
import { markdownEditorMessages } from "@/components/markdown-editor/markdown-editor.messages";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";

/**
 * Comment box for native string comments: typing @ suggests people in the project. Mentions are
 * written into the text as mention links; read them back with extractMentionIdsFromMarkdown.
 */
export function ContentEditorCommentMentionComposer({
  organizationSlug,
  projectId,
  value,
  onChange,
  placeholder,
  disabled,
  focusTarget = false,
  className,
}: {
  organizationSlug: string;
  projectId: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  /** The box the add-comment shortcut focuses. */
  focusTarget?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();

  const mentionConfig = useMemo<MarkdownMentionConfig>(
    () => ({
      emptyLabel: intl.formatMessage(markdownEditorMessages.mentionEmpty),
      agentLabel: intl.formatMessage(markdownEditorMessages.mentionAgent),
      usersSectionLabel: intl.formatMessage(markdownEditorMessages.mentionUsersSection),
      issuesSectionLabel: intl.formatMessage(markdownEditorMessages.mentionIssuesSection),
      search: async (query) => {
        const body = await goSvcClient.inbox
          .mentions(organizationSlug, { q: query, projectId, limit: 5 })
          .catch(() => null);
        if (!body) {
          return { users: [], issues: [] };
        }
        return {
          users: body.mentionSuggestions.users.map((entry) => ({
            kind: "user" as const,
            id: `user:${entry.userId}`,
            userId: entry.userId,
            displayName: entry.displayName,
            email: entry.email,
            avatarUrl: entry.avatarUrl,
            isAgent: false,
          })),
          // String comments mention people only.
          issues: [],
        };
      },
    }),
    [goSvcClient, intl, organizationSlug, projectId],
  );

  return (
    <div
      data-cat-comment-input={focusTarget ? "true" : undefined}
      className={cn(
        "rounded-lg border border-border bg-background px-3 py-2",
        disabled && "opacity-60",
        className,
      )}
    >
      <MarkdownEditor
        value={value}
        onChange={onChange}
        disabled={disabled}
        chrome="minimal"
        compact
        mentionConfig={mentionConfig}
        placeholder={placeholder}
        ariaLabel={placeholder}
        className="min-h-14 border-0 bg-transparent p-0 text-sm shadow-none"
      />
    </div>
  );
}
