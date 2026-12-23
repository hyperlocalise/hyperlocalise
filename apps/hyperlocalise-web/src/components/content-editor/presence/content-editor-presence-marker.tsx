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

import { contentEditorPersonTint } from "../editor/content-editor-comment-avatar";
import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { contentEditorPresenceMessages as messages } from "./content-editor-presence.messages";
import { usePresenceNames } from "./use-presence-names";

/**
 * A border in the colour of the person who is on a string, with their name. It covers its nearest
 * positioned ancestor and takes no room, so nothing moves as people come and go. Text that someone
 * else has just replaced is tinted for a moment in the same way.
 */
export const ContentEditorPresenceMarker = observer(function ContentEditorPresenceMarker({
  segmentIds,
  targetLocale,
  tag = "above",
  className,
}: {
  segmentIds: readonly string[];
  targetLocale: string;
  /** Where the name sits: over the top edge of a field, or in the corner of a table cell. */
  tag?: "above" | "corner";
  className?: string;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const intl = useIntl();
  const { nameOf, namesOf } = usePresenceNames();
  const liveSync = useContentEditorLiveSync();
  const people = liveSync?.presence.peopleOn(segmentIds, targetLocale) ?? [];
  const highlight = liveSync?.edits.conflicts.isHighlighted(segmentIds, targetLocale) ? (
    <div
      aria-hidden
      data-slot="change-highlight"
      className={cn(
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
          "pointer-events-none absolute z-20 rounded-lg border-2",
          tag === "above" ? "-inset-0.5" : "inset-0",
          tint.border,
          className,
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute flex h-4 max-w-[min(10rem,80%)] items-center gap-1 px-1.5 text-[0.625rem] leading-none font-medium",
            tag === "above" ? "end-2 -top-2.5 rounded-sm" : "end-0 top-0 rounded-es-sm",
            tint.fill,
          )}
        >
          <Text tagName="span" dir="auto" lineClamp={1} size="inherit">
            {nameOf(first)}
          </Text>
          {people.length > 1 ? (
            <span>{intl.formatMessage(messages.more, { count: people.length - 1 })}</span>
          ) : null}
        </span>
        <VisuallyHidden>
          {intl.formatMessage(messages.onString, { names, count: people.length })}
        </VisuallyHidden>
      </div>
    </>
  );
});
