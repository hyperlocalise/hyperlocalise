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
import { type VariantProps, cva } from "class-variance-authority";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { PadlockIcon } from "./app-icons";
import { lockedMessages as messages } from "./locked.messages";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { Text } from "./typography";

/**
 * Why something can't be changed.
 *
 * - `locked`: work on it is stopped, and a person can open it again, such as a locked string.
 * - `viewOnly`: this person may look but not change it, or it is changed in another product.
 */
export type LockedKind = "locked" | "viewOnly";

const ICON_CLASS_NAMES: Record<LockedKind, string> = {
  locked: "text-warning",
  viewOnly: "text-foreground",
};

const lockedLabelVariants = cva(
  "inline-flex w-fit shrink-0 items-center align-middle font-medium whitespace-nowrap text-foreground",
  {
    variants: {
      size: {
        default: "h-5 gap-1 text-xs",
        sm: "h-5 gap-1 text-2xs",
      },
    },
    defaultVariants: { size: "default" },
  },
);

/** The padlock alone, beside text that already says why. */
export function LockedIcon({
  kind,
  size = "default",
}: {
  kind: LockedKind;
  size?: "sm" | "default";
}) {
  return (
    <PadlockIcon
      aria-hidden
      data-slot="locked-icon"
      data-kind={kind}
      weight="fill"
      className={cn("shrink-0", size === "sm" ? "size-3.5" : "size-4", ICON_CLASS_NAMES[kind])}
    />
  );
}

/** The padlock and a word, for a row of statuses. */
export function LockedLabel({
  kind,
  size,
  children,
}: {
  kind: LockedKind;
  /** The word, such as "Locked" or "Not in your task". */
  children: ReactNode;
} & VariantProps<typeof lockedLabelVariants>) {
  return (
    <span data-slot="locked-label" className={lockedLabelVariants({ size })}>
      <LockedIcon kind={kind} size="sm" />
      {children}
    </span>
  );
}

/** The padlock in a list or a table, where a row has no room for words. The reason shows on hover. */
export function LockedMark({
  kind,
  reason,
}: {
  kind: LockedKind;
  /** A sentence that says why, and who can change it. */
  reason: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={reason}
            data-slot="locked-mark"
            className="inline-flex size-5 shrink-0 items-center justify-center"
          />
        }
      >
        <LockedIcon kind={kind} />
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Says that people can't change a page, a section or a form, and who can. It stands under the title
 * of what it is about, once. Show the values below it as plain text (`SwitchValue` for a switch), not
 * as faded controls.
 */
export function LockedNote({
  kind,
  title,
  action,
  placement = "inline",
  children,
}: {
  kind: LockedKind;
  /** The start of the line, in bold. "View only." when `kind` is `viewOnly`. */
  title?: ReactNode;
  /** What this person can do about it, such as an Unlock or a Restore button. */
  action?: ReactNode;
  /**
   * `floating` hangs below a row with `position: relative`, so the row keeps its height. A click on
   * its text goes to the row it covers.
   */
  placement?: "inline" | "floating";
  /** One short sentence: who can change it, or where. */
  children: ReactNode;
}) {
  return (
    <div
      data-slot="locked-note"
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border bg-background",
        placement === "floating"
          ? "pointer-events-none absolute end-2 top-full z-20 mt-1 w-fit max-w-full px-2 py-1 shadow-raised"
          : "min-h-9 w-full px-3 py-1.5",
      )}
    >
      <LockedIcon kind={kind} />
      <Text tagName="span" size="small" minWidth="0">
        {title || kind === "viewOnly" ? (
          <>
            <Text tagName="span" size="inherit" weight="medium">
              {title ?? <FormattedMessage {...messages.viewOnlyTitle} />}
            </Text>{" "}
          </>
        ) : null}
        {children}
      </Text>
      {action ? <span className="pointer-events-auto ms-auto flex shrink-0">{action}</span> : null}
    </div>
  );
}
