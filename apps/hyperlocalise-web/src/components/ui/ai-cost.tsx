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
import { CoinsIcon, InfinityIcon, KeyIcon, WarningIcon } from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Estimate } from "@/components/ui/estimate";
import { Meter } from "@/components/ui/meter";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";

import { aiCostMessages as messages } from "./ai-cost.messages";

const USD = { style: "currency", currency: "USD" } as const;
/** Anything less reads as "under $0.01", not as free. */
const SMALLEST_SHOWN_USD = 0.01;

/** The workspace's AI credit before the work runs. */
export type AiCreditBefore = {
  /** `none` means that AI work is refused. */
  level: "unlimited" | "left" | "none";
  /** Whether it pays for the work. Null when the cost is not known. */
  enough: boolean | null;
  /** Left out for people who may not see amounts. */
  leftUsd?: number | null;
  grantedUsd?: number | null;
  /** When it renews. */
  resetAt?: number | null;
  /** Where to change the plan, for people who may. Everyone else is told to ask an admin. */
  changePlanHref?: string;
};

/** What AI work costs before it runs. */
export type AiCost =
  | { state: "loading" }
  | { state: "failed"; onRetry: () => void }
  /** It runs on the workspace's own keys, whose names are `providers`. */
  | { state: "own_key"; providers: readonly string[] }
  | {
      state: "ready";
      /** Null when no price is known. Left out for people who may not see amounts. */
      costUsd?: number | null;
      /** Null when billing did not answer. */
      credit: AiCreditBefore | null;
      /** What the cost is made of and where it comes from. The cost opens to it. */
      details?: ReactNode;
      /** The numbers are for an earlier choice, and new ones are on their way. */
      outdated?: boolean;
    };

const formatUsd = (intl: IntlShape, value: number) => intl.formatNumber(value, USD);
const formatDay = (intl: IntlShape, time: number) =>
  intl.formatDate(time, { month: "short", day: "numeric" });

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-1.5">
      <span aria-hidden className="flex h-lh shrink-0 items-center [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

const creditIcon = <CoinsIcon weight="fill" className="text-primary" />;

function CostValue({ costUsd }: { costUsd: number | null }) {
  const intl = useIntl();
  if (costUsd === null) return <FormattedMessage {...messages.unknown} />;
  if (costUsd === 0) return <FormattedMessage {...messages.nothing} />;
  if (costUsd < SMALLEST_SHOWN_USD) {
    return (
      <FormattedMessage
        {...messages.under}
        values={{ cost: formatUsd(intl, SMALLEST_SHOWN_USD) }}
      />
    );
  }
  // Money keeps its cents, because it is compared with what is left.
  return <Estimate value={costUsd} precision="exact" format={USD} />;
}

/** What is used, what this takes, and what stays. */
function CreditBar({ costUsd, credit }: { costUsd: number; credit: AiCreditBefore }) {
  const intl = useIntl();
  const { leftUsd, grantedUsd } = credit;
  if (credit.level !== "left" || leftUsd == null || !grantedUsd) return null;
  // Credit that was added on top can leave more than the plan grants.
  const max = Math.max(grantedUsd, leftUsd);
  const used = max - leftUsd;
  const takes = Math.min(costUsd, leftUsd);
  return (
    <span className="block w-48 max-w-full">
      <Meter
        label={intl.formatMessage(messages.credit)}
        valueLabel={intl.formatMessage(messages.creditValue, {
          used: formatUsd(intl, used + takes),
          granted: formatUsd(intl, max),
        })}
        max={max}
        segments={[
          { value: used, tone: "neutral" },
          { value: takes, tone: credit.enough === false ? "warning" : "primary" },
        ]}
      />
    </span>
  );
}

/** What is left, after the cost. */
function CreditLeft({ credit }: { credit: AiCreditBefore }) {
  const intl = useIntl();
  if (credit.level === "unlimited") return <FormattedMessage {...messages.unlimited} />;
  if (credit.leftUsd == null) return null;
  return (
    <FormattedMessage {...messages.left} values={{ amount: formatUsd(intl, credit.leftUsd) }} />
  );
}

/**
 * What AI work costs and how much AI credit is left, beside the button that starts it. A dialog
 * takes it as `aiCost` of `FormDialog`, which also warns when the credit is too low and offers the
 * way out when there is none.
 */
export function AiCostLine({
  cost,
  bar = true,
}: {
  cost: AiCost;
  /** Leave the bar out where there is one line of room, such as in a `SelectionBar`. */
  bar?: boolean;
}) {
  const intl = useIntl();
  if (cost.state === "loading") {
    return (
      <Line icon={<Spinner />}>
        <FormattedMessage {...messages.estimating} />
      </Line>
    );
  }
  if (cost.state === "failed") {
    return (
      <Button type="button" variant="link" height="line" onClick={cost.onRetry}>
        <FormattedMessage {...messages.retry} />
      </Button>
    );
  }
  if (cost.state === "own_key") {
    const [provider, ...others] = cost.providers;
    return (
      <Line icon={<KeyIcon weight="fill" className="text-success" />}>
        {provider && others.length === 0 ? (
          <FormattedMessage {...messages.ownKey} values={{ provider }} />
        ) : (
          <FormattedMessage {...messages.ownKeys} />
        )}
      </Line>
    );
  }

  const { costUsd, credit, details, outdated = false } = cost;
  if (credit?.level === "none") {
    return (
      <Line icon={<WarningIcon weight="fill" className="text-destructive" />}>
        <span className="block font-medium text-destructive">
          <FormattedMessage {...messages.none} />
        </span>
        <span className="block">
          {[
            credit.resetAt
              ? intl.formatMessage(messages.renews, { date: formatDay(intl, credit.resetAt) })
              : null,
            credit.changePlanHref ? null : intl.formatMessage(messages.askAdmin),
          ]
            .filter(Boolean)
            .join(". ")}
        </span>
      </Line>
    );
  }

  const short = credit?.enough === false;
  const icon = short ? (
    <WarningIcon weight="fill" className="text-warning" />
  ) : credit?.level === "unlimited" ? (
    <InfinityIcon weight="bold" className="text-primary" />
  ) : (
    creditIcon
  );
  const value =
    costUsd !== undefined ? (
      <CostValue costUsd={costUsd} />
    ) : (
      <FormattedMessage
        {...(short ? messages.notEnough : credit?.enough ? messages.enough : messages.usesCredit)}
      />
    );
  const left = costUsd !== undefined && credit ? <CreditLeft credit={credit} /> : null;
  return (
    <span className="flex min-w-0 flex-col gap-1" aria-busy={outdated || undefined}>
      <Line icon={icon}>
        {details ? (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="link"
                  height="line"
                  tone={outdated ? "muted" : undefined}
                />
              }
            >
              {value}
            </PopoverTrigger>
            <PopoverContent align="start" side="top" width="2xl">
              {details}
            </PopoverContent>
          </Popover>
        ) : (
          value
        )}
        {left ? (
          <span className={short ? "font-medium text-warning" : undefined}>
            {" · "}
            {left}
          </span>
        ) : null}
      </Line>
      {bar && credit && typeof costUsd === "number" ? (
        <CreditBar costUsd={costUsd} credit={credit} />
      ) : null}
    </span>
  );
}

/** Whether the work may cost more than what is left. */
export function isShortOfCredit(cost: AiCost | null | undefined) {
  return cost?.state === "ready" && cost.credit?.level === "left" && cost.credit.enough === false;
}

/** Whether AI work is refused, because no credit is left. */
export function isOutOfCredit(cost: AiCost | null | undefined) {
  return cost?.state === "ready" && cost.credit?.level === "none";
}

/** Says what happens when the work costs more than what is left. Goes in the `warning` of a dialog. */
export function AiCostWarning({ cost }: { cost: AiCost }) {
  const intl = useIntl();
  if (cost.state !== "ready" || !cost.credit || !isShortOfCredit(cost)) return null;
  const { costUsd, credit } = cost;
  return (
    <>
      {typeof costUsd === "number" && credit.leftUsd != null ? (
        <FormattedMessage
          {...messages.short}
          values={{
            amount: <Estimate value={costUsd - credit.leftUsd} precision="exact" format={USD} />,
          }}
        />
      ) : (
        <FormattedMessage {...messages.shortHidden} />
      )}{" "}
      {credit.resetAt ? (
        <FormattedMessage
          {...messages.shortUntil}
          values={{ date: formatDay(intl, credit.resetAt) }}
        />
      ) : null}{" "}
      <FormattedMessage {...(credit.changePlanHref ? messages.shortChange : messages.shortAsk)} />
    </>
  );
}

/** Takes the place of the button that starts the work, for people who can change the plan. */
export function ChangePlanButton({ cost }: { cost: AiCost }) {
  const href = cost.state === "ready" ? cost.credit?.changePlanHref : undefined;
  if (!href) return null;
  return (
    <Button render={<Link href={href} />}>
      <FormattedMessage {...messages.changePlan} />
    </Button>
  );
}

/** The words of the button that starts the work once `AiCostWarning` was shown. */
export function StartAnyway() {
  return <FormattedMessage {...messages.startAnyway} />;
}
