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

import { useDoneMark } from "@/components/ui/done-mark";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import type { IssueCommentActions } from "../issue-comment-actions";
import { useIssueCommentDraft } from "./issue-comment-draft";
import { issueCommentMessages as messages } from "../issue-comment.messages";

type IssueCommentComposerProps = {
  actions: IssueCommentActions;
  issueId: string;
  parentId?: string | null;
  replyToName?: string | null;
  disabled?: boolean;
  /** Compact footer row inside a root comment card (Linear-style). */
  variant?: "card" | "inline";
  onCancel?: () => void;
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
  actions,
  issueId,
  parentId = null,
  replyToName = null,
  disabled = false,
  variant = "card",
  onCancel,
}: IssueCommentComposerProps) {
  const intl = useIntl();
  const { writer } = actions;
  const {
    text: value,
    setText: setValue,
    restored,
  } = useIssueCommentDraft({
    userId: writer.id,
    issueId,
    parentId,
  });
  const [editorKey, setEditorKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const posted = useDoneMark();

  const displayName = writer.name || intl.formatMessage(messages.unknownAuthor);

  const handleSubmit = useCallback(async () => {
    const trimmed = value.trim();
    if (!trimmed || isSubmitting || disabled) {
      return;
    }
    setIsSubmitting(true);
    try {
      const mentions = extractMentionIdsFromMarkdown(trimmed);
      await actions.onCreate({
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
  }, [disabled, intl, actions, isSubmitting, parentId, posted, setValue, value]);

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
          {writer.avatarUrl ? <AvatarImage src={writer.avatarUrl} alt="" /> : null}
          <AvatarFallback>{initials(displayName)}</AvatarFallback>
        </Avatar>
        <Box minWidth="0" flexSize="grow">
          <MarkdownEditor
            key={`${restored}:${editorKey}`}
            value={value}
            onChange={setValue}
            disabled={disabled || isSubmitting}
            variant="compact"
            mentions={{ search: actions.searchMentions, onOpen: actions.onOpenMention }}
            images={actions.images}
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
          mentions={{ search: actions.searchMentions, onOpen: actions.onOpenMention }}
          images={actions.images}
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
