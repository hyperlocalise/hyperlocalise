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
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { contentEditorPersonTint } from "./person-avatar";
import { useContentEditorLiveEditing } from "./live-editing";
import { contentEditorPresenceMessages as messages } from "./presence.messages";
import { usePresenceNames } from "./use-presence-names";

/**
 * Marks the string someone else is on: a bar like their caret at its start, a faint wash, and a flag
 * with their name. It is quieter than the person's own focus ring, and does not look like an error.
 * On an input, the bar stands just outside and there is no wash: the person's own focus ring and
 * text stay clear when both are in it.
 *
 * It covers its nearest positioned ancestor and takes no room, so nothing moves as people come and
 * go. Text that someone else has just replaced is tinted for a moment.
 */
export const ContentEditorPresenceMarker = observer(function ContentEditorPresenceMarker({
  segmentIds,
  targetLocale,
  tag = "below",
  isInput = false,
  className,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
  /** Where the name sits: under the field's start, or in the corner of a cell that clips it. */
  tag?: "below" | "corner";
  /** Around an input, which the person can be in as well, rather than a preview of the text. */
  isInput?: boolean;
  className?: string;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const intl = useIntl();
  const { nameOf, namesOf } = usePresenceNames();
  const liveSync = useContentEditorLiveEditing();
  const people = liveSync?.presence.peopleOn(segmentIds, targetLocale) ?? [];
  const highlight = liveSync?.edits.conflicts.isHighlighted(segmentIds, targetLocale) ? (
    <div
      aria-hidden
      data-slot="change-highlight"
      className={cn(
        // oxlint-disable-next-line hyperlocalise/motion-tokens, hyperlocalise/semantic-colors -- It lies over the text and fades slowly, so people see what changed.
        "pointer-events-none absolute inset-0 z-10 animate-out rounded-lg bg-primary/20 delay-700 duration-1000 fill-mode-forwards fade-out-0",
        className,
      )}
    />
  ) : null;
  const [first] = people;
  if (!first) return highlight;
  const tint = contentEditorPersonTint(first.userId);
  const names = namesOf(people);
  return (
    <>
      {highlight}
      <div
        data-slot="presence-marker"
        className={cn(
          "pointer-events-none absolute inset-0 z-20 animate-in border-s-2 duration-enter ease-out-quint fade-in-0",
          tint.bar,
          isInput ? "-start-1.5" : cn("rounded-e-sm", tint.wash),
          className,
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute flex h-3.5 max-w-[min(10rem,80%)] items-center gap-1 px-1 text-[0.625rem] leading-none font-medium",
            // The flag hangs from the end of the bar, so a sticky header never covers the first row's.
            tag === "below"
              ? "-start-0.5 -bottom-3 rounded-sm rounded-ss-none"
              : "end-0 top-0 rounded-es-sm",
            tint.flag,
          )}
        >
          <Text tagName="span" dir="auto" lang="" lineClamp={1} size="inherit">
            {nameOf(first)}
          </Text>
          {people.length > 1 ? (
            <Text tagName="span" size="inherit">
              {intl.formatMessage(messages.more, { count: people.length - 1 })}
            </Text>
          ) : null}
        </span>
        <VisuallyHidden>
          {intl.formatMessage(messages.onString, { names, count: people.length })}
        </VisuallyHidden>
      </div>
    </>
  );
});
