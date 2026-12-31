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
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import { getUsageFeatureLabel } from "@/lib/billing/usage-feature-labels";

/** DOM id for the billing page plan usage section. */
export const planUsageSectionId = "plan-usage";

/** DOM id for the billing page available plans section. */
export const availablePlansSectionId = "available-plans";

export function buildBillingSectionHref(organizationSlug: string, sectionId: string) {
  return `/org/${organizationSlug}/settings/billing#${sectionId}`;
}

export function buildPlanUsageHref(organizationSlug: string) {
  return buildBillingSectionHref(organizationSlug, planUsageSectionId);
}

export function buildAvailablePlansHref(organizationSlug: string) {
  return buildBillingSectionHref(organizationSlug, availablePlansSectionId);
}

export function isPlanUsageBillingPath(pathname: string, organizationSlug: string) {
  const billingPath = `/org/${organizationSlug}/settings/billing`;
  return pathname === billingPath || pathname.endsWith(billingPath);
}

export function scrollToBillingSection(
  sectionId: string,
  behavior: ScrollBehavior = preferredScrollBehavior(),
) {
  const attemptScroll = (retriesLeft: number) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior, block: "start" });
      return;
    }

    if (retriesLeft > 0) {
      requestAnimationFrame(() => attemptScroll(retriesLeft - 1));
    }
  };

  attemptScroll(90);
}

export function scrollToPlanUsageSection(behavior: ScrollBehavior = preferredScrollBehavior()) {
  scrollToBillingSection(planUsageSectionId, behavior);
}

/** Primary meter shown in plan usage summaries (sidebar and billing). */
export const planUsagePrimaryFeatureId = autumnFeatureIds.aiTokens;

type AutumnPlanListItem = {
  id: string;
  name: string;
};

type AutumnSubscription = {
  planId?: string | null;
  status?: string | null;
  canceledAt?: number | null;
  currentPeriodStart?: number | null;
  currentPeriodEnd?: number | null;
  plan?: {
    name?: string | null;
  } | null;
};

export type AutumnUsageBalance = {
  usage?: number | null;
  remaining?: number | null;
  granted?: number | null;
  unlimited?: boolean | null;
  /** Usage over what was granted goes on, and is invoiced. */
  overageAllowed?: boolean | null;
  nextResetAt?: number | null;
};

export function formatPlanIdLabel(planId: string) {
  return planId
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function resolveActivePlanName(input: {
  activePlanId: string | null;
  activeSubscriptionPlanName?: string | null;
  plans: AutumnPlanListItem[] | undefined;
}) {
  if (input.activeSubscriptionPlanName) {
    return input.activeSubscriptionPlanName;
  }

  if (!input.activePlanId) {
    return null;
  }

  const planFromList = input.plans?.find((plan) => plan.id === input.activePlanId);
  if (planFromList?.name) {
    return planFromList.name;
  }

  return formatPlanIdLabel(input.activePlanId);
}

export function getActiveSubscription(
  subscriptions: AutumnSubscription[] | undefined | null,
): AutumnSubscription | null {
  if (!subscriptions?.length) {
    return null;
  }

  return (
    subscriptions.find((subscription) => subscription.status === "active") ??
    subscriptions[0] ??
    null
  );
}

export function formatRenewalDate(timestamp: number | null | undefined, locale: string) {
  if (!timestamp) {
    return null;
  }

  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(timestamp));
}

export function formatCompactUsageValue(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatAiCreditUsd(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

export function getUsageProgressPercent(input: {
  usage: number;
  granted: number;
  unlimited?: boolean | null;
}) {
  if (input.unlimited || input.granted <= 0) {
    return null;
  }

  return Math.min(100, Math.max(0, (input.usage / input.granted) * 100));
}

export function resolveUsageDisplayBalance(input: {
  balance: AutumnUsageBalance | undefined;
  localUsage?: number;
}) {
  const granted = input.balance?.granted ?? 0;
  const unlimited = input.balance?.unlimited ?? false;
  const usage = input.localUsage ?? input.balance?.usage ?? 0;

  return {
    usage,
    granted,
    unlimited,
    remaining:
      input.localUsage === undefined || unlimited
        ? (input.balance?.remaining ?? 0)
        : Math.max(0, granted - usage),
    nextResetAt: input.balance?.nextResetAt ?? null,
  };
}

export function formatPrimaryUsageSummary(input: {
  usage: number;
  granted: number;
  unlimited?: boolean | null;
  unitLabel?: string;
  locale: string;
}) {
  const unitLabel = input.unitLabel ?? getUsageFeatureLabel(planUsagePrimaryFeatureId) ?? "usage";
  const summaryUnitLabel = unitLabel === "AI Credit" ? "AI credits" : unitLabel.toLowerCase();

  if (input.unlimited) {
    return "Unlimited usage";
  }

  if (unitLabel === "AI Credit") {
    return `${formatAiCreditUsd(input.usage, input.locale)} / ${formatAiCreditUsd(input.granted, input.locale)} AI credit used`;
  }

  return `${formatCompactUsageValue(input.usage, input.locale)} / ${formatCompactUsageValue(input.granted, input.locale)} ${summaryUnitLabel} used`;
}

export function resolvePlanUsageSummary(input: {
  subscriptions: AutumnSubscription[] | undefined | null;
  balances: Record<string, AutumnUsageBalance | undefined> | undefined | null;
  plans: AutumnPlanListItem[] | undefined;
  /** The app's language, for the renewal date and the amounts. */
  locale: string;
}) {
  const activeSubscription = getActiveSubscription(input.subscriptions);
  const activePlanId = activeSubscription?.planId ?? null;
  const isScheduledForCancel = Boolean(
    activeSubscription?.canceledAt && activeSubscription.status === "active",
  );
  const activePlanName = activeSubscription
    ? resolveActivePlanName({
        activePlanId,
        activeSubscriptionPlanName: activeSubscription.plan?.name,
        plans: input.plans,
      })
    : null;

  const primaryBalance = input.balances?.[planUsagePrimaryFeatureId];
  const usage = primaryBalance?.usage ?? 0;
  const granted = primaryBalance?.granted ?? 0;
  const unlimited = primaryBalance?.unlimited ?? false;
  const renewalTimestamp =
    activeSubscription?.currentPeriodEnd ?? primaryBalance?.nextResetAt ?? null;
  const renewalLabel = formatRenewalDate(renewalTimestamp, input.locale);

  return {
    activePlanName,
    isScheduledForCancel,
    renewalLabel,
    renewalCopy: renewalLabel
      ? isScheduledForCancel
        ? `Access until ${renewalLabel}`
        : `Renews on ${renewalLabel}`
      : null,
    usageSummary: formatPrimaryUsageSummary({
      usage,
      granted,
      unlimited,
      locale: input.locale,
    }),
    usageProgressPercent: getUsageProgressPercent({ usage, granted, unlimited }),
    unlimited,
  };
}

export type ResolvedPlanUsageSummary = ReturnType<typeof resolvePlanUsageSummary>;

export function hasPlanUsageMeter(summary: ResolvedPlanUsageSummary) {
  return summary.unlimited || summary.usageProgressPercent !== null;
}

/** Share of the AI credit allowance at which the meter turns to a warning accent. */
export const AI_CREDIT_WARNING_PERCENT = 80;

export type AiCreditMeterTone = "default" | "warning" | "critical";

export type AiCreditMeter = {
  usage: number;
  granted: number;
  remaining: number;
  unlimited: boolean;
  /**
   * The usage over the credit since it last reset, zero while there is credit left. Some of it may be
   * on an invoice already. Null on a plan whose AI work stops when the credit is used up.
   */
  overage: number | null;
  /** Share of the allowance used, 0–100, or null when there is no fixed allowance. */
  percent: number | null;
  tone: AiCreditMeterTone;
  resetAt: number | null;
};

/** The AI credit meter shown in the app footer and on the billing page. */
export function resolveAiCreditMeter(
  balances: Record<string, AutumnUsageBalance | undefined> | undefined | null,
): AiCreditMeter | null {
  const balance = balances?.[planUsagePrimaryFeatureId];
  if (!balance) {
    return null;
  }

  const usage = balance.usage ?? 0;
  const granted = balance.granted ?? 0;
  const unlimited = balance.unlimited ?? false;
  const percent = getUsageProgressPercent({ usage, granted, unlimited });
  const overage = balance.overageAllowed && !unlimited ? Math.max(0, usage - granted) : null;
  const tone: AiCreditMeterTone =
    percent === null || overage !== null
      ? "default"
      : percent >= 100
        ? "critical"
        : percent >= AI_CREDIT_WARNING_PERCENT
          ? "warning"
          : "default";

  return {
    usage,
    granted,
    remaining: unlimited ? 0 : Math.max(0, balance.remaining ?? granted - usage),
    unlimited,
    overage,
    percent,
    tone,
    resetAt: balance.nextResetAt ?? null,
  };
}
