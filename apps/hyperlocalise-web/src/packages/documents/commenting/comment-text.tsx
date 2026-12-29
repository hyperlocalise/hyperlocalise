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
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import type { ParsedMarkdownMention } from "@/packages/documents/editing-markdown/mention-links";

/** What a comment says: formatted text with mentions, and pictures that open at full size. */
export function CommentText({
  value,
  onOpenMention,
}: {
  value: string;
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
}) {
  return (
    <MarkdownPreview
      value={value}
      variant="minimal"
      className="border-0 bg-transparent p-0 text-sm leading-6 wrap-anywhere text-pretty"
      contentClassName="py-0 text-foreground [&_img]:max-h-40 [&_img]:w-auto"
      onOpenMention={onOpenMention}
      openImages
    />
  );
}
