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

import { cn } from "@/lib/primitives/cn";

/*
 * Each step is wide enough for one more chip: 4.7rem for the last one, which shows its text, and
 * 1.9rem for each one under it, or for the count, which is as wide. Tailwind only finds classes that
 * are written out.
 */
const APPEARS = [
  "@min-[6.6rem]/chips:flex",
  "@min-[8.5rem]/chips:flex",
  "@min-[10.4rem]/chips:flex",
  "@min-[12.3rem]/chips:flex",
  "@min-[14.2rem]/chips:flex",
] as const;
const COUNT_APPEARS = [
  "@min-[8.5rem]/chips:inline",
  "@min-[10.4rem]/chips:inline",
  "@min-[12.3rem]/chips:inline",
  "@min-[14.2rem]/chips:inline",
] as const;
const COUNT_GOES = [
  "@min-[6.6rem]/chips:hidden",
  "@min-[8.5rem]/chips:hidden",
  "@min-[10.4rem]/chips:hidden",
  "@min-[12.3rem]/chips:hidden",
  "@min-[14.2rem]/chips:hidden",
] as const;
/** The next chip lies over it. Its text is cut off below the round corner of that chip. */
const COVERED = [
  "@min-[6.6rem]/chips:min-w-7.5 @min-[6.6rem]/chips:shrink-9999 @min-[6.6rem]/chips:[clip-path:inset(0_-0.625rem_0_0)] @min-[6.6rem]/chips:rtl:[clip-path:inset(0_0_0_-0.625rem)]",
  "@min-[8.5rem]/chips:min-w-7.5 @min-[8.5rem]/chips:shrink-9999 @min-[8.5rem]/chips:[clip-path:inset(0_-0.625rem_0_0)] @min-[8.5rem]/chips:rtl:[clip-path:inset(0_0_0_-0.625rem)]",
  "@min-[10.4rem]/chips:min-w-7.5 @min-[10.4rem]/chips:shrink-9999 @min-[10.4rem]/chips:[clip-path:inset(0_-0.625rem_0_0)] @min-[10.4rem]/chips:rtl:[clip-path:inset(0_0_0_-0.625rem)]",
  "@min-[12.3rem]/chips:min-w-7.5 @min-[12.3rem]/chips:shrink-9999 @min-[12.3rem]/chips:[clip-path:inset(0_-0.625rem_0_0)] @min-[12.3rem]/chips:rtl:[clip-path:inset(0_0_0_-0.625rem)]",
  "@min-[14.2rem]/chips:min-w-7.5 @min-[14.2rem]/chips:shrink-9999 @min-[14.2rem]/chips:[clip-path:inset(0_-0.625rem_0_0)] @min-[14.2rem]/chips:rtl:[clip-path:inset(0_0_0_-0.625rem)]",
] as const;
const COVERED_CHIP = [
  "@min-[6.6rem]/chips:shrink-0",
  "@min-[8.5rem]/chips:shrink-0",
  "@min-[10.4rem]/chips:shrink-0",
  "@min-[12.3rem]/chips:shrink-0",
  "@min-[14.2rem]/chips:shrink-0",
] as const;

/** The most chips a stack shows. The count has the others. */
export const CHIP_STACK_MAX = 5;

/**
 * Chips on one line, such as the languages of a job, that share the room there is. With less of it
 * they slide under each other, until only the picture shows, such as a flag. With less still, the
 * count takes over from the last ones. It follows the width of its column with CSS alone, so it
 * keeps up while a panel or the menu opens. Chips out of view are not laid out, for long lists.
 */
export function ChipStack({
  chips,
  renderCount,
}: {
  chips: readonly { id: string; content: ReactNode }[];
  /** How many chips are out of sight, such as "+3". */
  renderCount: (hidden: number) => ReactNode;
}) {
  const shown = chips.slice(0, CHIP_STACK_MAX);
  // The very last chip takes the room of the count, so it comes one step early.
  const stepOf = (index: number) => (index === chips.length - 1 ? index - 1 : index);

  return (
    <span
      data-slot="chip-stack"
      className="@container/chips flex w-full min-w-0 items-center overflow-hidden [contain-intrinsic-block-size:--spacing(5.5)] [content-visibility:auto]"
    >
      {shown.map(({ id, content }, index) => {
        const covered = index + 1 < shown.length ? stepOf(index + 1) : undefined;
        return (
          <span
            key={id}
            className={cn(
              "relative min-w-0 shrink",
              index === 0
                ? "flex"
                : [
                    "hidden transition-[opacity,translate] duration-feedback ease-out-quint motion-reduce:transition-opacity",
                    // Not when the page opens or a row is added: only while the width moves.
                    "in-data-reflowing:starting:-translate-x-1.5 in-data-reflowing:starting:opacity-0 rtl:in-data-reflowing:starting:translate-x-1.5",
                    APPEARS[stepOf(index)],
                  ],
              covered !== undefined && COVERED[covered],
            )}
          >
            <span
              className={cn(
                "inline-flex h-5.5 min-w-0 shrink items-center gap-1 overflow-hidden rounded-full border border-border bg-background ps-1.5 pe-2 text-xs whitespace-nowrap",
                covered !== undefined && COVERED_CHIP[covered],
                // Room for the next chip or the count.
                index < chips.length - 1 && "me-1",
              )}
            >
              {content}
            </span>
          </span>
        );
      })}
      {shown.map(({ id }, index) => {
        const hidden = chips.length - index - 1;
        const goes = index + 1 < CHIP_STACK_MAX ? stepOf(index + 1) : undefined;
        // It would go at the step where it comes.
        if (hidden === 0 || goes === index - 1) return null;
        return (
          <span
            key={id}
            className={cn(
              "shrink-0 text-xs tabular-nums",
              index > 0 && ["hidden", COUNT_APPEARS[index - 1]],
              goes !== undefined && COUNT_GOES[goes],
            )}
          >
            {renderCount(hidden)}
          </span>
        );
      })}
    </span>
  );
}
