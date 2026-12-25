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
import { organizationImages } from "@/lib/files/organization-images";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

import { issueContentFieldClassName } from "./issue-property-control";

export function IssueMarkdownField({
  value,
  onChange,
  onCommit,
  disabled = false,
  readOnly = false,
  placeholder,
  emptyMessage,
  ariaLabel,
  imageUpload = null,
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
  imageUpload?: { organizationSlug: string; projectId?: string | null } | null;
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
        className={issueContentFieldClassName}
        images={imageUpload ? organizationImages(imageUpload) : null}
      />
    );
  }

  return (
    <div
      role="group"
      className={cn(
        issueContentFieldClassName,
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
