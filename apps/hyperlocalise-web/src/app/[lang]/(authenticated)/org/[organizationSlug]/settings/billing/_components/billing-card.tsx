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
import { Text, Title } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";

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
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
      <Title tagName="h2" typographyRole="card-title" lineHeight="snug" tone="content">
        {title}
      </Title>
      {action}
    </Row>
  );
}

/** One label and value row under a card title, divided by a top border. */
export function BillingCardRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex h-8.5 items-center justify-between gap-3 border-t border-border text-sm">
      <Text tagName="span" minWidth="0" lineClamp={1} tone="subtle" size="inherit">
        {label}
      </Text>
      <Text
        tagName="span"
        flexSize="fixed"
        weight="semibold"
        tone="content"
        numeric="tabular"
        size="inherit"
      >
        {value}
      </Text>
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
