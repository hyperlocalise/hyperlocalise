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
import { Avatar, AvatarFallback, AvatarImage, type AvatarSize } from "@/components/ui/avatar";
import { identityInitials } from "@/lib/primitives/identity-visuals";

export type Person = {
  /** Gives the person the same color everywhere. Falls back to the name. */
  userId?: string | null;
  name: string;
  avatarUrl?: string | null;
};

/**
 * Someone's picture, or their initials in their own color. It goes before their name, which is what
 * a screen reader reads.
 */
export function PersonAvatar({
  userId,
  name,
  avatarUrl,
  size = "sm",
}: Person & { size?: AvatarSize }) {
  return (
    <Avatar size={size} aria-hidden>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback identity={userId || name}>{identityInitials(name)}</AvatarFallback>
    </Avatar>
  );
}
