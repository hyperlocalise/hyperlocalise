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

import { UnicornIcon } from "./unicorn-icon";

/** The Hyperlocalise agent's picture beside its name, where a person has their own. */
export function AgentAvatar({ className = "size-6" }: { className?: string }) {
  return (
    <Avatar size="sm" className={className}>
      <AvatarFallback>
        <UnicornIcon className="size-[70%]" />
      </AvatarFallback>
    </Avatar>
  );
}
