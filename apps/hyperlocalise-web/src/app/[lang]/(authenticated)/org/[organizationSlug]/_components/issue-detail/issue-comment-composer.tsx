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
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import { useCallback, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { useAuth } from "@workos-inc/authkit-nextjs/components";

import { useDoneMark } from "@/components/ui/done-mark";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import {
  extractMentionIdsFromMarkdown,
  type ParsedMarkdownMention,
} from "@/packages/documents/editing-markdown/mention-links";
import { organizationImages } from "@/lib/files/organization-images";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import { useIssueCommentDraft } from "./issue-comment-draft";
import { issueCommentMessages as messages } from "./issue-comment.messages";
import { useIssueDetailGuardedNavigate } from "./issue-detail-navigation-guard";
import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";
import { useIssueMentionSearch } from "./use-issue-mention-search";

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
  const { user } = useAuth();
  const navigateGuarded = useIssueDetailGuardedNavigate();
  const detailScope = useIssueDetailLinkScope();
  const {
    text: value,
    setText: setValue,
    restored,
  } = useIssueCommentDraft({
    userId: user?.id,
    issueId,
    parentId,
  });
  const [editorKey, setEditorKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const posted = useDoneMark();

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
      if (mention.kind === "agent") {
        return;
      }
      navigateGuarded(`/org/${encodeURIComponent(organizationSlug)}/settings/members`);
    },
    [detailScope, navigateGuarded, organizationSlug],
  );

  const searchMentions = useIssueMentionSearch({ organizationSlug, projectId, issueId });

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
      posted.show(intl.formatMessage(messages.posted));
    } finally {
      setIsSubmitting(false);
    }
  }, [disabled, intl, isSubmitting, onSubmit, parentId, posted, setValue, value]);

  const placeholder = replyToName
    ? intl.formatMessage(messages.replyPlaceholder, { name: replyToName })
    : variant === "inline"
      ? intl.formatMessage(messages.leaveReplyPlaceholder)
      : intl.formatMessage(messages.leaveCommentPlaceholder);

  const canSubmit = !disabled && !isSubmitting && Boolean(value.trim());

  if (variant === "inline") {
    return (
      <div className={cn("flex items-start gap-2", disabled && "opacity-60")}>
        <Avatar size="sm">
          {user?.profilePictureUrl ? <AvatarImage src={user.profilePictureUrl} alt="" /> : null}
          <AvatarFallback>{initials(displayName)}</AvatarFallback>
        </Avatar>
        <Box minWidth="0" flexSize="grow">
          <MarkdownEditor
            key={`${restored}:${editorKey}`}
            value={value}
            onChange={setValue}
            disabled={disabled || isSubmitting}
            variant="compact"
            mentions={{ search: searchMentions, onOpen: handleMentionNavigate }}
            images={organizationImages({ organizationSlug, projectId })}
            placeholder={placeholder}
            className="min-h-6 border-0 bg-transparent p-0 shadow-none"
          />
        </Box>
        <Box display="flex" flexSize="fixed" alignY="center" spacing="0.25u">
          {posted.markAt()}
          {onCancel ? (
            <Button
              type="button"
              variant="ghost"
              size="compact"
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

            disabled={!canSubmit}
            aria-label={intl.formatMessage(messages.send)}
            onClick={() => void handleSubmit()}
          >
            <PaperPlaneRightIcon className="size-3.5" />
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
          key={`${restored}:${editorKey}`}
          value={value}
          onChange={setValue}
          disabled={disabled || isSubmitting}
          variant="minimal"
          mentions={{ search: searchMentions, onOpen: handleMentionNavigate }}
          images={organizationImages({ organizationSlug, projectId })}
          placeholder={placeholder}
          className="min-h-14 border-0 bg-transparent p-0 shadow-none"
        />
      </div>
      <Box
        display="flex"
        alignY="center"
        alignX="end"
        spacing="0.5u"
        paddingX="1.5u"
        paddingBottom="1u"
      >
        {posted.markAt()}
        {onCancel ? (
          <Button
            type="button"
            variant="ghost"
            size="compact"
            selfAlign="start"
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

          disabled={!canSubmit}
          aria-label={intl.formatMessage(messages.send)}
          onClick={() => void handleSubmit()}
        >
          <PaperPlaneRightIcon className="size-3.5" />
        </Button>
      </Box>
    </div>
  );
}
