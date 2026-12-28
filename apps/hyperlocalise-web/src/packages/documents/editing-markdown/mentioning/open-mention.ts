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
import { useEffect, type RefObject } from "react";
import type { Editor } from "@tiptap/core";

import { parseMentionHref, type ParsedMarkdownMention } from "../mention-links";

function clickedMentionLink(event: MouseEvent) {
  return event.target instanceof Element
    ? event.target.closest<HTMLAnchorElement>("a[href^='mention:']")
    : null;
}

/**
 * For the editor's `handleClick`: keeps its link extension from opening a `mention:` address. The
 * mention itself opens through `useMentionClicks`, so that one click opens it once.
 */
export function isMentionClick(event: MouseEvent) {
  return clickedMentionLink(event) !== null;
}

/**
 * Opens the mention someone clicks, before the browser follows its `mention:` link. TipTap leaves
 * link clicks to the browser, both while editing and while reading. The wrapper takes the
 * listener: the editor's own element only exists while it is mounted.
 */
export function useMentionClicks(
  wrapperRef: RefObject<HTMLElement | null>,
  editor: Editor | null,
  onOpenMention: (mention: ParsedMarkdownMention) => void,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!editor || !wrapper) {
      return;
    }

    const onClick = (event: MouseEvent) => {
      const link = clickedMentionLink(event);
      if (!link) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const mention = parseMentionHref(link.getAttribute("href") ?? "");
      if (mention) {
        onOpenMention(mention);
      }
    };
    wrapper.addEventListener("click", onClick, true);
    return () => {
      wrapper.removeEventListener("click", onClick, true);
    };
  }, [editor, onOpenMention, wrapperRef]);
}
