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

/**
 * The list beside the open item. Below `lg` there is one of them at a time: the list, or the item
 * somebody chose as a page of its own.
 */
export function inboxChatSplitPaneClassName({
  isSparseInbox,
  itemOpen,
}: {
  isSparseInbox: boolean;
  itemOpen: boolean;
}) {
  return cn(
    "grid h-full min-h-0 grid-cols-1 grid-rows-1 overflow-hidden",
    itemOpen ? "max-lg:*:first:hidden" : "max-lg:*:last:not-first:hidden",
    isSparseInbox
      ? "lg:grid-cols-[minmax(14rem,17rem)_minmax(0,1fr)]"
      : "lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)] xl:grid-cols-[minmax(22rem,26rem)_minmax(0,1fr)]",
  );
}
