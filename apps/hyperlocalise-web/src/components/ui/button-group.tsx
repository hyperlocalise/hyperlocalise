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
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import * as SDK from "@ui-sdk/react/separator";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/primitives/cn";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";

const buttonGroupVariants = cva(
  "flex w-fit items-stretch *:focus-visible:relative *:focus-visible:z-10 *:active:scale-none! has-[>[data-slot=button-group]]:gap-2 has-[select[aria-hidden=true]:last-child]:[&>[data-slot=select-trigger]:last-of-type]:rounded-e-lg [&>[data-slot=select-trigger]:not([class*='w-'])]:w-fit [&>input]:flex-1",
  {
    variants: {
      orientation: {
        horizontal:
          "*:data-slot:rounded-e-none [&>[data-slot]:not(:has(~[data-slot]))]:rounded-e-lg! [&>[data-slot]~[data-slot]]:rounded-s-none [&>[data-slot]~[data-slot]]:border-s-0",
        vertical:
          "flex-col *:data-slot:rounded-b-none [&>[data-slot]:not(:has(~[data-slot]))]:rounded-b-lg! [&>[data-slot]~[data-slot]]:rounded-t-none [&>[data-slot]~[data-slot]]:border-t-0",
      },
    },
    defaultVariants: {
      orientation: "horizontal",
    },
  },
);

/**
 * Buttons that belong together, joined into one shape. To choose one of a few values, use
 * `SegmentedControl`. For buttons that only stand next to each other, use `Row`.
 */
function ButtonGroup({
  className,
  orientation,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof buttonGroupVariants>) {
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation={orientation}
      className={cn(buttonGroupVariants({ orientation }), className)}
      {...props}
    />
  );
}

function ButtonGroupText({
  className,
  render,
  ...props
}: React.ComponentProps<"div"> & { render?: RenderProp }) {
  return renderElement(
    "div",
    {
      "data-slot": "button-group-text",
      className: cn(
        "flex items-center gap-2 rounded-lg border bg-muted px-2.5 text-sm font-medium [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      ),
      ...props,
    },
    render,
  );
}

function ButtonGroupSeparator({
  orientation = "vertical",
  ...props
}: WithoutStyling<Omit<React.ComponentProps<typeof SDK.Separator>, "children">>) {
  return (
    <SDK.Separator
      {...withoutLayoutOverrides(props)}
      data-slot="button-group-separator"
      orientation={orientation}
      className="relative shrink-0 self-stretch bg-input data-horizontal:mx-px data-horizontal:h-px data-vertical:my-px data-vertical:w-px"
    />
  );
}

export { ButtonGroup, ButtonGroupSeparator, ButtonGroupText, buttonGroupVariants };
