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

/**
 * Native projects support string comment threads: replies, mentions, and resolving or reopening
 * a thread. The content editor provides this where they are available; elsewhere (connected
 * TMS projects) comments stay a flat list.
 */
export type ContentEditorCommentThreads = {
  organizationSlug: string;
  projectId: string;
  /** Reopens a resolved thread. Resolving goes through the section's onResolveComment. */
  onReopenComment: (segmentId: string, commentId: string) => Promise<void>;
  /**
   * Whether this person may resolve and reopen a thread started by this author: their own, or
   * anyone's when they can approve. Never someone here only through a task (vendors): those
   * routes stay closed to them, so the buttons are hidden.
   */
  canResolve: (authorUserId: string | null | undefined) => boolean;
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
