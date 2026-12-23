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
import { cn } from "@/lib/primitives/cn";

/**
 * One tint per person, from hues far enough apart to tell at a glance. Red and blue are left out:
 * in the editor they mean an error and the person's own selection.
 *
 * - `fill`: a pale fill with dark text, and the reverse in dark mode, for initials.
 * - `mark`: a thin edge and a faint wash, for the string they are on.
 * - `flag`: a strong fill for their name in very small text, readable in both modes.
 */
const AUTHOR_TINTS = [
  {
    fill: "bg-category-2-muted text-category-2",
    mark: "border-category-2-solid bg-category-2-solid/8",
    flag: "bg-category-2 text-background",
  },
  {
    fill: "bg-category-4-muted text-category-4",
    mark: "border-category-4-solid bg-category-4-solid/8",
    flag: "bg-category-4 text-background",
  },
  {
    fill: "bg-category-3-muted text-category-3",
    mark: "border-category-3-solid bg-category-3-solid/8",
    flag: "bg-category-3 text-background",
  },
  {
    fill: "bg-category-5-muted text-category-5",
    mark: "border-category-5-solid bg-category-5-solid/8",
    flag: "bg-category-5 text-background",
  },
  {
    fill: "bg-category-6-muted text-category-6",
    mark: "border-category-6-solid bg-category-6-solid/8",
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
  return contentEditorPersonTint(identity).fill;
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
  className,
}: {
  author?: string | null;
  authorUserId?: string | null;
  className?: string;
}) {
  const name = author?.trim() ?? "";
  const identity = authorUserId || name;
  return (
    <Avatar size="sm" aria-hidden className={cn("mt-0.5", className)}>
      <AvatarFallback
        className={cn(
          "text-2xs font-semibold",
          identity ? contentEditorCommentAuthorTint(identity) : null,
        )}
      >
        {name ? contentEditorCommentAuthorInitials(name) : "?"}
      </AvatarFallback>
    </Avatar>
  );
}
