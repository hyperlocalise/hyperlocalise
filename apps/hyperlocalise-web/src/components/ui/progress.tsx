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

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  WithoutStyling<React.ComponentProps<T>>,
  "children"
> & {
  children?: React.ReactNode;
};

const TONES = {
  primary: "bg-primary-solid",
  positive: "bg-success-solid",
  critical: "bg-destructive-solid",
  /** For a row whose icon already carries the colour. */
  neutral: "bg-subtle-foreground",
} as const;

const SIZES = { medium: "h-1.5", large: "h-2", xlarge: "h-3" } as const;

/** `AgentProgress` shares these, so a list can switch between both bars without a jump. */
export const progressWidthClassNames = { fill: "w-full", small: "w-20 sm:w-28" } as const;

export type ProgressWidth = keyof typeof progressWidthClassNames;

type ProgressProps = SlotProps<typeof SDK.Progress> & {
  /** How thick the bar is. */
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
  /** `small` is for a bar inside a row, next to other things. */
  width?: ProgressWidth;
};

/**
 * How far along a running task is. Pass `value={null}` while that is unknown. For work people start
 * and wait for, use `OperationProgress`. When nothing is running, use `Meter`.
 */
function Progress({
  children,
  value,
  size = "xlarge",
  tone = "primary",
  width = "fill",
  ...props
}: ProgressProps) {
  return (
    <SDK.Progress
      {...withoutLayoutOverrides(props)}
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", progressWidthClassNames[width])}
    >
      {children}
      <SDK.ProgressTrack
        data-slot="progress-track"
        className={cn(
          "relative flex w-full items-center overflow-x-hidden rounded-lg bg-muted",
          SIZES[size],
        )}
      >
        <SDK.ProgressIndicator
          data-slot="progress-indicator"
          className={cn(
            "h-full transition-[width] duration-progress ease-out-quint data-indeterminate:w-1/4 data-indeterminate:animate-pulse motion-reduce:transition-none",
            TONES[tone],
          )}
        />
      </SDK.ProgressTrack>
    </SDK.Progress>
  );
}

function ProgressLabel(props: SlotProps<typeof SDK.ProgressLabel>) {
  return (
    <SDK.ProgressLabel
      {...withoutLayoutOverrides(props)}
      data-slot="progress-label"
      className="text-sm font-medium"
    />
  );
}

function ProgressValue(props: SlotProps<typeof SDK.ProgressValue>) {
  return (
    <SDK.ProgressValue
      {...withoutLayoutOverrides(props)}
      data-slot="progress-value"
      className="ms-auto text-sm text-muted-foreground tabular-nums"
    />
  );
}

export { Progress, ProgressLabel, ProgressValue };
