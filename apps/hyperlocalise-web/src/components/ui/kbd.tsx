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

/**
 * A key to press, as it is written on the keyboard. For a shortcut of the app use `Shortcut`, which
 * shows the right keys for a Mac or a PC.
 */
function Kbd({ className, children, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    >
      <KeyOrder>{children}</KeyOrder>
    </kbd>
  );
}

function KbdGroup({ className, children, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    >
      <KeyOrder>{children}</KeyOrder>
    </kbd>
  );
}

export { Kbd, KbdGroup };
