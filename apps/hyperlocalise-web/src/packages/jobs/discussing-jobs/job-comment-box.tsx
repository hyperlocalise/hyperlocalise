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
import { useCommentDraft } from "@/packages/documents/commenting/use-comment-draft";
import { extractMentionIdsFromMarkdown } from "@/packages/documents/editing-markdown/mention-links";

import type { JobCommentActions } from "./job-comment";
import { jobCommentsMessages as messages } from "./job-comments.messages";

/** What someone writes on a job or in answer to a comment, kept until it is sent. */
function useNewComment({
  actions,
  jobId,
  parentId,
  onSent,
}: {
  actions: JobCommentActions;
  jobId: string;
  parentId: string | null;
  onSent: () => void;
}) {
  const intl = useIntl();
  const writerId = actions.writer.id;
  const { text, setText, restored } = useCommentDraft(
    writerId
      ? ["hyperlocalise.job-comment-draft", writerId, jobId, parentId ?? "job"].join(":")
      : null,
  );
  const [sentCount, setSentCount] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const failure = useFailureNotice();

  async function send() {
    const body = text.trim();
    if (!body || isSending) return;
    failure.clear();
    setIsSending(true);
    try {
      const { mentionedUserIds } = extractMentionIdsFromMarkdown(body);
      await actions.onCreate({ body, parentId, mentionedUserIds });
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
    },
  };
}

/** The box below the comments, to write one that answers no other. */
export function NewJobComment({ actions, jobId }: { actions: JobCommentActions; jobId: string }) {
  const intl = useIntl();
  const posted = useDoneMark();
  const { composer, composerKey } = useNewComment({
    actions,
    jobId,
    parentId: null,
    onSent: () => posted.show(intl.formatMessage(messages.posted)),
  });

  return (
    <CommentComposer
      key={composerKey}
      {...composer}
      sendLabel={<FormattedMessage {...messages.send} />}
      placeholder={intl.formatMessage(messages.placeholder)}
      mark={posted.markAt()}
    />
  );
}

/** The place to answer a comment, last in its thread. It is open at once if a reply was kept. */
export function JobCommentReply({
  actions,
  jobId,
  parentId,
}: {
  actions: JobCommentActions;
  jobId: string;
  parentId: string;
}) {
  const intl = useIntl();
  const { writer } = actions;
  const [opened, setOpened] = useState<boolean | null>(null);
  const { composer, composerKey, restored, clear } = useNewComment({
    actions,
    jobId,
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
          placeholder={intl.formatMessage(messages.replyPlaceholder)}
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
