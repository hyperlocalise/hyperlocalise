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
import { renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { cva, type VariantProps } from "class-variance-authority";

import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { Separator } from "@/components/ui/separator";

const ITEM_STACK_CLASS_NAME =
  "flex w-full flex-col gap-4 has-data-[size=sm]:gap-2.5 has-data-[size=xs]:gap-2";

function ItemGroup({
  divided = false,
  frame = "none",
  ...props
}: WithoutStyling<React.ComponentProps<"ul">> & {
  divided?: boolean;
  /** `outline` puts the items in one box, with a line between them. */
  frame?: "none" | "outline";
}) {
  return (
    <ul
      {...withoutLayoutOverrides(props)}
      role="list"
      data-slot="item-group"
      data-frame={frame}
      className={cn(
        "group/item-group list-none",
        ITEM_STACK_CLASS_NAME,
        divided && "divide-y divide-border [&>li:not(:last-child)]:pb-2",
        frame === "outline" &&
          "gap-0 divide-y divide-border rounded-xl border border-border has-data-[size=sm]:gap-0 has-data-[size=xs]:gap-0",
      )}
    />
  );
}

function ItemStack(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-stack"
      className={ITEM_STACK_CLASS_NAME}
    />
  );
}

function ItemSeparator(props: Omit<React.ComponentProps<typeof Separator>, "orientation">) {
  return (
    <div data-slot="item-separator" className="my-2">
      <Separator {...props} />
    </div>
  );
}

const itemVariants = cva(
  "group/item flex w-full flex-wrap items-center rounded-2xl border text-sm transition-colors duration-feedback outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 group-data-[frame=outline]/item-group:rounded-none group-data-[frame=outline]/item-group:border-0 group-data-[frame=outline]/item-group:p-3 [a]:transition-colors [a]:hover:bg-muted",
  {
    variants: {
      variant: {
        default: "border-transparent",
        outline: "border-border",
        muted: "border-transparent bg-muted-faint",
      },
      size: {
        default: "gap-3.5 px-4 py-3.5",
        sm: "gap-3.5 px-3.5 py-3",
        xs: "gap-2.5 px-3 py-2.5 in-data-[slot=menu-content]:p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * One thing in a row, with a picture or icon, a title, a description and actions. For plain rows of
 * text, use `List`. For values to compare, use `Table`.
 */
function Item({
  variant = "default",
  size = "default",
  render,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & { render?: RenderProp } & VariantProps<
    typeof itemVariants
  >) {
  return renderElement(
    "div",
    {
      ...withoutLayoutOverrides(props),
      "data-slot": "item",
      "data-variant": variant,
      "data-size": size,
      className: cn(itemVariants({ variant, size })),
    },
    render,
  );
}

const itemMediaVariants = cva(
  "flex shrink-0 items-center justify-center gap-2 group-has-data-[slot=item-description]/item:translate-y-0.5 group-has-data-[slot=item-description]/item:self-start [&_svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "[&_svg:not([class*='size-'])]:size-4",
        image:
          "size-10 overflow-hidden rounded-lg group-data-[size=sm]/item:size-8 group-data-[size=xs]/item:size-6 group-data-[size=xs]/item:rounded-md [&_img]:size-full [&_img]:object-cover",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function ItemMedia({
  variant = "default",
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant }))}
    />
  );
}

function ItemContent(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-content"
      className="flex min-w-0 flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0.5 [&+[data-slot=item-content]]:flex-none"
    />
  );
}

function ItemTitle({
  lineClamp = 1,
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & {
  /** Lines shown before the title is cut off. */
  lineClamp?: 1 | 2;
}) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-title"
      className={cn(
        "line-clamp-1 flex w-fit items-center wrap-anywhere gap-2 text-sm leading-snug font-medium underline-offset-4",
        lineClamp === 2 && "line-clamp-2",
      )}
    />
  );
}

function ItemDescription({
  size = "small",
  ...props
}: WithoutStyling<React.ComponentProps<"p">> & { size?: "small" | "xsmall" }) {
  return (
    <p
      {...withoutLayoutOverrides(props)}
      data-slot="item-description"
      className={cn(
        "line-clamp-2 wrap-anywhere text-start font-normal text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
        size === "xsmall" ? "text-xs" : "text-sm",
      )}
    />
  );
}

/**
 * How the thing is doing, between its content and its actions. In a list, statuses line up in a
 * column of their own. On a phone the status goes under the text.
 */
function ItemStatus(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-status"
      className="w-42 min-w-0 shrink-0 max-md:order-last max-md:w-full max-md:group-has-data-[slot=item-media]/item:ps-13.5"
    />
  );
}

function ItemActions(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-actions"
      className="flex items-center gap-2 md:[[data-slot=item-status]~&]:min-w-32 md:[[data-slot=item-status]~&]:justify-end"
    />
  );
}

function ItemHeader(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-header"
      className="flex basis-full items-center justify-between gap-2"
    />
  );
}

function ItemFooter(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="item-footer"
      className="flex basis-full items-center justify-between gap-2"
    />
  );
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemStack,
  ItemStatus,
  ItemSeparator,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
};
