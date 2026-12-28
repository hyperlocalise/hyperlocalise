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
import { useState } from "react";

import { cn } from "@/lib/primitives/cn";

import { FlagEmoji, LanguageList } from "./language";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { VisuallyHidden } from "./visually-hidden";

/** An emoji, or the languages the agent took on. */
export type Reaction = { emoji: string } | { locales: readonly string[] };

const SHOWN_LANGUAGES = 3;

function reactionKey(reaction: Reaction) {
  return "emoji" in reaction ? reaction.emoji : reaction.locales.join(" ");
}

/**
 * What the agent put on someone's message, in the `MessageFooter` of that message or under a
 * comment. One mark at a time: a new one takes the old one's place. Keep it mounted with `null`
 * while there is none, so that it can arrive and leave. A mark that is there from the start doesn't
 * move.
 */
export function MessageReaction({
  reaction,
  label,
  announce = false,
}: {
  reaction: Reaction | null;
  /** What it means, such as "Hyperlocalise took on French". Shown on hover and read aloud. */
  label: string;
  /** The message is being answered now, so screen readers hear when the mark changes. */
  announce?: boolean;
}) {
  const [firstKey] = useState(reaction ? reactionKey(reaction) : null);
  // Stays while it fades out.
  const [shown, setShown] = useState(reaction);
  if (reaction && (!shown || reactionKey(reaction) !== reactionKey(shown))) setShown(reaction);
  const key = shown ? reactionKey(shown) : null;

  return (
    <span
      data-slot="message-reaction"
      data-empty={reaction ? undefined : ""}
      className="relative inline-flex h-6 w-fit items-center rounded-full border border-border bg-background px-1.5 text-sm leading-none text-foreground shadow-xs transition-[opacity,scale,translate] duration-move ease-out-quint data-empty:pointer-events-none data-empty:opacity-0 data-empty:duration-exit motion-safe:data-empty:-translate-y-1 motion-safe:data-empty:scale-60"
      onTransitionEnd={() => {
        if (!reaction) setShown(null);
      }}
    >
      <VisuallyHidden aria-live={announce ? "polite" : undefined}>
        {reaction ? label : null}
      </VisuallyHidden>
      {shown ? (
        <span
          key={key}
          aria-hidden
          className={cn("inline-flex", key !== firstKey && "message-reaction-in")}
        >
          {"emoji" in shown ? (
            <Tooltip>
              <TooltipTrigger render={<span className="inline-flex" />}>
                <FlagEmoji>{shown.emoji}</FlagEmoji>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          ) : (
            <LanguageList locales={shown.locales} show="flag" limit={SHOWN_LANGUAGES} />
          )}
        </span>
      ) : null}
    </span>
  );
}
