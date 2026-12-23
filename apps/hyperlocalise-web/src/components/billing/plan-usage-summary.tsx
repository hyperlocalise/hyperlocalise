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
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRightIcon, CaretUpIcon } from "@phosphor-icons/react";
import { useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  buildAvailablePlansHref,
  buildPlanUsageHref,
  resolveAiCreditMeter,
  resolvePlanUsageSummary,
  type AiCreditMeter,
  type AiCreditMeterTone,
  type ResolvedPlanUsageSummary,
} from "@/lib/billing/plan-usage";
import { cn } from "@/lib/primitives/cn";

import { planUsageSummaryMessages } from "./plan-usage-summary.messages";

function PlanUsageSummarySkeleton() {
  const intl = useIntl();

  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      paddingY="1u"
      aria-label={intl.formatMessage(planUsageSummaryMessages.loadingPlanUsageAriaLabel)}
    >
      <Skeleton height={4} width={28} />
      <Skeleton height={3} width={40} />
      <Skeleton height={2} width="full" />
      <Skeleton height={3} width={36} />
    </Box>
  );
}

function formatRenewalCopy(summary: ResolvedPlanUsageSummary, intl: IntlShape) {
  if (!summary.renewalLabel) {
    return null;
  }

  return intl.formatMessage(
    summary.isScheduledForCancel
      ? planUsageSummaryMessages.accessUntil
      : planUsageSummaryMessages.renewsOn,
    { date: summary.renewalLabel },
  );
}

export function PlanUsageSummaryContent({ summary }: { summary: ResolvedPlanUsageSummary }) {
  const intl = useIntl();
  const planName =
    summary.activePlanName ?? intl.formatMessage(planUsageSummaryMessages.noActivePlan);
  const renewalCopy = formatRenewalCopy(summary, intl);

  return (
    <Rows spacing="1.5u">
      <Rows spacing="0.5u">
        <TypographyP size="small" weight="medium" tone="content">
          {planName}
        </TypographyP>
        {renewalCopy ? (
          <TypographyP size="small" tone="subtle">
            {renewalCopy}
          </TypographyP>
        ) : null}
      </Rows>
      {summary.usageProgressPercent !== null ? (
        <Progress
          value={summary.usageProgressPercent}
          aria-label={summary.usageSummary}
          className="[&_[data-slot=progress-track]]:h-2"
        />
      ) : null}
      <TypographyP numeric="tabular" size="small" tone="subtlest">
        {summary.usageSummary}
      </TypographyP>
    </Rows>
  );
}

function formatCreditUsd(intl: IntlShape, value: number) {
  return intl.formatNumber(value, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const meterToneClassName = {
  default: "bg-primary",
  warning: "bg-warning",
  critical: "bg-destructive",
} as const satisfies Record<AiCreditMeterTone, string>;

const meterTextToneClassName = {
  default: "text-muted-foreground",
  warning: "text-warning",
  critical: "text-destructive",
} as const satisfies Record<AiCreditMeterTone, string>;

/** A thin bar for how much of the AI credit allowance is used. */
export function AiCreditMeterBar({
  meter,
  className,
}: {
  meter: AiCreditMeter;
  className?: string;
}) {
  if (meter.percent === null) {
    return null;
  }

  return (
    <span
      aria-hidden
      className={cn("flex h-1 shrink-0 overflow-hidden rounded-full bg-skeleton", className)}
    >
      <span
        className={cn("h-full", meterToneClassName[meter.tone])}
        style={{ width: `${meter.percent}%` }}
      />
    </span>
  );
}

/**
 * The AI credit trigger in the app footer: a small meter with the credit used against the
 * allowance. It opens a quick view of this cycle's credit with a link to billing.
 */
export function AiCreditFooterControl({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const { data: customer, isLoading: customerLoading, error: customerError } = useCustomer();
  const { data: plans, isLoading: plansLoading, error: plansError } = useListPlans();

  const summary = useMemo(
    () =>
      resolvePlanUsageSummary({
        subscriptions: customer?.subscriptions,
        balances: customer?.balances,
        plans,
      }),
    [customer?.balances, customer?.subscriptions, plans],
  );
  const meter = useMemo(() => resolveAiCreditMeter(customer?.balances), [customer?.balances]);

  const isLoading = customerLoading || plansLoading;
  const hasError = Boolean(customerError || plansError);

  const triggerValue = isLoading
    ? null
    : hasError
      ? intl.formatMessage(planUsageSummaryMessages.creditUnavailable)
      : !meter
        ? (summary.activePlanName ?? intl.formatMessage(planUsageSummaryMessages.chooseAPlan))
        : meter.unlimited
          ? intl.formatMessage(planUsageSummaryMessages.unlimited)
          : intl.formatMessage(planUsageSummaryMessages.creditUsedOfGranted, {
              used: formatCreditUsd(intl, meter.usage),
              granted: formatCreditUsd(intl, meter.granted),
            });
  const tone = meter && !hasError ? meter.tone : "default";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="secondary"
            size="compact"
            className="gap-2.25 px-2"
            aria-label={intl.formatMessage(planUsageSummaryMessages.openAiCreditAriaLabel, {
              usage: triggerValue ?? intl.formatMessage(planUsageSummaryMessages.loadingPlan),
            })}
          >
            <Text tagName="span" weight="semibold" tone="content" size="inherit">
              <FormattedMessage {...planUsageSummaryMessages.aiCreditLabel} />
            </Text>
            {isLoading ? (
              <Skeleton height={1} width={14} />
            ) : meter && !hasError ? (
              <AiCreditMeterBar meter={meter} className="w-14" />
            ) : null}
            {triggerValue ? (
              <span
                className={cn(
                  "max-w-40 truncate font-medium tabular-nums",
                  meterTextToneClassName[tone],
                )}
              >
                {triggerValue}
              </span>
            ) : null}
            <CaretUpIcon aria-hidden className="size-3 text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent side="top" align="start" sideOffset={8} spacing="1.5u" className="w-93">
        <AiCreditQuickView
          organizationSlug={organizationSlug}
          isLoading={isLoading}
          hasError={hasError}
          meter={meter}
          planName={summary.activePlanName}
          onNavigate={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function AiCreditQuickView({
  organizationSlug,
  isLoading,
  hasError,
  meter,
  planName,
  onNavigate,
}: {
  organizationSlug: string;
  isLoading: boolean;
  hasError: boolean;
  meter: AiCreditMeter | null;
  planName: string | null;
  onNavigate: () => void;
}) {
  const intl = useIntl();

  return (
    <>
      <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
        <PopoverTitle className="text-sm font-semibold">
          <FormattedMessage {...planUsageSummaryMessages.creditThisCycle} />
        </PopoverTitle>
        {planName ? (
          <Text tagName="span" lineClamp={1} size="xsmall" weight="medium" tone="subtle">
            {planName}
          </Text>
        ) : null}
      </Row>

      {isLoading ? <PlanUsageSummarySkeleton /> : null}
      {!isLoading && hasError ? (
        <TypographyP size="small" tone="critical">
          <FormattedMessage {...planUsageSummaryMessages.loadError} />
        </TypographyP>
      ) : null}
      {!isLoading && !hasError && !meter ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...planUsageSummaryMessages.noCreditAllowance} />
        </TypographyP>
      ) : null}
      {!isLoading && !hasError && meter ? (
        <>
          <Rows spacing="0.75u">
            <p className="text-base leading-6 font-semibold text-foreground tabular-nums">
              {meter.unlimited ? (
                <FormattedMessage
                  {...planUsageSummaryMessages.creditUsedUnlimited}
                  values={{ used: formatCreditUsd(intl, meter.usage) }}
                />
              ) : (
                <FormattedMessage
                  {...planUsageSummaryMessages.creditUsedOfGrantedLong}
                  values={{
                    used: formatCreditUsd(intl, meter.usage),
                    granted: formatCreditUsd(intl, meter.granted),
                  }}
                />
              )}
            </p>
            <AiCreditMeterBar meter={meter} className="h-1.5 w-full bg-secondary" />
          </Rows>
          <div className="flex justify-between gap-3 text-xs leading-none">
            {meter.unlimited ? (
              <span />
            ) : (
              <span
                className={cn(
                  "font-medium tabular-nums",
                  meterTextToneClassName[meter.tone],
                  meter.tone === "default" && "text-foreground",
                )}
              >
                <FormattedMessage
                  {...planUsageSummaryMessages.creditRemaining}
                  values={{ remaining: formatCreditUsd(intl, meter.remaining) }}
                />
              </span>
            )}
            {meter.resetAt ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...planUsageSummaryMessages.creditResets}
                  values={{
                    date: intl.formatDate(new Date(meter.resetAt), {
                      month: "short",
                      day: "numeric",
                    }),
                  }}
                />
              </Text>
            ) : null}
          </div>
        </>
      ) : null}

      <Link
        href={
          !isLoading && !hasError && !meter && !planName
            ? buildAvailablePlansHref(organizationSlug)
            : buildPlanUsageHref(organizationSlug)
        }
        onClick={onNavigate}
        className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-sm font-semibold text-primary outline-hidden hover:underline focus-visible:underline"
      >
        {!isLoading && !hasError && !meter && !planName ? (
          <FormattedMessage {...planUsageSummaryMessages.seeAllPlans} />
        ) : (
          <FormattedMessage {...planUsageSummaryMessages.openBilling} />
        )}
        <ArrowUpRightIcon aria-hidden className="size-3.5" />
      </Link>
    </>
  );
}
