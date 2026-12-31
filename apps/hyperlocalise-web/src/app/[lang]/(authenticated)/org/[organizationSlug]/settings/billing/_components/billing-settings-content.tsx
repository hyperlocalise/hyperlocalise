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
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AutumnClientError, useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { PlanUsageHashScroll } from "@/components/billing/plan-usage-hash-scroll";
import { clientAnalytics } from "@/lib/analytics/client";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { hasContractPlan, isSalesLedPlan } from "@/lib/billing/autumn-route-access";
import {
  availablePlansSectionId,
  getActiveSubscription,
  planUsagePrimaryFeatureId,
  planUsageSectionId,
  resolveAiCreditMeter,
  resolvePlanUsageSummary,
  resolveUsageDisplayBalance,
  scrollToBillingSection,
} from "@/lib/billing/plan-usage";
import { billingBalanceFeatureIds } from "@/lib/billing/usage-feature-labels";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  BillingNoticeView,
  BillingPageView,
  BillingPageLoading,
} from "@/packages/workspace/viewing-billing/billing-page-view";
import { billingSettingsContentMessages as messages } from "@/packages/workspace/viewing-billing/billing.messages";

import { BillingAiUsageCard } from "./billing-ai-usage-card";
import { BillingAutoTopup } from "./billing-auto-topup";

const workspaceResourceFeatureIds = [
  autumnFeatureIds.seats,
  autumnFeatureIds.projects,
  autumnFeatureIds.automations,
  autumnFeatureIds.integrations,
] as const;

type WorkspaceResourceFeatureId = (typeof workspaceResourceFeatureIds)[number];

const workspaceResourceUsageFeatureIds = new Set<string>(workspaceResourceFeatureIds);

function isWorkspaceResourceFeatureId(featureId: string): featureId is WorkspaceResourceFeatureId {
  return workspaceResourceUsageFeatureIds.has(featureId);
}

function getLocalizedUsageFeatureLabel(intl: IntlShape, featureId: string) {
  switch (featureId) {
    case autumnFeatureIds.aiTokens:
      return intl.formatMessage(messages.featureAiCredit);
    case autumnFeatureIds.translationJobs:
      return intl.formatMessage(messages.featureTranslationJobs);
    case autumnFeatureIds.agentRuns:
      return intl.formatMessage(messages.featureAgentRuns);
    case autumnFeatureIds.seats:
      return intl.formatMessage(messages.featureSeats);
    case autumnFeatureIds.projects:
      return intl.formatMessage(messages.featureProjects);
    case autumnFeatureIds.automations:
      return intl.formatMessage(messages.featureAutomations);
    case autumnFeatureIds.integrations:
      return intl.formatMessage(messages.featureIntegrations);
    default:
      return featureId.replaceAll("_", " ");
  }
}

function getBillingErrorCode(error: unknown): string | null {
  if (error instanceof AutumnClientError) {
    return error.code;
  }

  if (error && typeof error === "object" && ("error" in error || "code" in error)) {
    const apiError = error as { error?: string; code?: string };
    return apiError.error ?? apiError.code ?? null;
  }

  return null;
}

function formatBillingError(intl: IntlShape, error: unknown): string {
  switch (getBillingErrorCode(error)) {
    case "billing_read_forbidden":
      return intl.formatMessage(messages.billingReadForbidden);
    case "billing_write_forbidden":
      return intl.formatMessage(messages.billingWriteForbidden);
    case "billing_customer_unavailable":
      return intl.formatMessage(messages.billingCustomerUnavailable);
    case "unauthorized":
      return intl.formatMessage(messages.billingUnauthorized);
    default:
      break;
  }

  if (error instanceof AutumnClientError && error.message) {
    return error.message;
  }

  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message;
    if (message) {
      return message;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return intl.formatMessage(messages.billingRequestFailed);
}

/** Loads the plan and changes it. */
function ConfiguredBillingSettingsPanel({
  canManageBilling,
  organizationSlug,
}: {
  canManageBilling: boolean;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { client, loading: goSvcLoading } = useGoSvcClient();
  const {
    data: customer,
    isLoading: customerLoading,
    error: customerError,
    refetch: refetchCustomer,
    attach,
    updateSubscription,
    openCustomerPortal,
  } = useCustomer({ expand: ["invoices"] });
  const { data: plans, isLoading: plansLoading, error: plansError } = useListPlans();
  const resourceUsageQuery = useQuery({
    queryKey: ["billing-resource-usage", organizationSlug],
    enabled: !goSvcLoading,
    queryFn: async ({ signal }) => {
      const body = await client.billing.resourceUsage(organizationSlug, { signal });
      return body.resourceUsage;
    },
  });

  const activeSubscription = useMemo(
    () => getActiveSubscription(customer?.subscriptions),
    [customer?.subscriptions],
  );

  const activePlanId = activeSubscription?.planId ?? null;
  const planUsageSummary = useMemo(
    () =>
      resolvePlanUsageSummary({
        subscriptions: customer?.subscriptions,
        balances: customer?.balances,
        plans,
        locale: intl.locale,
      }),
    [customer?.balances, customer?.subscriptions, intl.locale, plans],
  );
  const aiCreditMeter = useMemo(
    () => resolveAiCreditMeter(customer?.balances),
    [customer?.balances],
  );
  const usageRows = billingBalanceFeatureIds
    .filter((featureId) => featureId !== planUsagePrimaryFeatureId)
    .map((featureId) => {
      const balance = customer?.balances?.[featureId];
      const isResourceFeature = isWorkspaceResourceFeatureId(featureId);
      const localUsage = isWorkspaceResourceFeatureId(featureId)
        ? resourceUsageQuery.data?.[featureId]
        : undefined;
      const displayBalance = resolveUsageDisplayBalance({ balance, localUsage });
      return {
        id: featureId,
        label: getLocalizedUsageFeatureLabel(intl, featureId),
        isUsageUnknown:
          isResourceFeature &&
          (resourceUsageQuery.isLoading ||
            resourceUsageQuery.isError ||
            (!balance && resourceUsageQuery.isSuccess)),
        ...displayBalance,
      };
    });

  const billingError = customerError ?? plansError;
  const isLoading = customerLoading || plansLoading;

  /** Loads the plan again after a change. An error says the reason in its message. */
  async function change(action: () => Promise<unknown>) {
    try {
      await action();
      await refetchCustomer();
    } catch (error) {
      throw new Error(formatBillingError(intl, error), { cause: error });
    }
  }

  const openPortal = () =>
    change(() =>
      openCustomerPortal({
        returnUrl: `${window.location.origin}/org/${organizationSlug}/settings/billing`,
      }),
    );

  function selectPlan(planId: string) {
    clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.checkoutStarted, {
      status: "started",
      source: "billing",
    });
    return change(async () => {
      await attach({ planId });
      clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.planAttached, {
        status: "succeeded",
        source: "billing",
      });
    });
  }

  async function updatePlan(cancelAction: "cancel_end_of_cycle" | "uncancel") {
    if (activePlanId) {
      await change(() => updateSubscription({ planId: activePlanId, cancelAction }));
    }
  }

  if (isLoading) {
    return <BillingPageLoading />;
  }

  if (billingError) {
    return (
      <BillingNoticeView
        title={<FormattedMessage {...messages.loadErrorTitle} />}
        description={formatBillingError(intl, billingError)}
        onRetry={() => void refetchCustomer()}
      />
    );
  }

  const cycleStart = activeSubscription?.currentPeriodStart ?? null;
  return (
    <BillingPageView
      plan={{
        id: activePlanId,
        name: planUsageSummary.activePlanName,
        isActive: activeSubscription !== null,
        hasContract: hasContractPlan(customer?.subscriptions),
        isScheduledForCancel: planUsageSummary.isScheduledForCancel,
        renewalLabel: planUsageSummary.renewalLabel,
        cycleStart,
        cycleEnd: activeSubscription?.currentPeriodEnd ?? null,
        aiCredit: aiCreditMeter,
        limits: usageRows,
        invoices: customer?.invoices ?? [],
      }}
      offers={(plans ?? []).map((offer) => ({ ...offer, isSalesLed: isSalesLedPlan(offer.id) }))}
      canManageBilling={canManageBilling}
      aiCreditByFeature={
        <BillingAiUsageCard organizationSlug={organizationSlug} cycleStart={cycleStart} />
      }
      autoTopup={
        <BillingAutoTopup
          organizationSlug={organizationSlug}
          canManageBilling={canManageBilling}
          onOpenPortal={openPortal}
        />
      }
      usageSectionId={planUsageSectionId}
      plansSectionId={availablePlansSectionId}
      onViewPlans={() => scrollToBillingSection(availablePlansSectionId)}
      onOpenPortal={openPortal}
      onSelectPlan={selectPlan}
      onCancelPlan={() => updatePlan("cancel_end_of_cycle")}
      onRestorePlan={() => updatePlan("uncancel")}
      renderContactLink={() => <OrgNavLink href="/contact" />}
    />
  );
}

export function BillingSettingsPageContent({
  autumnConfigured,
  canManageBilling,
  organizationSlug,
}: {
  autumnConfigured: boolean;
  canManageBilling: boolean;
  organizationSlug: string;
}) {
  return (
    <main className="w-full max-w-[71rem] py-3 sm:px-4">
      <PlanUsageHashScroll organizationSlug={organizationSlug} />
      {autumnConfigured ? (
        <ConfiguredBillingSettingsPanel
          canManageBilling={canManageBilling}
          organizationSlug={organizationSlug}
        />
      ) : (
        <BillingNoticeView
          title={<FormattedMessage {...messages.billingUnavailableTitle} />}
          description={<FormattedMessage {...messages.billingUnavailableDescription} />}
        />
      )}
    </main>
  );
}
