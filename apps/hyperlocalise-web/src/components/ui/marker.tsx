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
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";

const markerVariants = cva(
  "group/marker relative flex min-h-4 w-full items-center gap-2 text-start text-sm text-muted-foreground [&_svg:not([class*='size-'])]:size-4 [a]:underline [a]:underline-offset-3 [a]:hover:text-foreground",
  {
    variants: {
      variant: {
        default: "",
        separator:
          "before:me-1 before:h-px before:min-w-0 before:flex-1 before:bg-border after:ms-1 after:h-px after:min-w-0 after:flex-1 after:bg-border",
        border: "border-b border-border pb-2",
      },
    },
  },
);

/**
 * A quiet line between the messages of a conversation: an event, a date or a heading. For a line
 * without words, use `Separator`.
 */
export function Marker({
  variant = "default",
  render,
  ...props
}: WithoutStyling<ComponentProps<"div">> & { render?: RenderProp } & VariantProps<
    typeof markerVariants
  >) {
  return renderElement(
    "div",
    {
      ...withoutLayoutOverrides(props),
      "data-slot": "marker",
      "data-variant": variant,
      className: markerVariants({ variant }),
    },
    render,
  );
}

export function MarkerIcon(props: WithoutStyling<ComponentProps<"span">>) {
  return (
    <span
      {...withoutLayoutOverrides(props)}
      aria-hidden="true"
      data-slot="marker-icon"
      className="size-4 shrink-0 [&_svg:not([class*='size-'])]:size-4"
    />
  );
}

export function MarkerContent(props: WithoutStyling<ComponentProps<"span">>) {
  return (
    <span
      {...withoutLayoutOverrides(props)}
      data-slot="marker-content"
      className="min-w-0 wrap-break-word group-data-[variant=separator]/marker:flex-initial group-data-[variant=separator]/marker:text-center *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground"
    />
  );
}
