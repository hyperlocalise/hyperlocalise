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

import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";
import { cn } from "@/lib/primitives/cn";

/**
 * Comment box for native string comments: typing @ suggests people in the project, and pictures
 * can be picked, pasted or dropped. Mentions are
 * written into the text as mention links; read them back with extractMentionIdsFromMarkdown.
 */
export function ContentEditorCommentMentionComposer({
  mentions,
  images,
  onUploadingChange,
  value,
  onChange,
  placeholder,
  disabled,
  focusTarget = false,
  className,
}: {
  /** Finds the people to mention. */
  mentions: MarkdownMentions;
  /** Lets people add pictures. */
  images?: MarkdownImages;
  /** The comment can't be sent while a picture is uploading, or it would go without it. */
  onUploadingChange?: (isUploading: boolean) => void;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  /** The box the add-comment shortcut focuses. */
  focusTarget?: boolean;
  className?: string;
}) {
  return (
    <div
      data-cat-comment-input={focusTarget ? "true" : undefined}
      className={cn("rounded-lg border border-border bg-background px-3 py-2", className)}
    >
      <MarkdownEditor
        value={value}
        onChange={onChange}
        disabled={disabled}
        variant="compact"
        mentions={mentions}
        images={images}
        imageButton
        onUploadingChange={onUploadingChange}
        placeholder={placeholder}
        ariaLabel={placeholder}
        className="min-h-14 border-0 bg-transparent p-0 text-sm shadow-none [&_img]:max-h-40 [&_img]:w-auto"
      />
    </div>
  );
}
