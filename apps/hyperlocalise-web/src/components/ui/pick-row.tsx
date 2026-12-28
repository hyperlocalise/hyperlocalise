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
import { useId, type ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";

/**
 * One thing to tick in the list of a dialog: a person, a project or a page. All of the row ticks
 * it. Put rows in a `PickList`. For a few values in a line of properties, use `PropertyMenu`.
 */
export function PickRow({
  checked,
  disabled = false,
  onCheckedChange,
  leading,
  title,
  detail,
  problem,
  trailing,
  children,
}: {
  checked: boolean;
  /** It can't be chosen. Say why in `trailing` or `detail`. */
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The picture to know it by, such as an avatar or an icon. */
  leading?: ReactNode;
  /** Wraps when it is long. */
  title: ReactNode;
  /** A quiet second line, such as an email or a path in a `MiddleCutText`. */
  detail?: ReactNode;
  /** What went wrong with it before, in red. */
  problem?: ReactNode;
  /** Its state, as a `StatusBadge` or a word. */
  trailing?: ReactNode;
  /** More about it, under the text. Clicks in here don't tick the row. */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="listitem"
      data-slot="pick-row"
      className="rounded-md px-2 text-sm hover:bg-accent-muted"
    >
      <label
        htmlFor={id}
        className="flex cursor-pointer items-start gap-3 py-2 has-[[data-disabled]]:cursor-default"
      >
        <Checkbox
          id={id}
          align="text"
          checked={checked}
          disabled={disabled}
          onCheckedChange={(next) => onCheckedChange(next === true)}
        />
        {leading ? <span className="flex shrink-0">{leading}</span> : null}
        <span className="min-w-0 flex-1">
          <span dir="auto" lang="" className="block text-start font-medium wrap-anywhere">
            {title}
          </span>
          {detail ? (
            <span className="block min-w-0 text-xs wrap-anywhere text-muted-foreground">
              {detail}
            </span>
          ) : null}
          {problem ? (
            <span className="block text-xs wrap-anywhere text-destructive">{problem}</span>
          ) : null}
        </span>
        {trailing ? <span className="flex shrink-0 text-xs">{trailing}</span> : null}
      </label>
      {children ? (
        // Lines up with the title: 16px of checkbox and a gap of 12px.
        <div className="ps-7 pb-2">{children}</div>
      ) : null}
    </div>
  );
}

/** The rows of a dialog that picks from a list. Rows reach 8px past the text above them. */
export function PickList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="list" aria-label={label} className="-mx-2 flex flex-col gap-0.5">
      {children}
    </div>
  );
}
