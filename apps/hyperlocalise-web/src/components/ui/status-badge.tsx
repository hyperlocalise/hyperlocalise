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

import {
  CancelledIcon,
  DoneIcon,
  FailedIcon,
  InProgressIcon,
  NeedsReviewIcon,
  ProblemIcon,
  QueuedIcon,
} from "./app-icons";
import { Badge, type BadgeProps } from "./badge";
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

export type StatusBadgeProps = Omit<BadgeProps, "variant" | "intent" | "appearance"> & {
  status: StatusKind;
  /** The feature's own word for the status, such as "Waiting for review". */
  children: ReactNode;
};

/**
 * A status as a pale badge: its color, its circle and its name. In a narrow column, pass
 * `maxWidth="full"`: a name that doesn't fit is cut, and shows in full on hover.
 */
export function StatusBadge({ status, children, ...props }: StatusBadgeProps) {
  const { icon: Icon, intent } = STATUS_STYLES[status];
  const badge = { ...props, intent, appearance: "muted", "data-status": status } as const;
  if (props.maxWidth !== "full") {
    return (
      <Badge {...badge}>
        <Icon aria-hidden />
        {children}
      </Badge>
    );
  }
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger data-slot="badge" render={<Badge {...badge} />}>
        <Icon aria-hidden className="shrink-0" />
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
