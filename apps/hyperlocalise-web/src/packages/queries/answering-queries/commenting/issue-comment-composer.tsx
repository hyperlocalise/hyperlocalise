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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { CommentReply, CommentReplyButton } from "@/components/ui/comment";
import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { CommentComposer } from "@/packages/documents/commenting/comment-composer";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import type { IssueCommentActions } from "../issue-comment-actions";
import { issueCommentMessages as messages } from "../issue-comment.messages";
import { useIssueCommentDraft } from "./issue-comment-draft";

/** What someone writes to a query or in answer to a comment, kept until it is sent. */
function useNewComment({
  actions,
  issueId,
  parentId = null,
  onSent,
}: {
  actions: IssueCommentActions;
  issueId: string;
  parentId?: string | null;
  onSent: () => void;
}) {
  const intl = useIntl();
  const { text, setText, restored } = useIssueCommentDraft({
    userId: actions.writer.id,
    issueId,
    parentId,
  });
  const [sentCount, setSentCount] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const failure = useFailureNotice();

  async function send() {
    const body = text.trim();
    if (!body || isSending) return;
    failure.clear();
    setIsSending(true);
    try {
      const { mentionedUserIds, mentionedIssueIds } = extractMentionIdsFromMarkdown(body);
      await actions.onCreate({
        body,
        parentId: parentId ?? undefined,
        mentionedUserIds,
        mentionedIssueIds,
      });
      setText("");
      setSentCount((count) => count + 1);
      onSent();
    } catch (error) {
      failure.show(
        intl.formatMessage(messages.sendFailed),
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setIsSending(false);
    }
  }

  return {
    restored,
    clear: () => {
      failure.clear();
      setText("");
    },
    /** The text editor reads its value only when it mounts. */
    composerKey: `${restored}:${sentCount}`,
    composer: {
      value: text,
      onChange: setText,
      onSend: () => void send(),
      sending: isSending,
      failure: failure.notice,
      mentions: { search: actions.searchMentions, onOpen: actions.onOpenMention },
      images: actions.images,
    },
  };
}

/** The box at the end of a query, to write a comment that answers no other. */
export function IssueCommentComposer({
  actions,
  issueId,
  disabled = false,
}: {
  actions: IssueCommentActions;
  issueId: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  // Of a long query only the first comments are loaded, so the new one may not show.
  const posted = useDoneMark();
  const { composer, composerKey } = useNewComment({
    actions,
    issueId,
    onSent: () => posted.show(intl.formatMessage(messages.posted)),
  });

  return (
    <CommentComposer
      key={composerKey}
      {...composer}
      disabled={disabled}
      sendLabel={<FormattedMessage {...messages.send} />}
      placeholder={intl.formatMessage(messages.leaveCommentPlaceholder)}
      mark={posted.markAt()}
    />
  );
}

/** The place to answer a comment, last in its thread. It is open at once if a reply was kept. */
export function IssueCommentReply({
  actions,
  issueId,
  parentId,
}: {
  actions: IssueCommentActions;
  issueId: string;
  parentId: string;
}) {
  const intl = useIntl();
  const { writer } = actions;
  const [opened, setOpened] = useState<boolean | null>(null);
  const { composer, composerKey, restored, clear } = useNewComment({
    actions,
    issueId,
    parentId,
    onSent: () => setOpened(false),
  });

  return (
    <CommentReply
      author={{
        kind: "person",
        userId: writer.id,
        name: writer.name,
        avatarUrl: writer.avatarUrl,
      }}
    >
      {(opened ?? restored > 0) ? (
        <CommentComposer
          key={composerKey}
          {...composer}
          sendLabel={<FormattedMessage {...messages.sendReply} />}
          placeholder={intl.formatMessage(messages.leaveReplyPlaceholder)}
          autoFocus={opened === true}
          onCancel={() => {
            clear();
            setOpened(false);
          }}
        />
      ) : (
        <CommentReplyButton onClick={() => setOpened(true)}>
          <FormattedMessage {...messages.reply} />
        </CommentReplyButton>
      )}
    </CommentReply>
  );
}
