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
 * One tint per person, from hues far enough apart to tell at a glance: a pale fill with dark text in light mode and the reverse in dark
 * mode, so the initials stay readable on either.
 */
const AUTHOR_TINTS = [
  "bg-sky-100 text-sky-800 dark:bg-sky-500/25 dark:text-sky-200",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200",
  "bg-rose-100 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-500/25 dark:text-violet-200",
  "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-500/25 dark:text-fuchsia-200",
] as const;

/** The same person always gets the same tint, keyed by their user id where there is one. */
export function contentEditorCommentAuthorTint(identity: string) {
  let hash = 0;
  for (const character of identity) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return AUTHOR_TINTS[hash % AUTHOR_TINTS.length];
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
          "text-[10px] font-semibold",
          identity ? contentEditorCommentAuthorTint(identity) : null,
        )}
      >
        {name ? contentEditorCommentAuthorInitials(name) : "?"}
      </AvatarFallback>
    </Avatar>
  );
}
