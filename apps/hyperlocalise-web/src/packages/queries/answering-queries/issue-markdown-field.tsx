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

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

const CONTENT_FIELD_CLASS_NAME =
  "-mx-2 rounded-md border border-transparent bg-transparent px-2 py-1.5 shadow-none transition-colors hover:border-border hover:bg-accent focus-visible:border-ring focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/40 focus-within:border-ring focus-within:bg-accent";

export function IssueMarkdownField({
  value,
  onChange,
  onCommit,
  disabled = false,
  readOnly = false,
  placeholder,
  emptyMessage,
  ariaLabel,
  images = null,
}: {
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  disabled?: boolean;
  /** Shows the text only, for someone who may not change it. */
  readOnly?: boolean;
  placeholder?: string;
  emptyMessage?: string;
  ariaLabel: string;
  /** Stores images that are added to the text. Without it none can be. */
  images?: MarkdownImages | null;
}) {
  const [isEditing, setIsEditing] = useState(false);

  if (readOnly) {
    return (
      <Box tagName="section" aria-label={ariaLabel} paddingX="1u">
        <MarkdownPreview
          value={value}
          emptyMessage={emptyMessage ?? placeholder}
          variant="minimal"
        />
      </Box>
    );
  }

  if (isEditing) {
    return (
      <MarkdownEditor
        value={value}
        onChange={onChange}
        onBlur={() => {
          onCommit();
          setIsEditing(false);
        }}
        disabled={disabled}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        variant="minimal"
        className={CONTENT_FIELD_CLASS_NAME}
        images={images}
      />
    );
  }

  return (
    <div
      role="group"
      className={cn(
        CONTENT_FIELD_CLASS_NAME,
        "cursor-text outline-none",
        disabled && "cursor-not-allowed opacity-60",
      )}
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      onClick={() => {
        if (!disabled) {
          setIsEditing(true);
        }
      }}
      onKeyDown={(event) => {
        if (disabled) {
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setIsEditing(true);
        }
      }}
    >
      <MarkdownPreview
        value={value}
        emptyMessage={emptyMessage ?? placeholder}
        variant="minimal"
        contentClassName="min-h-[3rem]"
      />
    </div>
  );
}
