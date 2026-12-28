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
import type { ComponentProps, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";

import {
  CancelledIcon,
  DoneIcon,
  FailedIcon,
  InProgressIcon,
  NeedsReviewIcon,
  ProblemIcon,
  QueuedIcon,
} from "./app-icons";
import { withoutLayoutOverrides, type WithoutStyling } from "./layout/tokens";
import type { SemanticIntent } from "./semantic-intent";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/**
 * What a status means, whatever a feature calls it.
 *
 * - `queued`: not started, such as Queued, Draft or Untranslated.
 * - `running`: moving by itself or being worked on.
 * - `waiting`: a person has to do something, such as review it.
 * - `problem`: it went partly wrong, or needs a look.
 * - `failed`: it went wrong.
 * - `done`: it went well, or it is on, such as Approved, Live or Connected.
 * - `stopped`: it is over or off, such as Cancelled, Skipped, Archived or Revoked.
 */
export type StatusKind =
  | "queued"
  | "running"
  | "waiting"
  | "problem"
  | "failed"
  | "done"
  | "stopped";

/** The one color and icon of each kind. */
export const STATUS_STYLES = {
  queued: { icon: QueuedIcon, intent: "neutral", iconClassName: "text-neutral" },
  running: { icon: InProgressIcon, intent: "info", iconClassName: "text-info" },
  waiting: { icon: NeedsReviewIcon, intent: "warning", iconClassName: "text-warning" },
  problem: { icon: ProblemIcon, intent: "warning", iconClassName: "text-warning" },
  failed: { icon: FailedIcon, intent: "destructive", iconClassName: "text-destructive" },
  done: { icon: DoneIcon, intent: "success", iconClassName: "text-success" },
  stopped: { icon: CancelledIcon, intent: "neutral", iconClassName: "text-neutral" },
} as const satisfies Record<
  StatusKind,
  { icon: typeof QueuedIcon; intent: SemanticIntent; iconClassName: string }
>;

/** Statuses in the order to work on them, for sorting a list: what failed first, what is done last. */
const STATUS_ORDER: readonly StatusKind[] = [
  "failed",
  "problem",
  "waiting",
  "running",
  "queued",
  "done",
  "stopped",
];

export const statusSortValue = (status: StatusKind) => STATUS_ORDER.indexOf(status);

const statusBadgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center align-middle font-medium whitespace-nowrap text-foreground",
  {
    variants: {
      size: {
        default: "h-5 gap-1.5 text-xs [&>svg]:size-3.5",
        sm: "h-5 gap-1 text-2xs [&>svg]:size-3.5",
        /** 16px high, for a line of small text. */
        xs: "h-4 gap-1 text-2xs leading-none [&>svg]:size-3.5",
      },
      /** For values that arrive in lower case, such as a status from an API. */
      capitalization: {
        default: "",
        capitalize: "capitalize",
      },
      /** `full` keeps a long name inside its container. */
      maxWidth: {
        none: "",
        full: "max-w-full min-w-0 shrink",
      },
    },
    defaultVariants: { size: "default" },
  },
);

export type StatusBadgeProps = WithoutStyling<ComponentProps<"span">> &
  Omit<VariantProps<typeof statusBadgeVariants>, "class" | "className"> & {
    status: StatusKind;
    /** The feature's own word for the status, such as "Waiting for review". */
    children: ReactNode;
  };

/**
 * A status as its circle and its name. Only the circle has a color, and there is no box around
 * them. In a narrow column, pass `maxWidth="full"`: a name that doesn't fit is cut, and shows in
 * full on hover.
 */
export function StatusBadge({
  status,
  size,
  capitalization,
  maxWidth,
  children,
  ...props
}: StatusBadgeProps) {
  const { icon: Icon, iconClassName } = STATUS_STYLES[status];
  const badge = {
    ...withoutLayoutOverrides(props),
    "data-slot": "status-badge",
    "data-status": status,
    className: statusBadgeVariants({ size, capitalization, maxWidth }),
  };
  const icon = <Icon aria-hidden className={cn("shrink-0", iconClassName)} />;
  if (maxWidth !== "full") {
    return (
      <span {...badge}>
        {icon}
        {children}
      </span>
    );
  }
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger data-slot="status-badge" render={<span {...badge} />}>
        {icon}
        <span className="truncate">{children}</span>
      </TooltipTrigger>
      <TooltipContent>{children}</TooltipContent>
    </Tooltip>
  );
}

export type StatusMarkProps = {
  status: StatusKind;
  /** Says the status to screen readers. Leave it out only when text beside the mark says it. */
  label?: string;
  /** `small` is 14px. `medium` is 16px. */
  size?: "small" | "medium";
};

/** The circle of a status without its name, for narrow rows. Show the name on hover. */
export function StatusMark({ status, label, size = "medium" }: StatusMarkProps) {
  const { icon: Icon, iconClassName } = STATUS_STYLES[status];
  return (
    <Icon
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      data-slot="status-mark"
      data-status={status}
      className={cn("shrink-0", size === "small" ? "size-3.5" : "size-4", iconClassName)}
    />
  );
}
