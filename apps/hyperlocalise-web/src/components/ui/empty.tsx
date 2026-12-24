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
import { cva, type VariantProps } from "class-variance-authority";

import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

import {
  titleTypographyRoleClassName,
  type TitleTagName,
  type TitleTypographyRole,
} from "./typography";

const emptyVariants = cva(
  "group/empty flex w-full min-w-0 flex-col items-center justify-center rounded-lg text-center text-balance",
  {
    variants: {
      size: {
        default: "flex-1 gap-4 p-12",
        compact: "gap-3 px-4 py-6",
      },
    },
    defaultVariants: { size: "default" },
  },
);

const emptyFrameClassNames = {
  none: "",
  dashed: "border border-dashed",
  outline: "border",
  card: "max-w-xl border bg-card px-6 py-12 shadow-resting sm:px-12",
} as const;

type EmptyProps = WithoutStyling<React.ComponentProps<"div">> & {
  /**
   * The line around it. `dashed` marks the place where content will appear, `outline` closes off a
   * message that isn't waiting for content. `card` is for a message that has the whole page to
   * itself, such as "Page not found". Leave it out when the parent already has a border.
   * Defaults to `none`.
   */
  frame?: "none" | "dashed" | "outline" | "card";
  /** `compact` fits panels, tables and dialogs. Defaults to `default`, for pages and sections. */
  size?: "default" | "compact";
};

/**
 * Stands in for a list or page that has nothing in it, and says what to do next. When loading
 * failed, use `LoadError`. For the first visit to a feature, use `FirstRun`.
 */
function Empty({ frame = "none", size = "default", ...props }: EmptyProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="empty"
      data-frame={frame}
      data-size={size}
      // `cn` lets the padding of the card win over the padding of the size.
      className={cn(emptyVariants({ size }), emptyFrameClassNames[frame])}
    />
  );
}

function EmptyHeader(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="empty-header"
      className="flex max-w-sm flex-col items-center gap-2 group-data-[frame=card]/empty:max-w-md group-data-[size=compact]/empty:gap-1"
    />
  );
}

const emptyMediaVariants = cva(
  "mb-2 flex shrink-0 items-center justify-center group-data-[size=compact]/empty:mb-1 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "flex size-10 shrink-0 items-center justify-center rounded-lg [&_svg:not([class*='size-'])]:size-6 group-data-[size=compact]/empty:size-8 group-data-[size=compact]/empty:[&_svg:not([class*='size-'])]:size-5",
      },
      tone: { neutral: "", primary: "", critical: "" },
    },
    compoundVariants: [
      { variant: "icon", tone: "neutral", className: "bg-muted text-foreground" },
      { variant: "icon", tone: "primary", className: "bg-primary-muted text-primary" },
      { variant: "icon", tone: "critical", className: "bg-destructive-muted text-destructive" },
    ],
    defaultVariants: {
      variant: "default",
      tone: "neutral",
    },
  },
);

function EmptyMedia({
  variant = "default",
  tone = "neutral",
  ...props
}: WithoutStyling<React.ComponentProps<"div">> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant, tone }))}
    />
  );
}

type EmptyTitleProps = WithoutStyling<React.HTMLAttributes<HTMLElement>> & {
  /**
   * The element to render. Pass the heading level that fits the page outline when the empty
   * state stands in for a section. Defaults to `div`.
   */
  tagName?: TitleTagName;
  /** Visual emphasis. Changing it never changes `tagName`. Defaults to `section-title`. */
  typographyRole?: TitleTypographyRole;
};

function EmptyTitle({
  tagName: Tag = "div",
  typographyRole = "section-title",
  ...props
}: EmptyTitleProps) {
  return (
    <Tag
      {...withoutLayoutOverrides(props)}
      data-slot="empty-title"
      data-typography-role={typographyRole}
      className={cn(
        titleTypographyRoleClassName(typographyRole),
        "text-balance wrap-anywhere group-data-[size=compact]/empty:text-sm group-data-[size=compact]/empty:font-medium",
      )}
    />
  );
}

function EmptyDescription(props: WithoutStyling<React.ComponentProps<"p">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="empty-description"
      className="text-sm/relaxed wrap-anywhere text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary"
    />
  );
}

function EmptyContent(props: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="empty-content"
      className="flex w-full max-w-sm min-w-0 flex-col items-center gap-4 text-sm text-balance group-data-[frame=card]/empty:max-w-md group-data-[frame=card]/empty:gap-3 group-data-[size=compact]/empty:gap-3 sm:group-data-[frame=card]/empty:flex-row sm:group-data-[frame=card]/empty:justify-center"
    />
  );
}

export { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyContent, EmptyMedia };
