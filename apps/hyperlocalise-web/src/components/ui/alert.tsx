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
import { cva, type VariantProps } from "class-variance-authority";

import {
  type LayoutSpace,
  type WithoutStyling,
  gapClassNames,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { semanticIntentClasses, type SemanticIntentProps } from "./semantic-intent";

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border text-start text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pe-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "bg-card text-destructive *:data-[slot=alert-description]:text-destructive *:[svg]:text-current",
      },
      size: {
        default: "px-4 py-3",
        compact: "px-3 py-2",
      },
      placement: {
        inline: "",
        banner: "shrink-0 rounded-none border-x-0 border-t-0",
      },
    },
    defaultVariants: {
      size: "default",
      placement: "inline",
      variant: "default",
    },
  },
);

/**
 * How assistive technology hears an Alert, independent of how it looks (`intent`, `variant`).
 *
 * - `static`: guidance that is part of the page, such as a banner explaining the current view.
 *   No live role; screen readers read it in document order.
 * - `polite`: progress and advisory updates (`role="status"`). Announced when the user is idle.
 *   Keep the Alert mounted and change its children so each update is announced.
 * - `urgent`: errors and time-sensitive problems that need attention now (`role="alert"`).
 *   Announced immediately, interrupting speech. Mount it when the problem happens.
 *
 * Omitting `announce` keeps the legacy `urgent` behavior so existing errors still interrupt.
 * New Alerts should always pass `announce`.
 */
export type AlertAnnounce = "static" | "polite" | "urgent";

const ALERT_ANNOUNCE_ROLE = {
  static: undefined,
  polite: "status",
  urgent: "alert",
} as const satisfies Record<AlertAnnounce, string | undefined>;

/** Legacy default: Alerts without `announce` behave as urgent until every consumer opts in. */
const DEFAULT_ALERT_ANNOUNCE: AlertAnnounce = "urgent";

type AlertProps = WithoutStyling<Omit<React.ComponentProps<"div">, "role">> &
  Omit<VariantProps<typeof alertVariants>, "size" | "placement"> &
  SemanticIntentProps & {
    /** `compact` fits one or two lines inside a panel, dialog or editor. Defaults to `default`. */
    size?: "default" | "compact";
    /** `banner` is a strip along the top of a panel, from edge to edge. */
    placement?: "inline" | "banner";
    /** Announcement behavior; see {@link AlertAnnounce}. Visual intent never changes it. */
    announce?: AlertAnnounce;
    /**
     * @deprecated Pass `announce` instead. Still honored for roles outside the three
     * behaviors (such as `note` in visual galleries).
     */
    role?: React.AriaRole;
  };

/**
 * A notice that stays on the page. Set `intent` for how it looks and `announce` for how screen
 * readers hear it. For the result of an action that needs no follow-up, use a toast.
 */
function Alert({
  variant,
  size,
  placement,
  intent,
  appearance,
  announce,
  role,
  ...props
}: AlertProps) {
  const resolvedAnnounce = announce ?? DEFAULT_ALERT_ANNOUNCE;
  const semantic = intent !== undefined || appearance !== undefined;
  const resolvedIntent = semantic ? (intent ?? "neutral") : undefined;
  const resolvedAppearance = semantic ? (appearance ?? "muted") : undefined;
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert"
      data-intent={resolvedIntent}
      data-appearance={resolvedAppearance}
      data-announce={role === undefined ? resolvedAnnounce : undefined}
      role={role ?? ALERT_ANNOUNCE_ROLE[resolvedAnnounce]}
      className={cn(
        alertVariants({ size, placement, variant: semantic ? null : variant }),
        resolvedIntent &&
          resolvedAppearance &&
          semanticIntentClasses(resolvedIntent, resolvedAppearance),
      )}
    />
  );
}

type AlertPartProps = WithoutStyling<React.ComponentProps<"div">>;

function AlertTitle(props: AlertPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-title"
      className="font-semibold wrap-anywhere group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground group-data-[intent]/alert:[&_a]:hover:text-inherit"
    />
  );
}

function AlertDescription({
  layout,
  spacing,
  ...props
}: AlertPartProps &
  (
    | {
        layout?: undefined;
        /** Stacks paragraphs, lists and buttons with this much space between them. */
        spacing?: LayoutSpace;
      }
    | {
        /** `row` puts a button at the end of the text's line, and under it when space runs out. */
        layout: "row";
        spacing?: undefined;
      }
  )) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-description"
      className={cn(
        "text-sm text-balance wrap-anywhere text-muted-foreground group-data-[intent]/alert:text-inherit md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground group-data-[intent]/alert:[&_a]:hover:text-inherit",
        spacing === undefined && "[&_p:not(:last-child)]:mb-4",
        spacing !== undefined && [
          "flex min-w-0 flex-col items-start *:max-w-full",
          gapClassNames[spacing],
        ],
        layout === "row" && "flex flex-wrap items-center justify-between gap-3",
      )}
    />
  );
}

function AlertAction(props: AlertPartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="alert-action"
      className="absolute top-2.5 inset-e-3"
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
