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
import { useIntl } from "react-intl";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { CircleNotchIcon, type IconProps } from "@phosphor-icons/react";
import { spinnerMessages } from "@/components/ui/spinner.messages";

/** The icon alone, for a component in `components/ui` that sets its own size. Features use `Spinner`. */
function SpinnerIcon({ className, ...props }: IconProps) {
  const intl = useIntl();

  return (
    <CircleNotchIcon
      role="status"
      aria-label={intl.formatMessage(spinnerMessages.loading)}
      className={cn("size-4 shrink-0 animate-spin motion-reduce:animate-pulse", className)}
      {...props}
    />
  );
}

const spinnerSizeClassNames = {
  xs: "size-3",
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
} as const;

export type SpinnerSize = keyof typeof spinnerSizeClassNames;

const spinnerToneClassNames = {
  /** The color of the text around it. */
  inherit: undefined,
  subtle: "text-muted-foreground",
} as const;

export type SpinnerTone = keyof typeof spinnerToneClassNames;

const spinnerPlacementClassNames = {
  inline: undefined,
  fieldEnd: "absolute end-2.5 top-1/2 -translate-y-1/2",
} as const;

type SpinnerProps = WithoutStyling<
  Omit<IconProps, "color" | "mirrored" | "ref" | "size" | "weight">
> & {
  /** `xs` is 12px, `sm` 14px, `md` 16px and `lg` 20px. */
  size?: SpinnerSize;
  tone?: SpinnerTone;
  /** `fieldEnd` puts it over the end of the text field it shares a `relative` parent with. */
  placement?: keyof typeof spinnerPlacementClassNames;
};

/**
 * A short wait, of about a second. When you know the shape of what is coming, use `Skeleton`, and for
 * a longer wait `OperationProgress`. In a button, set `pending`.
 *
 * Spins, or fades in place under reduced motion, so loading never looks stuck. It takes no
 * `className` or `style`.
 */
function Spinner({ size = "md", tone = "inherit", placement = "inline", ...props }: SpinnerProps) {
  return (
    <SpinnerIcon
      {...withoutLayoutOverrides(props)}
      className={cn(
        spinnerSizeClassNames[size],
        spinnerToneClassNames[tone],
        spinnerPlacementClassNames[placement],
      )}
    />
  );
}

export { Spinner, SpinnerIcon };
