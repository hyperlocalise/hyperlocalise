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
import { CaretUpIcon } from "@phosphor-icons/react";
import { ForwardIcon } from "@/components/ui/app-icons";
import { Column } from "@/components/ui/layout/column";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useMemo, useState } from "react";
import { useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { FooterLabel } from "@/components/app-shell/footer-label";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP, Title } from "@/components/ui/typography";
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
import { Meter } from "@/components/ui/meter";
import { formatDay } from "@/lib/time-zone/format-timestamp";

import { planUsageSummaryMessages } from "./plan-usage-summary.messages";

function PlanUsageSummarySkeleton() {
  const intl = useIntl();

  return (
    <Box
      role="status"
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
          size="large"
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

const meterTextToneClassName = {
  default: "text-muted-foreground",
  warning: "text-warning",
  critical: "text-destructive",
} as const satisfies Record<AiCreditMeterTone, string>;

/** How much of the AI credit allowance is used. The numbers are beside it. */
function AiCreditMeterBar({ meter, size }: { meter: AiCreditMeter; size: "small" | "medium" }) {
  if (meter.percent === null) return null;
  return (
    <Meter
      size={size}
      value={meter.percent}
      tone={meter.tone === "default" ? "primary" : meter.tone}
    />
  );
}

/**
 * The AI credit trigger in the app footer: a small meter with the credit used against the
 * allowance. It opens a quick view of this cycle's credit with a link to billing.
 */
export function AiCreditFooterControl({
  organizationSlug,
  showMeter = true,
}: {
  organizationSlug: string;
  /** Off beside another progress bar, where two of them would be hard to tell apart. */
  showMeter?: boolean;
}) {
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
        locale: intl.locale,
      }),
    [customer?.balances, customer?.subscriptions, intl.locale, plans],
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
          <Button variant={showMeter ? "secondary" : "ghost"} size="compact">
            <Text tagName="span" weight="semibold" tone="content" size="inherit">
              <FooterLabel hideBelow="small">
                <FormattedMessage {...planUsageSummaryMessages.aiCreditLabel} />
              </FooterLabel>
            </Text>
            {isLoading ? (
              <Skeleton height={1} width={14} />
            ) : showMeter && meter && !hasError ? (
              <Box tagName="span" display="flex" hideBelow="small">
                <Column tagName="span" width="3.5rem" alignY="center">
                  <AiCreditMeterBar meter={meter} size="small" />
                </Column>
              </Box>
            ) : null}
            {triggerValue ? (
              <span
                className={cn(
                  "max-w-28 truncate font-medium tabular-nums sm:max-w-40",
                  meterTextToneClassName[tone],
                )}
              >
                {triggerValue}
              </span>
            ) : null}
            <CaretUpIcon aria-hidden className="text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent
        side="top"
        align={showMeter ? "start" : "end"}
        sideOffset={8}
        spacing="1.5u"
        width="xl"
      >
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
        <PopoverTitle>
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
          <Rows spacing="1u">
            <Title tagName="p" typographyRole="card-title" tone="content" numeric="tabular">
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
            </Title>
            <AiCreditMeterBar meter={meter} size="medium" />
          </Rows>
          <div className="flex justify-between gap-3 text-xs leading-none">
            {meter.unlimited ? (
              <Text tagName="span" size="inherit" />
            ) : (
              <span
                className={cn(
                  "font-medium tabular-nums",
                  meterTextToneClassName[meter.tone],
                  meter.tone === "default" && "text-foreground",
                )}
              >
                {meter.overage ? (
                  <FormattedMessage
                    {...planUsageSummaryMessages.creditOverage}
                    values={{ amount: formatCreditUsd(intl, meter.overage) }}
                  />
                ) : (
                  <FormattedMessage
                    {...planUsageSummaryMessages.creditRemaining}
                    values={{ remaining: formatCreditUsd(intl, meter.remaining) }}
                  />
                )}
              </span>
            )}
            {meter.resetAt ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...planUsageSummaryMessages.creditResets}
                  values={{
                    date: formatDay(meter.resetAt, intl),
                  }}
                />
              </Text>
            ) : null}
          </div>
        </>
      ) : null}

      <OrgNavLink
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
        <ForwardIcon aria-hidden className="size-4" />
      </OrgNavLink>
    </>
  );
}
