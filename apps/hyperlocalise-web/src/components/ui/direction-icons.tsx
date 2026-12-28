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
/* oxlint-disable hyperlocalise/one-icon-per-meaning -- The turning icons are made from these. */
import type { IconProps } from "@phosphor-icons/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretLeftIcon,
  CaretRightIcon,
} from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/primitives/cn";

/*
 * Icons that point back or forward in the reading direction. They turn around in right-to-left
 * languages by themselves, so don't add `rtl:rotate-180`.
 */

/** An arrow to where the person came from. */
export function BackIcon({ className, ...props }: IconProps) {
  return <ArrowLeftIcon className={cn("rtl:rotate-180", className)} {...props} />;
}

/** An arrow to what comes next, or from an old value to a new one. */
export function ForwardIcon({ className, ...props }: IconProps) {
  return <ArrowRightIcon className={cn("rtl:rotate-180", className)} {...props} />;
}

/** The previous page, month or item. */
export function PreviousIcon({ className, ...props }: IconProps) {
  return <CaretLeftIcon className={cn("rtl:rotate-180", className)} {...props} />;
}

/** The next page, month or item, or the page that a row opens. */
export function NextIcon({ className, ...props }: IconProps) {
  return <CaretRightIcon className={cn("rtl:rotate-180", className)} {...props} />;
}

/**
 * Points forward while a section is closed and down once it is open. Without `open` it follows
 * the `aria-expanded` of the parent with the `group` class.
 */
export function DisclosureIcon({ className, open, ...props }: IconProps & { open?: boolean }) {
  return (
    <CaretRightIcon
      className={cn(
        "transition-transform motion-reduce:transition-none",
        open ? "rotate-90" : "rtl:rotate-180",
        open === undefined && "group-aria-expanded:rotate-90 rtl:group-aria-expanded:rotate-90",
        className,
      )}
      {...props}
    />
  );
}
