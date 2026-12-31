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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";

import { CommentComposer } from "./comment-composer";
import { commentingMessages as messages } from "./commenting.messages";

/** The box that takes the place of a comment while its author changes it. */
export function CommentEditor({
  text,
  onSave,
  onCancel,
  mentions,
  images,
}: {
  /** What the comment says now. */
  text: string;
  /** If it fails, the box says why and keeps the text. Close the box once it is saved. */
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
  mentions?: MarkdownMentions | null;
  images?: MarkdownImages | null;
}) {
  const intl = useIntl();
  const [draft, setDraft] = useState(text);
  const [isSaving, setIsSaving] = useState(false);
  const failure = useFailureNotice();

  async function save() {
    failure.clear();
    setIsSaving(true);
    try {
      await onSave(draft.trim());
    } catch (error) {
      failure.show(
        intl.formatMessage(messages.saveFailed),
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Box paddingTop="0.5u">
      <CommentComposer
        value={draft}
        onChange={setDraft}
        onSend={() => void save()}
        sendLabel={<FormattedMessage {...messages.save} />}
        sendIcon={false}
        sending={isSaving}
        onCancel={onCancel}
        placeholder={intl.formatMessage(messages.editPlaceholder)}
        mentions={mentions}
        images={images}
        autoFocus
        failure={failure.notice}
      />
    </Box>
  );
}
