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
import { CreditCardIcon } from "@phosphor-icons/react";
import { useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import {
  buildAvailablePlansHref,
  buildPlanUsageHref,
  hasPlanUsageMeter,
  resolvePlanUsageSummary,
  type ResolvedPlanUsageSummary,
} from "@/lib/billing/plan-usage";

import { planUsageSummaryMessages } from "./plan-usage-summary.messages";

function PlanUsageSummarySkeleton() {
  const intl = useIntl();

  return (
    <div
      className="flex flex-col gap-3 py-2"
      aria-label={intl.formatMessage(planUsageSummaryMessages.loadingPlanUsageAriaLabel)}
    >
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-2 w-full" />
      <Skeleton className="h-3 w-36" />
    </div>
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <TypographyP size="small" weight="medium" tone="content">
          {planName}
        </TypographyP>
        {renewalCopy ? (
          <TypographyP size="small" tone="subtle">
            {renewalCopy}
          </TypographyP>
        ) : null}
      </div>
      {summary.usageProgressPercent !== null ? (
        <Progress
          value={summary.usageProgressPercent}
          aria-label={summary.usageSummary}
          className="[&_[data-slot=progress-track]]:h-2"
        />
      ) : null}
      <TypographyP className="tabular-nums" size="small" tone="subtlest">
        {summary.usageSummary}
      </TypographyP>
    </div>
  );
}

export function PlanUsageFooterControl({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const closeDialog = () => setOpen(false);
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

  const isLoading = customerLoading || plansLoading;
  const hasError = Boolean(customerError || plansError);
  const hasActivePlan = Boolean(summary.activePlanName || hasPlanUsageMeter(summary));
  const planName = isLoading
    ? intl.formatMessage(planUsageSummaryMessages.loadingPlan)
    : (summary.activePlanName ?? intl.formatMessage(planUsageSummaryMessages.chooseAPlan));

  const dialogTitle = isLoading ? (
    <FormattedMessage {...planUsageSummaryMessages.loadingWorkspacePlanTitle} />
  ) : hasActivePlan ? (
    <FormattedMessage
      {...planUsageSummaryMessages.activeWorkspacePlanTitle}
      values={{
        planName:
          summary.activePlanName ??
          intl.formatMessage(planUsageSummaryMessages.currentPlanFallback),
      }}
    />
  ) : (
    <FormattedMessage {...planUsageSummaryMessages.chooseWorkspacePlanTitle} />
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            aria-label={intl.formatMessage(planUsageSummaryMessages.openPlanUsageAriaLabel, {
              planName,
            })}
          >
            <CreditCardIcon data-icon="inline-start" />
            <span className="max-w-40 truncate">{planName}</span>
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex size-9 items-center justify-center rounded-full bg-muted text-foreground">
            <CreditCardIcon className="size-5" />
          </div>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            <FormattedMessage {...planUsageSummaryMessages.dialogDescription} />
          </DialogDescription>
        </DialogHeader>

        <Separator />

        {isLoading ? <PlanUsageSummarySkeleton /> : null}
        {hasError ? (
          <TypographyP size="small" tone="critical">
            <FormattedMessage {...planUsageSummaryMessages.loadError} />
          </TypographyP>
        ) : null}
        {!isLoading && !hasError ? <PlanUsageSummaryContent summary={summary} /> : null}

        <DialogFooter>
          <Button
            variant="ghost"
            render={<Link href={buildAvailablePlansHref(organizationSlug)} />}
            onClick={closeDialog}
          >
            <FormattedMessage {...planUsageSummaryMessages.seeAllPlans} />
          </Button>
          <Button
            render={<Link href={buildPlanUsageHref(organizationSlug)} />}
            onClick={closeDialog}
          >
            <CreditCardIcon data-icon="inline-start" />
            <FormattedMessage {...planUsageSummaryMessages.openBilling} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
