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
import { ArrowUpIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { CommentBox, CommentBoxKeys } from "@/components/ui/comment";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";

import { commentingMessages as messages } from "./commenting.messages";

/**
 * The box to write a comment or a reply, or to change one. ⌘ Enter or Ctrl Enter sends it. Mentions
 * are written into the text; read them back with `extractMentionIdsFromMarkdown`.
 */
export function CommentComposer({
  value,
  onChange,
  onSend,
  sendLabel,
  sendIcon = true,
  sending = false,
  disabled = false,
  onCancel,
  placeholder,
  mentions = null,
  images = null,
  autoFocus = false,
  failure,
  mark,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** What the button does, such as "Comment", "Reply" or "Save". */
  sendLabel: ReactNode;
  /** Off for Save, which sends nothing to anyone. */
  sendIcon?: boolean;
  sending?: boolean;
  /** The person can't write here, or something else has to finish first. */
  disabled?: boolean;
  /** Shows a Cancel button. Escape cancels too while the box is empty. */
  onCancel?: () => void;
  placeholder: string;
  /** Suggests who to mention after an @. */
  mentions?: MarkdownMentions | null;
  /** Lets people add pictures. */
  images?: MarkdownImages | null;
  /** For a box that opens after a click. */
  autoFocus?: boolean;
  /** Why it was not sent. The text stays in the box. */
  failure?: ReactNode;
  /** A `DoneMark` before the buttons, once it is sent. */
  mark?: ReactNode;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const isLocked = disabled || sending;
  const canSend = !isLocked && !isUploading && value.trim() !== "";

  return (
    <CommentBox
      failure={failure}
      onKeyDownCapture={(event) => {
        if (isComposing(event.nativeEvent)) return;
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          // Otherwise the text editor starts a new line.
          event.preventDefault();
          event.stopPropagation();
          if (canSend) onSend();
        } else if (event.key === "Escape" && onCancel && !value.trim() && !isLocked) {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <MarkdownEditor
        value={value}
        onChange={onChange}
        disabled={isLocked}
        variant="compact"
        autoFocus={autoFocus}
        mentions={mentions}
        images={images}
        onUploadingChange={setIsUploading}
        placeholder={placeholder}
        ariaLabel={placeholder}
        className="border-0 bg-transparent p-0 text-sm shadow-none [&_.tiptap]:min-h-11 [&_.tiptap]:px-3 [&_.tiptap]:pt-2.5 [&_.tiptap]:leading-6 [&_img]:max-h-40 [&_img]:w-auto"
        footer={
          <>
            {mark}
            <CommentBoxKeys />
            {onCancel ? (
              <Button type="button" variant="ghost" size="sm" disabled={sending} onClick={onCancel}>
                <FormattedMessage {...messages.cancel} />
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={!canSend && !sending}
              pending={sending}
              onClick={onSend}
            >
              {sendIcon ? <ArrowUpIcon weight="bold" data-icon="inline-start" /> : null}
              {sendLabel}
            </Button>
          </>
        }
      />
    </CommentBox>
  );
}
