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
import type { ComponentProps, ReactNode } from "react";
import type { IntlShape } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";

/** A bordered billing section with 20px padding. */
export function BillingCard({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("flex flex-col gap-3 rounded-xl border border-border p-5", className)}
      {...props}
    />
  );
}

export function BillingCardHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <Box display="flex" alignY="center" alignX="spaceBetween" spacing="1.5u">
      <h2 className="text-base leading-snug font-semibold text-foreground">{title}</h2>
      {action}
    </Box>
  );
}

/** One label and value row under a card title, divided by a top border. */
export function BillingCardRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex h-8.5 items-center justify-between gap-3 border-t border-border text-sm">
      <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      <span className="shrink-0 font-semibold text-foreground tabular-nums">{value}</span>
    </div>
  );
}

export function formatBillingUsd(intl: IntlShape, value: number, currency = "USD") {
  return intl.formatNumber(value, {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
