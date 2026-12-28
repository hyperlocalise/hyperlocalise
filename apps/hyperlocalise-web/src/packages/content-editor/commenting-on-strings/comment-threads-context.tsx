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

import { createContext, useContext, type ReactNode } from "react";

import type { Person } from "@/components/ui/person-avatar";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

export type ContentEditorThreadFollowing = {
  /** The first comments of the string's threads that this person follows. */
  list: (segmentId: string, options?: { targetLocale?: string }) => Promise<readonly string[]>;
  set: (
    segmentId: string,
    commentId: string,
    following: boolean,
    options?: { targetLocale?: string },
  ) => Promise<void>;
};

/** Changes and deletes a comment. go-svc says on each comment who may: `canEdit`, `canDelete`. */
export type ContentEditorCommentChanging = {
  edit: (
    segmentId: string,
    commentId: string,
    input: { text: string; mentionedUserIds: string[] },
    options?: { targetLocale?: string },
  ) => Promise<void>;
  /** Call `onDeleted` before the comments change, so that the comment can say it is gone. */
  delete: (
    segmentId: string,
    commentId: string,
    onDeleted: () => void,
    options?: { targetLocale?: string },
  ) => Promise<void>;
};

/**
 * Native projects support string comment threads: replies, mentions, and resolving or reopening
 * a thread. The content editor provides this where they are available; elsewhere (connected
 * TMS projects) comments stay a flat list.
 */
export type ContentEditorCommentThreads = {
  /** Who writes here, for the picture beside the reply field. */
  writer?: Person | null;
  /** Finds the people to mention. */
  mentions: MarkdownMentions;
  /**
   * How a picture for a comment on the string is stored. The language is the one the comment will
   * be in, when that is not the file's: who may open the picture depends on it. Leave it out and
   * comments take no pictures.
   */
  imagesFor?: (segmentId: string, options?: { targetLocale?: string }) => MarkdownImages;
  /** Reopens a resolved thread. Resolving goes through the section's onResolveComment. */
  onReopenComment: (
    segmentId: string,
    commentId: string,
    options?: { targetLocale?: string },
  ) => Promise<void>;
  /**
   * Who follows a thread hears of its replies without writing in it. Keep the object the same
   * between renders: a new one reads the list again. Leave it out and threads have no button for it.
   */
  following?: ContentEditorThreadFollowing;
  /** Leave it out and comments stay as they were written. */
  changing?: ContentEditorCommentChanging;
  /**
   * Whether this person may resolve and reopen the thread. go-svc decides for each comment, as a
   * Multilingual cell's thread can be in a language with other rights than the file's.
   */
  canResolve: (comment: Pick<ContentEditorSegmentComment, "canResolve">) => boolean;
};

const ContentEditorCommentThreadsContext = createContext<ContentEditorCommentThreads | null>(null);

export function ContentEditorCommentThreadsProvider({
  value,
  children,
}: {
  value: ContentEditorCommentThreads | null;
  children: ReactNode;
}) {
  return (
    <ContentEditorCommentThreadsContext.Provider value={value}>
      {children}
    </ContentEditorCommentThreadsContext.Provider>
  );
}

export function useContentEditorCommentThreads(): ContentEditorCommentThreads | null {
  return useContext(ContentEditorCommentThreadsContext);
}
