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
import type { ReactNode } from "react";
import { type IntlShape, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { EstimatedIcon, MeasuredIcon } from "./app-icons";
import { estimateMessages as messages } from "./estimate.messages";

type NumberFormat = Parameters<IntlShape["formatNumber"]>[1];

/** Rounded to a whole number with two digits that count: 787 is 790, and 84,213 is 84,000. */
export function roundEstimate(value: number) {
  return Number(Math.round(value).toPrecision(2));
}

/** The number split around the sign that the reader's language puts on an estimate. */
function splitAtSign(intl: IntlShape, value: number, format: NumberFormat) {
  // The same number twice is how Intl is asked for "about": ~8,100, or 約8,100 in Japanese.
  const parts = new Intl.NumberFormat(
    intl.locale,
    format as Intl.NumberFormatOptions,
  ).formatRangeToParts(value, value);
  const at = parts.findIndex((part) => part.type === "approximatelySign");
  const text = (from: number, to?: number) =>
    parts
      .slice(from, to)
      .map((part) => part.value)
      .join("");
  return at === -1
    ? { before: "", sign: "~", after: text(0) }
    : { before: text(0, at), sign: parts[at]!.value, after: text(at + 1) };
}

/**
 * A number that someone worked out rather than counted, such as search visits or the cost of work
 * that isn't done. It carries the sign that the reader's language uses: ~8,100, or 約8,100 in
 * Japanese. A number without the sign was measured, so a total that includes an estimate is an
 * estimate too. Say once per group who estimated it, with `NumberSource`.
 */
export function Estimate({
  value,
  precision = "rough",
  format,
}: {
  value: number;
  /**
   * `rough` keeps two digits, because more would promise too much. `exact` is for money, which has
   * to match a quote, and for numbers that arrive already rounded, such as search volume.
   */
  precision?: "rough" | "exact";
  /** How the number is written, such as `{ notation: "compact" }`. */
  format?: NumberFormat;
}) {
  const intl = useIntl();
  const shown = precision === "rough" ? roundEstimate(value) : value;
  const { before, sign, after } = splitAtSign(intl, shown, format);
  return (
    <span
      data-slot="estimate"
      role="img"
      aria-label={intl.formatMessage(messages.about, { number: intl.formatNumber(shown, format) })}
      className="whitespace-nowrap tabular-nums"
    >
      {before}
      <span className="font-semibold text-category-2">{sign}</span>
      {after}
    </span>
  );
}

/**
 * Says where the numbers beside it come from, once per group: under a figure, a table or a chart.
 * `estimated` explains the sign of an `Estimate`.
 */
export function NumberSource({
  kind,
  children,
}: {
  kind: "estimated" | "measured";
  /** Who or what the numbers come from, such as "Estimated by DataForSEO". */
  children: ReactNode;
}) {
  const Icon = kind === "estimated" ? EstimatedIcon : MeasuredIcon;
  return (
    <span
      data-slot="number-source"
      className="inline-flex max-w-full items-start gap-1 text-xs leading-4 text-foreground"
    >
      <Icon
        weight="bold"
        aria-hidden
        className={cn(
          "mt-px size-3.5 shrink-0",
          kind === "estimated" ? "text-category-2" : "text-muted-foreground",
        )}
      />
      <span className="min-w-0">{children}</span>
    </span>
  );
}
