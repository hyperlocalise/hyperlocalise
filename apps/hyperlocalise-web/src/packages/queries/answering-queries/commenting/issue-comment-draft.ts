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
import { useCallback, useEffect, useState } from "react";

const KEY_PREFIX = "hyperlocalise.issue-comment-draft";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function save(key: string, text: string) {
  try {
    if (text.trim()) storage()?.setItem(key, text);
    else storage()?.removeItem(key);
  } catch {
    // The storage is full. The text is still in the box.
  }
}

/**
 * The text of a comment box, kept in this tab until it is sent, so that leaving the query or
 * reloading it does not lose it. `restored` changes when the kept text is put back: the Markdown
 * editor reads its value only when it mounts, so use it as a key.
 */
export function useIssueCommentDraft({
  userId,
  issueId,
  parentId,
}: {
  /** Who is writing, so that the next person to sign in does not see it. */
  userId: string | undefined;
  issueId: string;
  parentId: string | null;
}) {
  const key = userId ? [KEY_PREFIX, userId, issueId, parentId ?? "query"].join(":") : null;
  const [text, setText] = useState("");
  const [restored, setRestored] = useState(0);

  useEffect(() => {
    const kept = key ? storage()?.getItem(key) : null;
    if (!kept) return;
    setText(kept);
    setRestored((count) => count + 1);
  }, [key]);

  const changeText = useCallback(
    (next: string) => {
      setText(next);
      if (key) save(key, next);
    },
    [key],
  );

  return { text, setText: changeText, restored };
}
