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
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

const CONTROL_CLASS_NAMES = {
  inline: "flex shrink-0 items-center gap-2",
  // A long value is cut off before it squeezes the label.
  select: "flex min-w-0 items-center gap-2 sm:max-w-1/2 sm:shrink-0",
  field:
    "flex w-full min-w-0 items-center gap-2 sm:w-auto sm:max-w-full sm:shrink-0 sm:grow sm:basis-80",
  below: "w-full min-w-0",
} as const;

export function SettingsItem({
  start,
  label,
  done,
  description,
  note,
  htmlFor,
  control = "inline",
  children,
  className,
}: {
  /** Before the label, such as the `SortableHandle` of a list that people put in order. */
  start?: ReactNode;
  label: ReactNode;
  /** The `markAt()` of `useDoneMark`, beside the label so that the control keeps its width. */
  done?: ReactNode;
  description?: ReactNode;
  /** Shown under the description, such as why the value couldn't be saved. */
  note?: ReactNode;
  htmlFor?: string;
  /**
   * Where the control goes. `inline`, for a switch or a button, is always beside the label.
   * `select` and `field` go under it on a phone, and `field` is as wide as a text field needs.
   * `below` always has a line of its own, for long text.
   */
  control?: keyof typeof CONTROL_CLASS_NAMES;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex w-full justify-between border-t border-border py-4",
        control === "inline" && "items-center gap-6",
        control === "below" && "flex-col gap-3",
        (control === "select" || control === "field") &&
          "flex-col gap-3 sm:flex-row sm:items-center sm:gap-x-6",
        // The field goes under its label where both don't fit, such as beside an open side panel.
        control === "field" && "sm:flex-wrap sm:*:first:grow-999 sm:*:first:basis-60",
        className,
      )}
    >
      <SettingsItemText start={start}>
        <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
              {label}
            </label>
          ) : (
            <Text tagName="span" size="small" weight="medium" tone="content">
              {label}
            </Text>
          )}
          {done}
        </Box>
        {description ? (
          <Text size="small" tone="subtle">
            {description}
          </Text>
        ) : null}
        {note ? <Box paddingTop="0.5u">{note}</Box> : null}
      </SettingsItemText>
      {children ? <div className={CONTROL_CLASS_NAMES[control]}>{children}</div> : null}
    </div>
  );
}

function SettingsItemText({ start, children }: { start: ReactNode; children: ReactNode }) {
  const text = (
    <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.5u">
      {children}
    </Box>
  );
  if (!start) return text;
  return (
    <Box display="flex" minWidth="0" flexSize="grow" alignY="center" spacing="1u">
      {start}
      {text}
    </Box>
  );
}
