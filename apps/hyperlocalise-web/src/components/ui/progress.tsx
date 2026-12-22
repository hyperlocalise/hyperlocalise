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

function Progress({ className, children, value, ...props }: SlotProps<typeof SDK.Progress>) {
  return (
    <SDK.Progress
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator />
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
      className={cn("h-full bg-primary-solid transition-[width]", className)}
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
