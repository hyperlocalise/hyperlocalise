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
import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { AutumnClientError, useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { PlanUsageHashScroll } from "@/components/billing/plan-usage-hash-scroll";
import { clientAnalytics } from "@/lib/analytics/client";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  getActiveSubscription,
  availablePlansSectionId,
  planUsagePrimaryFeatureId,
  planUsageSectionId,
  resolveAiCreditMeter,
  resolveUsageDisplayBalance,
  resolvePlanUsageSummary,
  scrollToBillingSection,
  type AiCreditMeter,
} from "@/lib/billing/plan-usage";
import { cn } from "@/lib/primitives/cn";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { billingBalanceFeatureIds } from "@/lib/billing/usage-feature-labels";

import { billingSettingsContentMessages } from "./billing-settings-content.messages";
import { BillingAiUsageCard } from "./billing-ai-usage-card";
import { BillingCard, BillingCardHeader, BillingCardRow, formatBillingUsd } from "./billing-card";

const workspaceResourceFeatureIds = [
  autumnFeatureIds.seats,
  autumnFeatureIds.projects,
  autumnFeatureIds.automations,
  autumnFeatureIds.integrations,
] as const;

type WorkspaceResourceFeatureId = (typeof workspaceResourceFeatureIds)[number];

const workspaceResourceUsageFeatureIds = new Set<string>(workspaceResourceFeatureIds);

function BillingNotice({ title, description }: { title: ReactNode; description: ReactNode }) {
  return (
    <Rows spacing="1u">
      <TypographyP size="small" weight="medium" tone="content">
        {title}
      </TypographyP>
      <TypographyP wrapStyle="pretty" size="small" tone="subtle">
        {description}
      </TypographyP>
    </Rows>
  );
}

function BillingUnavailableCard() {
  return (
    <BillingNotice
      title={<FormattedMessage {...billingSettingsContentMessages.billingUnavailableTitle} />}
      description={
        <FormattedMessage {...billingSettingsContentMessages.billingUnavailableDescription} />
      }
    />
  );
}

function formatUsageValue(intl: IntlShape, featureId: string, value: number) {
  if (featureId === autumnFeatureIds.aiTokens) {
    return intl.formatNumber(value, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return intl.formatNumber(value, { maximumFractionDigits: 0 });
}

function isWorkspaceResourceFeatureId(featureId: string): featureId is WorkspaceResourceFeatureId {
  return workspaceResourceUsageFeatureIds.has(featureId);
}

function getLocalizedUsageFeatureLabel(intl: IntlShape, featureId: string) {
  switch (featureId) {
    case autumnFeatureIds.aiTokens:
      return intl.formatMessage(billingSettingsContentMessages.featureAiCredit);
    case autumnFeatureIds.translationJobs:
      return intl.formatMessage(billingSettingsContentMessages.featureTranslationJobs);
    case autumnFeatureIds.agentRuns:
      return intl.formatMessage(billingSettingsContentMessages.featureAgentRuns);
    case autumnFeatureIds.seats:
      return intl.formatMessage(billingSettingsContentMessages.featureSeats);
    case autumnFeatureIds.projects:
      return intl.formatMessage(billingSettingsContentMessages.featureProjects);
    case autumnFeatureIds.automations:
      return intl.formatMessage(billingSettingsContentMessages.featureAutomations);
    case autumnFeatureIds.integrations:
      return intl.formatMessage(billingSettingsContentMessages.featureIntegrations);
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
      return intl.formatMessage(billingSettingsContentMessages.billingReadForbidden);
    case "billing_write_forbidden":
      return intl.formatMessage(billingSettingsContentMessages.billingWriteForbidden);
    case "billing_customer_unavailable":
      return intl.formatMessage(billingSettingsContentMessages.billingCustomerUnavailable);
    case "unauthorized":
      return intl.formatMessage(billingSettingsContentMessages.billingUnauthorized);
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

  return intl.formatMessage(billingSettingsContentMessages.billingRequestFailed);
}

function formatCurrentPlanCopy({
  intl,
  hasActiveSubscription,
  isScheduledForCancel,
  renewalLabel,
}: {
  intl: IntlShape;
  hasActiveSubscription: boolean;
  isScheduledForCancel: boolean;
  renewalLabel: string | null;
}) {
  if (!hasActiveSubscription) {
    return intl.formatMessage(billingSettingsContentMessages.subscriptionEmptyDescription);
  }

  const renewal = renewalLabel
    ? intl.formatMessage(
        isScheduledForCancel
          ? billingSettingsContentMessages.accessUntilDate
          : billingSettingsContentMessages.renewsDate,
        { date: renewalLabel },
      )
    : null;
  const hint = intl.formatMessage(
    isScheduledForCancel
      ? billingSettingsContentMessages.subscriptionCancelingDescription
      : billingSettingsContentMessages.subscriptionActiveDescription,
  );

  return renewal ? `${renewal}. ${hint}` : hint;
}

function ConfiguredBillingSettingsPanel({
  canManageBilling,
  organizationSlug,
}: {
  canManageBilling: boolean;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { client, loading: goSvcLoading } = useGoSvcClient();
  const [actionPending, setActionPending] = useState<string | null>(null);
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
      }),
    [customer?.balances, customer?.subscriptions, plans],
  );
  const isScheduledForCancel = planUsageSummary.isScheduledForCancel;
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
        featureId,
        label: getLocalizedUsageFeatureLabel(intl, featureId),
        usageUnavailable:
          isResourceFeature &&
          (resourceUsageQuery.isLoading ||
            resourceUsageQuery.isError ||
            (!balance && resourceUsageQuery.isSuccess)),
        ...displayBalance,
      };
    });

  const billingError = customerError ?? plansError;
  const isLoading = customerLoading || plansLoading;

  async function runBillingAction(actionId: string, action: () => Promise<unknown>) {
    setActionPending(actionId);
    try {
      await action();
      await refetchCustomer();
    } catch (error) {
      toast.error(formatBillingError(intl, error));
    } finally {
      setActionPending(null);
    }
  }

  async function handleAttachPlan(planId: string) {
    clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.checkoutStarted, {
      status: "started",
      source: "billing",
    });
    await runBillingAction(`attach-${planId}`, async () => {
      await attach({ planId });
      clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.planAttached, {
        status: "succeeded",
        source: "billing",
      });
    });
  }

  async function handleCancelSubscription() {
    if (!activePlanId) {
      return;
    }

    await runBillingAction("cancel", () =>
      updateSubscription({
        planId: activePlanId,
        cancelAction: "cancel_end_of_cycle",
      }),
    );
  }

  async function handleUncancelSubscription() {
    if (!activePlanId) {
      return;
    }

    await runBillingAction("uncancel", () =>
      updateSubscription({
        planId: activePlanId,
        cancelAction: "uncancel",
      }),
    );
  }

  async function handleOpenPortal() {
    const returnUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/org/${organizationSlug}/settings/billing`
        : undefined;

    await runBillingAction("portal", () => openCustomerPortal({ returnUrl }));
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <BillingPageHeading />
        <BillingNotice
          title={<FormattedMessage {...billingSettingsContentMessages.loadingTitle} />}
          description={<FormattedMessage {...billingSettingsContentMessages.loadingDescription} />}
        />
      </div>
    );
  }

  if (billingError) {
    return (
      <Rows spacing="3u">
        <BillingPageHeading />
        <BillingNotice
          title={<FormattedMessage {...billingSettingsContentMessages.loadErrorTitle} />}
          description={formatBillingError(intl, billingError)}
        />
        <Row spacing="0">
          <Button variant="outline" size="sm" onClick={() => void refetchCustomer()}>
            <FormattedMessage {...billingSettingsContentMessages.tryAgain} />
          </Button>
        </Row>
      </Rows>
    );
  }

  const planName =
    planUsageSummary.activePlanName ??
    intl.formatMessage(billingSettingsContentMessages.noActivePlanTitle);
  const planCopy = formatCurrentPlanCopy({
    intl,
    hasActiveSubscription: Boolean(activeSubscription),
    isScheduledForCancel,
    renewalLabel: planUsageSummary.renewalLabel,
  });
  const invoices = [...(customer?.invoices ?? [])]
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, 3);

  return (
    <div className="flex flex-col gap-6" data-testid="page-billing">
      <BillingPageHeading
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={!canManageBilling || actionPending !== null}
            onClick={() => void handleOpenPortal()}
          >
            {actionPending === "portal" ? (
              <FormattedMessage {...billingSettingsContentMessages.openingPortal} />
            ) : (
              <>
                <FormattedMessage {...billingSettingsContentMessages.manageBilling} />
                <ArrowUpRightIcon data-icon="inline-end" />
              </>
            )}
          </Button>
        }
      />
      {!canManageBilling ? (
        <TypographyP className="-mt-4" size="xsmall" tone="subtle">
          <FormattedMessage {...billingSettingsContentMessages.adminOnlyPortal} />
        </TypographyP>
      ) : null}

      <div className="flex flex-col gap-4 lg:flex-row">
        <BillingAiCreditCard
          meter={aiCreditMeter}
          cycleStart={activeSubscription?.currentPeriodStart ?? null}
          cycleEnd={activeSubscription?.currentPeriodEnd ?? aiCreditMeter?.resetAt ?? null}
        />

        <BillingCard className="gap-2 lg:w-70.5 lg:shrink-0" data-testid="billing-plan-card">
          <p className="text-[0.8125rem] leading-5 font-medium text-muted-foreground">
            <FormattedMessage {...billingSettingsContentMessages.currentPlanLabel} />
          </p>
          <div className="flex items-center gap-2">
            <p className="min-w-0 truncate text-2xl leading-7.5 font-semibold text-foreground">
              {planName}
            </p>
            {activeSubscription && isScheduledForCancel ? (
              <Badge variant="secondary">
                <FormattedMessage {...billingSettingsContentMessages.statusCanceling} />
              </Badge>
            ) : null}
          </div>
          <p className="text-[0.8125rem] leading-5 text-muted-foreground">{planCopy}</p>
          <div className="flex flex-wrap items-center gap-1 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => scrollToBillingSection(availablePlansSectionId)}
            >
              <FormattedMessage {...billingSettingsContentMessages.viewPlans} />
            </Button>
            {canManageBilling && isScheduledForCancel ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={actionPending !== null}
                onClick={() => void handleUncancelSubscription()}
              >
                {actionPending === "uncancel" ? (
                  <FormattedMessage {...billingSettingsContentMessages.restoringSubscription} />
                ) : (
                  <FormattedMessage {...billingSettingsContentMessages.restoreSubscription} />
                )}
              </Button>
            ) : null}
            {canManageBilling && activeSubscription && !isScheduledForCancel ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={actionPending !== null}
                onClick={() => void handleCancelSubscription()}
              >
                {actionPending === "cancel" ? (
                  <FormattedMessage {...billingSettingsContentMessages.schedulingCancel} />
                ) : (
                  <FormattedMessage {...billingSettingsContentMessages.cancelAtPeriodEnd} />
                )}
              </Button>
            ) : null}
          </div>
        </BillingCard>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row">
        <BillingAiUsageCard
          organizationSlug={organizationSlug}
          cycleStart={activeSubscription?.currentPeriodStart ?? null}
        />

        <BillingCard className="gap-2.5 lg:w-70.5 lg:shrink-0">
          <BillingCardHeader
            title={<FormattedMessage {...billingSettingsContentMessages.workspaceLimits} />}
          />
          <div className="flex flex-col">
            {usageRows.map((row) => (
              <BillingCardRow
                key={row.featureId}
                label={row.label}
                value={
                  row.usageUnavailable ? (
                    <FormattedMessage
                      {...billingSettingsContentMessages.planLimit}
                      values={{ granted: formatUsageValue(intl, row.featureId, row.granted) }}
                    />
                  ) : row.unlimited ? (
                    <FormattedMessage {...billingSettingsContentMessages.unlimited} />
                  ) : (
                    <FormattedMessage
                      {...billingSettingsContentMessages.usageUsed}
                      values={{
                        usage: formatUsageValue(intl, row.featureId, row.usage),
                        granted: formatUsageValue(intl, row.featureId, row.granted),
                      }}
                    />
                  )
                }
              />
            ))}
          </div>
        </BillingCard>
      </div>

      <BillingCard>
        <BillingCardHeader
          title={<FormattedMessage {...billingSettingsContentMessages.invoicesTitle} />}
          action={
            canManageBilling ? (
              <button
                type="button"
                disabled={actionPending !== null}
                onClick={() => void handleOpenPortal()}
                className="inline-flex items-center gap-1 text-[0.8125rem] leading-5 font-semibold text-primary hover:underline disabled:opacity-50"
              >
                <FormattedMessage {...billingSettingsContentMessages.viewAllInvoices} />
                <ArrowUpRightIcon aria-hidden className="size-3.5" />
              </button>
            ) : null
          }
        />
        {invoices.length === 0 ? (
          <p className="border-t border-border pt-3 text-[0.8125rem] leading-5 text-muted-foreground">
            <FormattedMessage {...billingSettingsContentMessages.noInvoices} />
          </p>
        ) : (
          <ul className="flex flex-col">
            {invoices.map((invoice) => (
              <li
                key={invoice.id}
                className="flex h-8.5 items-center gap-3 border-t border-border text-[0.8125rem] leading-5"
              >
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                  {invoice.hostedInvoiceUrl ? (
                    <a
                      href={invoice.hostedInvoiceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {intl.formatDate(new Date(invoice.createdAt), { dateStyle: "medium" })}
                    </a>
                  ) : (
                    intl.formatDate(new Date(invoice.createdAt), { dateStyle: "medium" })
                  )}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {formatBillingUsd(intl, invoice.total, invoice.currency)}
                </span>
                <InvoiceStatus status={invoice.status} />
              </li>
            ))}
          </ul>
        )}
      </BillingCard>

      <BillingCard id={availablePlansSectionId} className="scroll-mt-4 gap-0">
        <BillingCardHeader
          title={<FormattedMessage {...billingSettingsContentMessages.availablePlansTitle} />}
        />
        <div className="flex flex-col pt-3">
          {(plans ?? []).map((plan) => {
            const isCurrentPlan = plan.id === activePlanId;
            return (
              <div key={plan.id} className="border-t border-border py-3">
                <Row spacing="2u" align="spaceBetween" alignY="center">
                  <Rows spacing="0.5u">
                    <TypographyP
                      className="leading-tight"
                      size="small"
                      weight="medium"
                      tone="content"
                    >
                      {plan.name}
                    </TypographyP>
                    <TypographyP className="leading-tight" size="small" tone="subtle">
                      {plan.description ?? (
                        <FormattedMessage
                          {...billingSettingsContentMessages.planDescriptionFallback}
                        />
                      )}
                    </TypographyP>
                  </Rows>
                  {isCurrentPlan ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...billingSettingsContentMessages.currentPlan} />
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canManageBilling || actionPending !== null}
                      onClick={() => void handleAttachPlan(plan.id)}
                    >
                      {actionPending === `attach-${plan.id}` ? (
                        <FormattedMessage {...billingSettingsContentMessages.startingPlan} />
                      ) : (
                        <FormattedMessage {...billingSettingsContentMessages.selectPlan} />
                      )}
                    </Button>
                  )}
                </Row>
              </div>
            );
          })}
          {!plans?.length ? (
            <TypographyP className="border-t border-border py-3" size="small" tone="subtle">
              <FormattedMessage {...billingSettingsContentMessages.noPlansConfigured} />
            </TypographyP>
          ) : null}
        </div>
      </BillingCard>
    </div>
  );
}

function InvoiceStatus({ status }: { status: string }) {
  if (status === "paid") {
    return (
      <span className="w-12 shrink-0 text-end font-medium text-success">
        <FormattedMessage {...billingSettingsContentMessages.invoicePaid} />
      </span>
    );
  }
  if (status === "open") {
    return (
      <span className="w-12 shrink-0 text-end font-medium text-warning">
        <FormattedMessage {...billingSettingsContentMessages.invoiceOpen} />
      </span>
    );
  }
  return (
    <span className="shrink-0 text-end font-medium text-muted-foreground capitalize">
      {/* Other statuses (draft, void, uncollectible) show as the billing provider names them. */}
      {status.replaceAll("_", " ")}
    </span>
  );
}

function BillingAiCreditCard({
  meter,
  cycleStart,
  cycleEnd,
}: {
  meter: AiCreditMeter | null;
  cycleStart: number | null;
  cycleEnd: number | null;
}) {
  const intl = useIntl();
  const cycleLabel =
    cycleStart && cycleEnd
      ? intl.formatDateTimeRange(new Date(cycleStart), new Date(cycleEnd), {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;

  return (
    <BillingCard
      id={planUsageSectionId}
      className="min-w-0 flex-1 scroll-mt-4 gap-4 bg-primary-muted"
    >
      <BillingCardHeader
        title={<FormattedMessage {...billingSettingsContentMessages.aiCreditThisCycle} />}
        action={
          cycleLabel ? (
            <span className="text-[0.8125rem] leading-5 text-muted-foreground">{cycleLabel}</span>
          ) : null
        }
      />
      {!meter ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...billingSettingsContentMessages.aiCreditNoAllowance} />
        </TypographyP>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
            <p className="font-heading text-[2.5rem] leading-11 font-semibold tracking-[-0.04em] text-foreground tabular-nums">
              {formatBillingUsd(intl, meter.usage)}
            </p>
            <p className="pb-1 text-sm leading-5 text-muted-foreground">
              {meter.unlimited ? (
                <FormattedMessage {...billingSettingsContentMessages.aiCreditUnlimited} />
              ) : (
                <FormattedMessage
                  {...billingSettingsContentMessages.aiCreditIncluded}
                  values={{ granted: formatBillingUsd(intl, meter.granted) }}
                />
              )}
            </p>
          </div>
          {meter.percent !== null ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(meter.percent)}
              aria-label={intl.formatMessage(billingSettingsContentMessages.aiCreditThisCycle)}
              className="flex h-2 w-full overflow-hidden rounded-sm bg-secondary"
            >
              <span
                className={cn(
                  "h-full",
                  meter.tone === "critical"
                    ? "bg-destructive"
                    : meter.tone === "warning"
                      ? "bg-warning"
                      : "bg-primary",
                )}
                style={{ width: `${meter.percent}%` }}
              />
            </div>
          ) : null}
          <div className="flex justify-between gap-3 text-[0.8125rem] leading-5">
            {meter.unlimited ? (
              <span />
            ) : (
              <span className="font-semibold text-foreground tabular-nums">
                <FormattedMessage
                  {...billingSettingsContentMessages.usageRemaining}
                  values={{ remaining: formatBillingUsd(intl, meter.remaining) }}
                />
              </span>
            )}
            {meter.resetAt ? (
              <span className="text-muted-foreground">
                <FormattedMessage
                  {...billingSettingsContentMessages.resetsOn}
                  values={{
                    date: intl.formatDate(new Date(meter.resetAt), {
                      month: "short",
                      day: "numeric",
                    }),
                  }}
                />
              </span>
            ) : null}
          </div>
        </>
      )}
    </BillingCard>
  );
}

function BillingPageHeading({ action }: { action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl leading-9 font-semibold tracking-tight text-foreground">
          <FormattedMessage {...billingSettingsContentMessages.pageTitle} />
        </h1>
        <p className="text-sm leading-5 text-muted-foreground">
          <FormattedMessage {...billingSettingsContentMessages.pageDescription} />
        </p>
      </div>
      {action}
    </div>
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
    <div className="w-full max-w-[71rem] py-3 sm:px-4">
      <PlanUsageHashScroll organizationSlug={organizationSlug} />
      {autumnConfigured ? (
        <ConfiguredBillingSettingsPanel
          canManageBilling={canManageBilling}
          organizationSlug={organizationSlug}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <BillingPageHeading />
          <BillingUnavailableCard />
        </div>
      )}
    </div>
  );
}
