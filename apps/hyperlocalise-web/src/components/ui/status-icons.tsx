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

/*
 * The marks of a status. The circle fills as work moves on: dashed, half, three quarters, then a
 * check. Import them from `app-icons`, or use `StatusBadge` and `StatusMark`, which also set the
 * color. Each takes the props of a Phosphor icon.
 */
import { forwardRef } from "react";
import type { Icon, IconProps } from "@phosphor-icons/react";
import {
  CheckCircleIcon,
  CircleDashedIcon,
  MinusCircleIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";

function statusIcon(BaseIcon: Icon, weight: IconProps["weight"], displayName: string): Icon {
  const StatusIcon = forwardRef<SVGSVGElement, IconProps>((props, ref) => (
    <BaseIcon ref={ref} weight={weight} {...props} />
  ));
  StatusIcon.displayName = displayName;
  return StatusIcon;
}

/** A ring with a pie in it, on the grid of Phosphor's circles. `pie` is the path of the pie. */
function circleIcon(pie: string, displayName: string): Icon {
  const CircleIcon = forwardRef<SVGSVGElement, IconProps>(
    (
      {
        alt,
        color = "currentColor",
        size = "1em",
        weight: _weight,
        mirrored: _mirrored,
        children,
        ...props
      },
      ref,
    ) => (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        fill={color}
        viewBox="0 0 256 256"
        {...props}
      >
        {alt ? <title>{alt}</title> : null}
        {children}
        <circle cx="128" cy="128" r="92" fill="none" stroke={color} strokeWidth="24" />
        <path d={pie} />
      </svg>
    ),
  );
  CircleIcon.displayName = displayName;
  return CircleIcon;
}

export const QueuedIcon = statusIcon(CircleDashedIcon, "bold", "QueuedIcon");
export const InProgressIcon = circleIcon("M128 68a60 60 0 0 1 0 120Z", "InProgressIcon");
export const NeedsReviewIcon = circleIcon("M128 128V68a60 60 0 1 1-60 60Z", "NeedsReviewIcon");
export const DoneIcon = statusIcon(CheckCircleIcon, "fill", "DoneIcon");
export const FailedIcon = statusIcon(XCircleIcon, "fill", "FailedIcon");
export const CancelledIcon = statusIcon(MinusCircleIcon, "fill", "CancelledIcon");
export const ProblemIcon = statusIcon(WarningCircleIcon, "fill", "ProblemIcon");
