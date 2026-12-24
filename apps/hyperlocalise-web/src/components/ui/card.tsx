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

import {
  gapClassNames,
  type LayoutSpace,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

import {
  titleTypographyRoleClassName,
  type TitleTagName,
  type TitleTypographyRole,
} from "./typography";

type CardPartProps = WithoutStyling<React.ComponentProps<"div">>;

type CardProps = CardPartProps & {
  size?: "default" | "sm";
  /** `muted` sets the card back from the page, for a set of small cards. Defaults to `card`. */
  background?: "card" | "muted";
  /** `fill` matches the tallest card in the same row. */
  height?: "fill";
  /** Shows a hover color. Only for a card that is, as a whole, the content of a link or button. */
  interactive?: boolean;
};

/**
 * One thing with a title, its details and its actions, set apart from the page. For a plain area with
 * a border, use `Box`. For many things of one kind, use `List` or `Table`.
 */
function Card({
  size = "default",
  background = "card",
  height,
  interactive = false,
  ...props
}: CardProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card"
      data-size={size}
      className={cn(
        "group/card flex flex-col gap-6 overflow-hidden rounded-2xl py-6 text-sm text-card-foreground ring-1 ring-border has-[>img:first-child]:pt-0 data-[size=sm]:gap-4 data-[size=sm]:py-4 *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl",
        background === "muted" ? "bg-muted" : "bg-card",
        height === "fill" && "h-full",
        interactive && "transition-colors hover:bg-accent-muted",
      )}
    />
  );
}

function CardHeader(props: CardPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card-header"
      className="group/card-header @container/card-header grid auto-rows-min items-start gap-2 rounded-t-xl px-6 group-data-[size=sm]/card:px-4 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto]"
    />
  );
}

type CardTitleProps = WithoutStyling<React.HTMLAttributes<HTMLElement>> & {
  /**
   * The element to render. Pass the heading level that fits the page outline (`h2` for a card
   * directly under the page title). Defaults to `div` for cards that are not document sections.
   */
  tagName?: TitleTagName;
  /** Visual emphasis. Changing it never changes `tagName`. Defaults to `card-title`. */
  typographyRole?: TitleTypographyRole;
};

function CardTitle({
  tagName: Tag = "div",
  typographyRole = "card-title",
  ...props
}: CardTitleProps) {
  return (
    <Tag
      {...withoutLayoutOverrides(props)}
      data-slot="card-title"
      data-typography-role={typographyRole}
      className={cn(
        titleTypographyRoleClassName(typographyRole),
        "text-balance wrap-anywhere text-foreground",
      )}
    />
  );
}

function CardDescription(props: CardPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card-description"
      className="text-sm wrap-anywhere text-muted-foreground"
    />
  );
}

function CardAction(props: CardPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card-action"
      className="col-start-2 row-span-2 row-start-1 self-start justify-self-end"
    />
  );
}

function CardContent({
  spacing,
  ...props
}: CardPartProps & {
  /** Stacks the children with this much space between them. */
  spacing?: LayoutSpace;
}) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card-content"
      className={cn(
        "px-6 group-data-[size=sm]/card:px-4",
        spacing && ["flex flex-col", gapClassNames[spacing]],
      )}
    />
  );
}

function CardFooter(props: CardPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="card-footer"
      className="flex items-center rounded-b-xl px-6 group-data-[size=sm]/card:px-4"
    />
  );
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent };
