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
import * as React from "react";
import * as SDK from "@ui-sdk/react/segmented-control";
import { cva } from "class-variance-authority";

import { buttonVariants } from "@/components/ui/button";

import { cn } from "@/lib/primitives/cn";

import { withoutLayoutOverrides, type WithoutStyling } from "./layout/tokens";

type SegmentedControlVariant = "tray" | "pill" | "outline";
type SegmentedControlSize = "xs" | "compact" | "default";

const segmentedControlVariants = cva(
  "group/segmented-control inline-flex w-fit max-w-fit flex-wrap items-center",
  {
    variants: {
      variant: {
        /** Joined options in a muted tray. The chosen one is raised. */
        tray: "relative isolate gap-0.5 rounded-lg bg-muted",
        /** Separate round options, for the views at the top of a list. */
        pill: "gap-1.5",
        /** Separate outlined options, for a setting in a form. */
        outline: "gap-1.5",
      },
      size: { xs: "", compact: "", default: "" },
    },
    compoundVariants: [
      { variant: "tray", size: ["xs", "compact"], class: "p-0.5" },
      { variant: "tray", size: "default", class: "p-[3px]" },
    ],
  },
);

const trayItemVariants = cva(
  "relative touch-area inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors duration-feedback group-data-instant/segmented-control:transition-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-checked:text-foreground [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      size: {
        xs: "h-5 px-2 text-xs",
        compact: "h-6 px-2.5 text-xs",
        default: "h-[30px] px-3 text-sm",
      },
    },
  },
);

const SEPARATE_ITEM_CLASS = {
  pill: "text-sm data-checked:border-transparent data-checked:bg-accent data-checked:text-foreground",
  outline:
    "data-checked:border-primary data-checked:bg-primary-muted data-checked:text-primary data-checked:hover:bg-primary-muted data-checked:hover:text-primary",
} as const;

const SegmentedControlContext = React.createContext<{
  variant: SegmentedControlVariant;
  size: SegmentedControlSize;
}>({ variant: "tray", size: "default" });

type SegmentedControlProps<Value extends string> = WithoutStyling<
  Omit<
    React.ComponentProps<typeof SDK.SegmentedControl<Value>>,
    "onValueChange" | "orientation" | "render" | "children"
  >
> & {
  variant?: SegmentedControlVariant;
  size?: SegmentedControlSize;
  onValueChange?: (value: Value) => void;
  children: React.ReactNode;
};

/**
 * Switches between two to five short options, one always chosen. Name it with `aria-label` or
 * `aria-labelledby`. Use `Tabs` when each option owns a panel of the page, `ToggleGroup` when
 * several can be on, and `RadioGroup` when options need a description.
 */
function SegmentedControl<Value extends string>({
  variant = "tray",
  size = "default",
  onValueChange,
  children,
  ...props
}: SegmentedControlProps<Value>) {
  // The chosen look slides or fades in for a click and jumps for the arrow keys, which people hold down.
  const [instant, setInstant] = React.useState(false);
  const context = React.useMemo(() => ({ variant, size }), [variant, size]);

  return (
    <SegmentedControlContext value={context}>
      <SDK.SegmentedControl<Value>
        data-slot="segmented-control"
        data-variant={variant}
        data-instant={instant ? "" : undefined}
        {...withoutLayoutOverrides(props)}
        onValueChange={(value, details) => {
          setInstant(details.reason !== "item-press");
          if (value !== null) onValueChange?.(value);
        }}
        className={segmentedControlVariants({ variant, size })}
      >
        {variant === "tray" ? (
          // oxlint-disable-next-line hyperlocalise/start-end-classes -- It moves to a measured place.
          <SDK.SegmentedControlIndicator className="absolute top-0 left-0 -z-10 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) translate-x-(--segmented-control-indicator-left) translate-y-(--segmented-control-indicator-top) rounded-md bg-background shadow-resting dark:bg-input/30 transition-[translate,width,height] duration-move ease-out-quint not-data-visible:hidden group-data-instant/segmented-control:transition-none data-[activation-direction=none]:transition-none motion-reduce:transition-none" />
        ) : null}
        {children}
      </SDK.SegmentedControl>
    </SegmentedControlContext>
  );
}

/** One option. An option that shows only an icon needs an `aria-label`. */
function SegmentedControlItem(
  props: WithoutStyling<Omit<React.ComponentProps<typeof SDK.SegmentedControlItem>, "render">>,
) {
  const { variant, size } = React.useContext(SegmentedControlContext);
  return (
    <SDK.SegmentedControlItem
      data-slot="segmented-control-item"
      {...withoutLayoutOverrides(props)}
      className={
        variant === "tray"
          ? trayItemVariants({ size })
          : // Without `cn` the button's own corners, border and background win over the variant's.
            cn(
              buttonVariants({ variant, size: size === "default" ? "sm" : size }),
              SEPARATE_ITEM_CLASS[variant],
              "group-data-instant/segmented-control:transition-none",
            )
      }
    />
  );
}

export { SegmentedControl, SegmentedControlItem };
