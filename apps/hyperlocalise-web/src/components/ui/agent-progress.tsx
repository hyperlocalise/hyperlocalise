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
import { useEffect, useEffectEvent, type CSSProperties } from "react";
import * as SDK from "@ui-sdk/react/progress";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { progressWidthClassNames, type ProgressWidth } from "@/components/ui/progress";
import { cn } from "@/lib/primitives/cn";

// A 4 by 4 grid without its corners. Dots on one diagonal share a colour and light up together.
const DOTS = Array.from({ length: 16 }, (_, index) => ({
  column: index % 4,
  row: Math.floor(index / 4),
})).filter(({ column, row }) => !([0, 3].includes(column) && [0, 3].includes(row)));

const LOADER_SIZES = { small: "size-3.5", medium: "size-4" } as const;

/**
 * The rainbow mark for an agent that is working right now. Leave out `label` when the text
 * beside it already says so.
 */
export function AgentLoader({
  label,
  size = "medium",
}: {
  label?: string;
  /** `small` is 14px, for a status panel. `medium` is 16px. */
  size?: keyof typeof LOADER_SIZES;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("agent-dots shrink-0", LOADER_SIZES[size])}
    >
      {DOTS.map(({ column, row }) => (
        <circle
          key={`${column}-${row}`}
          cx={2.75 + column * 3.5}
          cy={2.75 + row * 3.5}
          r="1.25"
          style={
            {
              "--agent-dot-color": `var(--agent-rainbow-${column + row})`,
              "--agent-dot-step": column + row,
            } as CSSProperties
          }
        />
      ))}
    </svg>
  );
}

function TrottingUnicorn() {
  return (
    <span className="agent-trot block">
      {/* The drawing faces left, so it turns round to face where the work is going. */}
      <UnicornIcon className="block size-5 -scale-x-100 rtl:scale-x-100" />
    </span>
  );
}

/**
 * How far an agent has got. `value` must be a real percentage: the unicorn never moves on a timer.
 * Pass `null` while there is nothing to count, for a short trail with no track. For work that isn't an
 * agent's, use `Progress` or `OperationProgress`.
 */
export function AgentProgress({
  value,
  unicorn = true,
  width = "fill",
  ...props
}: {
  value: number | null;
  /** Turn off for long lists, where a few unicorns are enough. */
  unicorn?: boolean;
  /** `small` is for a bar inside a row. The trail for `null` always has the same length. */
  width?: ProgressWidth;
  "aria-label": string;
}) {
  if (value === null) {
    return (
      <SDK.Progress
        {...withoutLayoutOverrides(props)}
        value={null}
        data-slot="agent-progress"
        className="flex h-5 items-center"
      >
        <span aria-hidden className="agent-rainbow agent-trail h-1.5 w-12 rounded-s-full" />
        <span aria-hidden className="-ms-2">
          <TrottingUnicorn />
        </span>
      </SDK.Progress>
    );
  }

  return (
    <SDK.Progress
      {...withoutLayoutOverrides(props)}
      value={value}
      data-slot="agent-progress"
      className={cn("relative block", progressWidthClassNames[width])}
    >
      <SDK.ProgressTrack className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <SDK.ProgressIndicator className="agent-rainbow block h-full rounded-full transition-[width] duration-progress ease-out-quint motion-reduce:transition-none" />
      </SDK.ProgressTrack>
      {unicorn ? (
        <span
          aria-hidden
          className="agent-rider pointer-events-none absolute -top-2 block w-5"
          // Centred on the tip, but never past either end of the bar.
          style={{ insetInlineStart: `clamp(0px, calc(${value}% - 10px), calc(100% - 20px))` }}
        >
          <TrottingUnicorn />
        </span>
      ) : null}
    </SDK.Progress>
  );
}

/** Long enough to read one word, short enough that a list settles before the next look. */
const FINISH_MS = 2200;

/**
 * The end of an `AgentProgress`: the bar goes quiet, and the unicorn hops once at the end of it and
 * says `word`. Show it only when the agent finished while someone was watching, then call it done.
 */
export function AgentProgressFinish({
  word,
  lang,
  onDone,
  width = "fill",
  ...props
}: {
  /** "Done" in the language that was finished. Leave it out and the unicorn only hops. */
  word?: string | null;
  lang?: string;
  /** Time to go back to a plain `Progress`. */
  onDone: () => void;
  width?: ProgressWidth;
  "aria-label": string;
}) {
  const finish = useEffectEvent(onDone);
  useEffect(() => {
    const timer = window.setTimeout(() => finish(), FINISH_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <SDK.Progress
      {...withoutLayoutOverrides(props)}
      value={100}
      data-slot="agent-progress"
      className={cn("relative block", progressWidthClassNames[width])}
    >
      <SDK.ProgressTrack className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <SDK.ProgressIndicator className="block h-full rounded-full bg-subtle-foreground" />
      </SDK.ProgressTrack>
      <span
        aria-hidden
        className="pointer-events-none absolute end-0 -top-2 flex h-5 items-center gap-1"
      >
        {word ? (
          <span
            lang={lang}
            dir="auto"
            className="agent-say rounded-lg rounded-ee-xs border border-border bg-background px-1.5 text-xs leading-4.5 font-medium whitespace-nowrap text-foreground"
          >
            {word}
          </span>
        ) : null}
        <span className="agent-hop block">
          <UnicornIcon className="block size-5 -scale-x-100 rtl:scale-x-100" />
        </span>
      </span>
    </SDK.Progress>
  );
}
