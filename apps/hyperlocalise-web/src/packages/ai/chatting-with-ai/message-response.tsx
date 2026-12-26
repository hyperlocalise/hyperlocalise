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
import { cn } from "@/lib/primitives/cn";
import type { ComponentProps } from "react";
import { memo } from "react";
import { Markdown } from "@pierre/words/react";

import { markdownPlugins } from "./showing-code/markdown-plugins";

export type MessageResponseProps = ComponentProps<typeof Markdown>;

/**
 * The text of an AI reply, formatted while it arrives. For markdown that people wrote, use
 * `MarkdownContent`.
 */
export const MessageResponse = memo(
  ({ className, ...props }: MessageResponseProps) => (
    <Markdown
      className={cn("size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", className)}
      plugins={markdownPlugins}
      cjk
      math
      {...props}
    />
  ),
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children && nextProps.isAnimating === prevProps.isAnimating,
);

MessageResponse.displayName = "MessageResponse";
