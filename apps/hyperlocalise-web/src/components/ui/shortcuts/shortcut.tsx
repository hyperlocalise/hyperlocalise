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
import { Fragment, type ComponentProps } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import { activeKeys, joinKeyCaps, shortcutCaps } from "./shortcut-keys";
import { shortcutStore } from "./shortcut-store";
import { shortcutsMessages as messages } from "./shortcuts.messages";

function Presses({ presses, ...props }: { presses: string[][] } & ComponentProps<"kbd">) {
  return (
    <KbdGroup {...props}>
      {presses.map((caps, index) => (
        <Fragment key={index}>
          {index > 0 ? (
            <span className="font-sans text-xs opacity-70">
              <FormattedMessage {...messages.followedBy} />
            </span>
          ) : null}
          {caps.map((cap) => (
            <Kbd key={cap}>{cap}</Kbd>
          ))}
        </Fragment>
      ))}
    </KbdGroup>
  );
}

/**
 * The keys of a shortcut, for a tooltip, a button or a row. Shows nothing for a single key while
 * those are turned off, so a hint never promises a key that does nothing.
 */
export const Shortcut = observer(function Shortcut({
  keys,
  all = false,
  ...props
}: Omit<ComponentProps<"kbd">, "children"> & {
  /** `"mod+k"`, `"mod+/ ?"` for either, or `"g>i"` for one key after the other. */
  keys: string;
  /** Shows every way to run it, not only the first. */
  all?: boolean;
}) {
  const isMac = useIsMac();
  const alternatives = shortcutCaps(activeKeys(keys, shortcutStore.singleKeysEnabled), isMac);
  if (alternatives.length === 0) {
    return null;
  }
  if (!all) {
    return <Presses presses={alternatives[0]!} {...props} />;
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      {alternatives.map((presses, index) => (
        <Fragment key={index}>
          {index > 0 ? (
            <span className="text-xs text-subtle-foreground">
              <FormattedMessage {...messages.or} />
            </span>
          ) : null}
          <Presses presses={presses} {...props} />
        </Fragment>
      ))}
    </span>
  );
});

const PLACEMENT_CLASS = {
  corner: "-top-2 -end-2",
  /** For controls in a row, where corner badges would cover the neighbour. */
  below: "top-full left-1/2 mt-1 -translate-x-1/2",
} as const;

/**
 * A badge with the keys of the control it sits in, shown while Ctrl or Cmd is held. The control, or
 * a wrapper around it, must be `relative`. Appears at once: people hold a key to see it.
 */
export const ShortcutHint = observer(function ShortcutHint({
  keys,
  placement = "corner",
  className,
  ...props
}: Omit<ComponentProps<"kbd">, "children"> & {
  keys: string;
  placement?: keyof typeof PLACEMENT_CLASS;
}) {
  const isMac = useIsMac();
  const presses = shortcutCaps(activeKeys(keys, shortcutStore.singleKeysEnabled), isMac)[0];
  if (!shortcutStore.revealed || !presses) {
    return null;
  }
  return (
    <Kbd
      aria-hidden="true"
      data-shortcut-hint={keys}
      className={cn(
        "absolute z-popover h-4 min-w-4 rounded-sm bg-foreground px-1 font-mono text-2xs leading-none whitespace-nowrap text-background shadow-resting ring-1 ring-background",
        PLACEMENT_CLASS[placement],
        className,
      )}
      {...props}
    >
      {presses.map((caps) => joinKeyCaps(caps, isMac)).join(" ")}
    </Kbd>
  );
});
