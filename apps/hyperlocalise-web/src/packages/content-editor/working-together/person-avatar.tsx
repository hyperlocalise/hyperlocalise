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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

/**
 * One tint per person, from hues far enough apart to tell at a glance. Red and blue are left out:
 * in the editor they mean an error and the person's own selection.
 *
 * - `tone`: for the initials in their avatar.
 * - `bar` and `wash`: a thin edge and a faint fill, for the string they are on.
 * - `flag`: a strong fill for their name in very small text, readable in both modes.
 */
const AUTHOR_TINTS = [
  {
    tone: "category2",
    bar: "border-category-2-solid",
    wash: "bg-category-2-solid/8",
    flag: "bg-category-2 text-background",
  },
  {
    tone: "category4",
    bar: "border-category-4-solid",
    wash: "bg-category-4-solid/8",
    flag: "bg-category-4 text-background",
  },
  {
    tone: "category3",
    bar: "border-category-3-solid",
    wash: "bg-category-3-solid/8",
    flag: "bg-category-3 text-background",
  },
  {
    tone: "category5",
    bar: "border-category-5-solid",
    wash: "bg-category-5-solid/8",
    flag: "bg-category-5 text-background",
  },
  {
    tone: "category6",
    bar: "border-category-6-solid",
    wash: "bg-category-6-solid/8",
    flag: "bg-category-6 text-background",
  },
] as const;

/** The same person always gets the same tint, keyed by their user id where there is one. */
export function contentEditorPersonTint(identity: string) {
  let hash = 0;
  for (const character of identity) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return AUTHOR_TINTS[hash % AUTHOR_TINTS.length]!;
}

export function contentEditorCommentAuthorTint(identity: string) {
  return contentEditorPersonTint(identity).tone;
}

/** Up to two initials: "Linh Tran" → "LT", "sam" → "S". */
export function contentEditorCommentAuthorInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? "")
    .join("");
}

/** A comment author's initials in their own colour. The name beside it is what readers hear. */
export function ContentEditorCommentAvatar({
  author,
  authorUserId,
}: {
  author?: string | null;
  authorUserId?: string | null;
}) {
  const name = author?.trim() ?? "";
  const identity = authorUserId || name;
  return (
    <Avatar size="sm" aria-hidden>
      {/* The five colors of the people in the editor, the same as their cursors. */}
      {/* oxlint-disable-next-line hyperlocalise/person-avatar */}
      <AvatarFallback tone={identity ? contentEditorCommentAuthorTint(identity) : "muted"}>
        {name ? contentEditorCommentAuthorInitials(name) : "?"}
      </AvatarFallback>
    </Avatar>
  );
}
