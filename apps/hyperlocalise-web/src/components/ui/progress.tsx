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
import type * as React from "react";
import * as SDK from "@ui-sdk/react/progress";

import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

const TONES = {
  primary: "bg-primary-solid",
  positive: "bg-success-solid",
  critical: "bg-destructive-solid",
  /** For a row whose icon already carries the colour. */
  neutral: "bg-subtle-foreground",
} as const;

const SIZES = { medium: "h-1.5", large: "h-2", xlarge: "h-3" } as const;

type ProgressProps = SlotProps<typeof SDK.Progress> & {
  /** How thick the bar is. */
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
};

/**
 * How far along a running task is. Pass `value={null}` while that is unknown. For work people start
 * and wait for, use `OperationProgress`. When nothing is running, use `Meter`.
 */
function Progress({
  className,
  children,
  value,
  size = "xlarge",
  tone = "primary",
  ...props
}: ProgressProps) {
  return (
    <SDK.Progress
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      <ProgressTrack className={SIZES[size]}>
        <ProgressIndicator className={TONES[tone]} />
      </ProgressTrack>
    </SDK.Progress>
  );
}

function ProgressTrack({ className, ...props }: SlotProps<typeof SDK.ProgressTrack>) {
  return (
    <SDK.ProgressTrack
      className={cn(
        "relative flex h-3 w-full items-center overflow-x-hidden rounded-lg bg-muted",
        className,
      )}
      data-slot="progress-track"
      {...props}
    />
  );
}

function ProgressIndicator({ className, ...props }: SlotProps<typeof SDK.ProgressIndicator>) {
  return (
    <SDK.ProgressIndicator
      data-slot="progress-indicator"
      className={cn(
        "h-full bg-primary-solid transition-[width] duration-progress ease-out-quint data-indeterminate:w-1/4 data-indeterminate:animate-pulse motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

function ProgressLabel({ className, ...props }: SlotProps<typeof SDK.ProgressLabel>) {
  return (
    <SDK.ProgressLabel
      className={cn("text-sm font-medium", className)}
      data-slot="progress-label"
      {...props}
    />
  );
}

function ProgressValue({ className, ...props }: SlotProps<typeof SDK.ProgressValue>) {
  return (
    <SDK.ProgressValue
      className={cn("ms-auto text-sm text-muted-foreground tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue };
