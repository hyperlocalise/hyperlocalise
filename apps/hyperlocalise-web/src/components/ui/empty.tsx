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
      frame: {
        none: "",
        dashed: "border border-dashed",
        outline: "border",
      },
      size: {
        default: "flex-1 gap-4 p-12",
        compact: "gap-3 px-4 py-6",
      },
    },
    defaultVariants: { frame: "none", size: "default" },
  },
);

type EmptyProps = React.ComponentProps<"div"> & {
  /**
   * The line around it. `dashed` marks the place where content will appear, `outline` closes off a
   * message that isn't waiting for content. Leave it out when the parent already has a border.
   * Defaults to `none`.
   */
  frame?: "none" | "dashed" | "outline";
  /** `compact` fits panels, tables and dialogs. Defaults to `default`, for pages and sections. */
  size?: "default" | "compact";
};

/**
 * Stands in for a list or page that has nothing in it, and says what to do next. When loading
 * failed, use `LoadError`. For the first visit to a feature, use `FirstRun`.
 */
function Empty({ className, frame = "none", size = "default", ...props }: EmptyProps) {
  return (
    <div
      data-slot="empty"
      data-size={size}
      className={cn(emptyVariants({ frame, size }), className)}
      {...props}
    />
  );
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        "flex max-w-sm flex-col items-center gap-2 group-data-[size=compact]/empty:gap-1",
        className,
      )}
      {...props}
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
  className,
  variant = "default",
  tone = "neutral",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant, tone, className }))}
      {...props}
    />
  );
}

type EmptyTitleProps = React.HTMLAttributes<HTMLElement> & {
  /**
   * The element to render. Pass the heading level that fits the page outline when the empty
   * state stands in for a section. Defaults to `div`.
   */
  tagName?: TitleTagName;
  /** Visual emphasis. Changing it never changes `tagName`. Defaults to `section-title`. */
  typographyRole?: TitleTypographyRole;
};

function EmptyTitle({
  className,
  tagName: Tag = "div",
  typographyRole = "section-title",
  ...props
}: EmptyTitleProps) {
  return (
    <Tag
      data-slot="empty-title"
      data-typography-role={typographyRole}
      className={cn(
        titleTypographyRoleClassName(typographyRole),
        "text-balance wrap-anywhere group-data-[size=compact]/empty:text-sm group-data-[size=compact]/empty:font-medium",
        className,
      )}
      {...props}
    />
  );
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        "text-sm/relaxed wrap-anywhere text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
        className,
      )}
      {...props}
    />
  );
}

function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        "flex w-full max-w-sm min-w-0 flex-col items-center gap-4 text-sm text-balance group-data-[size=compact]/empty:gap-3",
        className,
      )}
      {...props}
    />
  );
}

export { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyContent, EmptyMedia };
