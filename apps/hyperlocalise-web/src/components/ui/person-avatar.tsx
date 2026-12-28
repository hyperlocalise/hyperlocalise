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
import type { ReactNode } from "react";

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
 * a screen reader reads. Set `alone` where no name is shown.
 */
export function PersonAvatar({
  userId,
  name,
  avatarUrl,
  size = "sm",
  badge,
  alone = false,
}: Person & {
  size?: AvatarSize;
  /** An `AvatarBadge` with the icon of what the person did. */
  badge?: ReactNode;
  /** No name stands beside it, so a screen reader reads the name here. */
  alone?: boolean;
}) {
  return (
    <Avatar
      size={size}
      {...(alone ? { role: "img", "aria-label": name } : { "aria-hidden": true })}
    >
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback identity={userId || name}>{identityInitials(name)}</AvatarFallback>
      {badge}
    </Avatar>
  );
}
