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
import { useState, type ReactNode } from "react";

import { MoreReplies, type CommentAuthor } from "@/components/ui/comment";

/** In a longer thread only the first two and the last two comments show at first. */
const MOST_SHOWN = 6;
const SHOWN_AT_EACH_END = 2;

/**
 * The comments of one thread, the first one included. Of a long thread the middle waits behind a
 * button, so the question and the last answers are in view.
 */
export function LongThread<T>({
  comments,
  authorOf,
  children,
}: {
  comments: readonly T[];
  authorOf: (comment: T) => CommentAuthor;
  /** Draws one comment. */
  children: (comment: T) => ReactNode;
}) {
  const [showsAll, setShowsAll] = useState(false);
  if (showsAll || comments.length <= MOST_SHOWN) return comments.map(children);

  const leftOut = comments.slice(SHOWN_AT_EACH_END, -SHOWN_AT_EACH_END);
  return (
    <>
      {comments.slice(0, SHOWN_AT_EACH_END).map(children)}
      <MoreReplies
        count={leftOut.length}
        authors={leftOut.map(authorOf)}
        onShow={() => setShowsAll(true)}
      />
      {comments.slice(-SHOWN_AT_EACH_END).map(children)}
    </>
  );
}
