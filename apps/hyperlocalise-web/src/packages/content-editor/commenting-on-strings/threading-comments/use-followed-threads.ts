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
import { useEffect, useMemo, useRef, useState } from "react";

import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorCommentThreads } from "../comment-threads-context";

export type FollowedThreads = {
  /** The first comments of the threads the person follows. */
  ids: ReadonlySet<string>;
  /** Shows the change at once, and takes it back and throws when it can't be saved. */
  set: (commentId: string, following: boolean) => Promise<void>;
};

const NONE: ReadonlySet<string> = new Set();

/**
 * The threads of a string that the person follows, read again when a comment arrives, because
 * writing in a thread or being mentioned in it follows it. Null until it is known.
 */
export function useFollowedThreads(
  segmentId: string,
  comments: readonly ContentEditorSegmentComment[],
  targetLocale?: string,
): FollowedThreads | null {
  const following = useContentEditorCommentThreads()?.following;
  const place = `${segmentId}:${targetLocale ?? ""}`;
  const [state, setState] = useState({ place, ids: NONE, known: false });
  // Counts what was asked for, so that a late answer never replaces a newer choice.
  const latest = useRef(0);
  const threads = comments.filter((comment) => comment.type === "comment");
  const lastComment = threads.length > 0 ? `${threads.length}:${threads.at(-1)!.id}` : null;

  useEffect(() => {
    if (!following || !lastComment) {
      return;
    }
    const request = ++latest.current;
    following.list(segmentId, targetLocale ? { targetLocale } : undefined).then(
      (ids) => {
        if (request === latest.current) {
          setState({ place, ids: new Set(ids), known: true });
        }
      },
      // Reading the comments matters more: without an answer there is only no button.
      () => {},
    );
    return () => {
      latest.current += 1;
    };
  }, [following, lastComment, place, segmentId, targetLocale]);

  return useMemo(() => {
    if (!following || !state.known || state.place !== place) {
      return null;
    }
    const show = (commentId: string, isFollowed: boolean) =>
      setState((current) => {
        const ids = new Set(current.ids);
        if (isFollowed) {
          ids.add(commentId);
        } else {
          ids.delete(commentId);
        }
        return current.place === place ? { ...current, ids } : current;
      });
    return {
      ids: state.ids,
      set: async (commentId, isFollowed) => {
        latest.current += 1;
        show(commentId, isFollowed);
        try {
          await following.set(
            segmentId,
            commentId,
            isFollowed,
            targetLocale ? { targetLocale } : undefined,
          );
        } catch (error) {
          show(commentId, !isFollowed);
          throw error;
        }
      },
    };
  }, [following, place, segmentId, state, targetLocale]);
}
