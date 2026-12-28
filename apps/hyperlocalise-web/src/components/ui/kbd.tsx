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
import {
  hideBelowClassNames,
  type LayoutBreakpoint,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

/**
 * Keys read left to right in every language: without this, ⌘S turns into S⌘ on an Arabic page.
 * It wraps the keys, because `dir` on the element itself would also flip its start/end margins.
 */
function KeyOrder({ children }: { children: React.ReactNode }) {
  return (
    <span dir="ltr" className="inline-flex items-center [gap:inherit]">
      {children}
    </span>
  );
}

const kbdToneClassNames = {
  default: "bg-muted text-muted-foreground",
  onPrimary: "bg-primary-foreground/15 text-primary-foreground",
} as const;

export type KbdTone = keyof typeof kbdToneClassNames;

export type KbdProps = WithoutStyling<React.ComponentProps<"kbd">> & {
  /** `onPrimary` is for a key inside a primary button. A tooltip needs no tone. */
  tone?: KbdTone;
};

export type KbdGroupProps = WithoutStyling<React.ComponentProps<"kbd">> & {
  /** Hides the keys on small screens, where people rarely have a keyboard. */
  hideBelow?: LayoutBreakpoint;
};

/**
 * A key to press, as it is written on the keyboard. For a shortcut of the app use `Shortcut`, which
 * shows the right keys for a Mac or a PC.
 */
function Kbd({ tone = "default", children, ...props }: KbdProps) {
  return (
    <kbd
      {...withoutLayoutOverrides(props)}
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm px-1 font-sans text-xs font-medium select-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3.5",
        kbdToneClassNames[tone],
      )}
    >
      <KeyOrder>{children}</KeyOrder>
    </kbd>
  );
}

/** Keys that are pressed together, or one after another. */
function KbdGroup({ hideBelow, children, ...props }: KbdGroupProps) {
  return (
    <kbd
      {...withoutLayoutOverrides(props)}
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", hideBelow && hideBelowClassNames[hideBelow])}
    >
      <KeyOrder>{children}</KeyOrder>
    </kbd>
  );
}

export { Kbd, KbdGroup };
