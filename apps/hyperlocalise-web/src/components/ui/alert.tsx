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

import { cn } from "@/lib/primitives/cn";
import { semanticIntentClasses, type SemanticIntentProps } from "./semantic-intent";

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-4 py-3 text-start text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pe-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Alert({
  className,
  variant,
  intent,
  appearance,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants> & SemanticIntentProps) {
  const semantic = intent !== undefined || appearance !== undefined;
  const resolvedIntent = semantic ? (intent ?? "neutral") : undefined;
  const resolvedAppearance = semantic ? (appearance ?? "muted") : undefined;
  return (
    <div
      data-slot="alert"
      data-intent={resolvedIntent}
      data-appearance={resolvedAppearance}
      role="alert"
      className={cn(
        alertVariants({ variant: semantic ? null : variant }),
        resolvedIntent &&
          resolvedAppearance &&
          semanticIntentClasses(resolvedIntent, resolvedAppearance),
        className,
      )}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "font-semibold group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground group-data-[intent]/alert:[&_a]:hover:text-inherit",
        className,
      )}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-sm text-balance text-muted-foreground group-data-[intent]/alert:text-inherit md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground group-data-[intent]/alert:[&_a]:hover:text-inherit [&_p:not(:last-child)]:mb-4",
        className,
      )}
      {...props}
    />
  );
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("absolute top-2.5 inset-e-3", className)}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction };
