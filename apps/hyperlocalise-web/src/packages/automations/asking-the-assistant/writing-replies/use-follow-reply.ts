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
import { useEffect, useRef } from "react";

/** How far from the bottom the person can be and still be following the reply. */
const STICK_TO_BOTTOM_PX = 48;

export function isScrolledToBottom(
  list: Pick<HTMLElement, "clientHeight" | "scrollHeight" | "scrollTop">,
) {
  return list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_TO_BOTTOM_PX;
}

/**
 * Keeps the end of a conversation in view while it grows. Only the list moves; scrolling an element
 * into view would move the page too. It stays where it is once the person has scrolled back to read
 * earlier messages. `messageCount`, `size` and `working` are what the conversation grows by.
 */
export function useFollowReply(messageCount: number, size: number, working: boolean) {
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) {
      return;
    }

    const onScroll = () => {
      stickToBottomRef.current = isScrolledToBottom(list);
    };
    list.addEventListener("scroll", onScroll, { passive: true });

    const follow = () => {
      if (stickToBottomRef.current) {
        list.scrollTop = list.scrollHeight;
      }
    };
    follow();

    if (typeof ResizeObserver === "undefined") {
      return () => list.removeEventListener("scroll", onScroll);
    }
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", onScroll);
    };
  }, [messageCount, size, working]);

  return { listRef, contentRef };
}
