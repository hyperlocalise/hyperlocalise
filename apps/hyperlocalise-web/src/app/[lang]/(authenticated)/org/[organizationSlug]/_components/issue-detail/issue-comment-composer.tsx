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
import { useCallback, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useAuth } from "@workos-inc/authkit-nextjs/components";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react";

import {
  extractMentionIdsFromMarkdown,
  MarkdownEditor,
  type MarkdownMentionConfig,
  type ParsedMarkdownMention,
} from "@/components/markdown-editor/markdown-editor";
import { markdownEditorMessages } from "@/components/markdown-editor/markdown-editor.messages";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import { issueCommentMessages as messages } from "./issue-comment.messages";
import { useIssueDetailGuardedNavigate } from "./issue-detail-navigation-guard";
import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";

type IssueCommentComposerProps = {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  parentId?: string | null;
  replyToName?: string | null;
  disabled?: boolean;
  /** Compact footer row inside a root comment card (Linear-style). */
  variant?: "card" | "inline";
  onCancel?: () => void;
  onSubmit: (input: {
    body: string;
    parentId?: string;
    mentionedUserIds: string[];
    mentionedIssueIds: string[];
  }) => Promise<void> | void;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function IssueCommentComposer({
  organizationSlug,
  projectId,
  issueId,
  parentId = null,
  replyToName = null,
  disabled = false,
  variant = "card",
  onCancel,
  onSubmit,
}: IssueCommentComposerProps) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const { user } = useAuth();
  const navigateGuarded = useIssueDetailGuardedNavigate();
  const detailScope = useIssueDetailLinkScope();
  const [value, setValue] = useState("");
  const [editorKey, setEditorKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
    user?.email ||
    intl.formatMessage(messages.unknownAuthor);

  const handleMentionNavigate = useCallback(
    (mention: ParsedMarkdownMention) => {
      if (mention.kind === "issue") {
        navigateGuarded(
          buildIssueDetailHref({
            organizationSlug,
            projectId: mention.projectId,
            issueId: mention.id,
            scope: detailScope,
          }),
        );
        return;
      }
      navigateGuarded(`/org/${encodeURIComponent(organizationSlug)}/settings/members`);
    },
    [detailScope, navigateGuarded, organizationSlug],
  );

  const mentionConfig = useMemo<MarkdownMentionConfig>(
    () => ({
      emptyLabel: intl.formatMessage(markdownEditorMessages.mentionEmpty),
      agentLabel: intl.formatMessage(markdownEditorMessages.mentionAgent),
      usersSectionLabel: intl.formatMessage(markdownEditorMessages.mentionUsersSection),
      issuesSectionLabel: intl.formatMessage(markdownEditorMessages.mentionIssuesSection),
      search: async (query) => {
        const body = await goSvcClient.inbox
          .mentions(organizationSlug, {
            q: query,
            projectId,
            issueId,
            limit: 5,
          })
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
          issues: body.mentionSuggestions.issues.map((issue) => ({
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
    }),
    [goSvcClient, intl, issueId, organizationSlug, projectId],
  );

  const handleSubmit = useCallback(async () => {
    const trimmed = value.trim();
    if (!trimmed || isSubmitting || disabled) {
      return;
    }
    setIsSubmitting(true);
    try {
      const mentions = extractMentionIdsFromMarkdown(trimmed);
      await onSubmit({
        body: trimmed,
        parentId: parentId ?? undefined,
        mentionedUserIds: mentions.mentionedUserIds,
        mentionedIssueIds: mentions.mentionedIssueIds,
      });
      setValue("");
      setEditorKey((key) => key + 1);
    } finally {
      setIsSubmitting(false);
    }
  }, [disabled, isSubmitting, onSubmit, parentId, value]);

  const placeholder = replyToName
    ? intl.formatMessage(messages.replyPlaceholder, { name: replyToName })
    : variant === "inline"
      ? intl.formatMessage(messages.leaveReplyPlaceholder)
      : intl.formatMessage(messages.leaveCommentPlaceholder);

  const canSubmit = !disabled && !isSubmitting && Boolean(value.trim());

  if (variant === "inline") {
    return (
      <div className={cn("flex items-start gap-2", disabled && "opacity-60")}>
        <Avatar size="sm" className="mt-0.5 size-6">
          {user?.profilePictureUrl ? <AvatarImage src={user.profilePictureUrl} alt="" /> : null}
          <AvatarFallback className="text-2xs">{initials(displayName)}</AvatarFallback>
        </Avatar>
        <Box minWidth="0" flexSize="grow">
          <MarkdownEditor
            key={editorKey}
            value={value}
            onChange={setValue}
            disabled={disabled || isSubmitting}
            chrome="minimal"
            compact
            mentionConfig={mentionConfig}
            onMentionNavigate={handleMentionNavigate}
            imageUpload={{ organizationSlug, projectId }}
            placeholder={placeholder}
            className="min-h-6 border-0 bg-transparent p-0 shadow-none"
          />
        </Box>
        <Box display="flex" flexSize="fixed" alignY="center" spacing="0.25u">
          {onCancel ? (
            <Button
              type="button"
              variant="ghost"
              size="compact"
              className="px-2"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="icon-compact"
            shape="pill"
            tone="muted"
            className="disabled:opacity-40"
            disabled={!canSubmit}
            aria-label={intl.formatMessage(messages.send)}
            onClick={() => void handleSubmit()}
          >
            <PaperPlaneTiltIcon className="size-3.5" />
          </Button>
        </Box>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card shadow-resting",
        disabled && "opacity-60",
      )}
    >
      <div className="px-3.5 pt-3 pb-1.5">
        <MarkdownEditor
          key={editorKey}
          value={value}
          onChange={setValue}
          disabled={disabled || isSubmitting}
          chrome="minimal"
          mentionConfig={mentionConfig}
          onMentionNavigate={handleMentionNavigate}
          imageUpload={{ organizationSlug, projectId }}
          placeholder={placeholder}
          className="min-h-14 border-0 bg-transparent p-0 shadow-none"
        />
      </div>
      <Box
        display="flex"
        alignY="center"
        alignX="end"
        spacing="0.5u"
        paddingX="1.25u"
        paddingBottom="1.25u"
      >
        {onCancel ? (
          <Button
            type="button"
            variant="ghost"
            size="compact"
            className="me-auto px-2"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            <FormattedMessage {...messages.cancel} />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="secondary"
          size="icon-compact"
          shape="pill"
          tone="muted"
          className="disabled:opacity-40"
          disabled={!canSubmit}
          aria-label={intl.formatMessage(messages.send)}
          onClick={() => void handleSubmit()}
        >
          <PaperPlaneTiltIcon className="size-3.5" />
        </Button>
      </Box>
    </div>
  );
}
