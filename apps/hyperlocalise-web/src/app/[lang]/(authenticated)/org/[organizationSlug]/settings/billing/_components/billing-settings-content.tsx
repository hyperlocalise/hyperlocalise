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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Column } from "@/components/ui/layout/column";
import { PageHeader } from "@/components/ui/page-header";
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AutumnClientError, useCustomer, useListPlans } from "autumn-js/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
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
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { billingBalanceFeatureIds } from "@/lib/billing/usage-feature-labels";
import { List, ListItem } from "@/components/ui/list";
import { Meter } from "@/components/ui/meter";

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
      <Text size="small" weight="medium" tone="content">
        {title}
      </Text>
      <Text wrapStyle="pretty" size="small" tone="subtle">
        {description}
      </Text>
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
  const failure = useFailureNotice();
  const [failedAction, setFailedAction] = useState<string | null>(null);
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

  async function runBillingAction(
    actionId: string,
    failed: MessageDescriptor,
    action: () => Promise<unknown>,
  ) {
    failure.clear();
    setActionPending(actionId);
    try {
      await action();
      await refetchCustomer();
    } catch (error) {
      setFailedAction(actionId);
      failure.show(intl.formatMessage(failed), formatBillingError(intl, error));
    } finally {
      setActionPending(null);
    }
  }

  async function handleAttachPlan(planId: string) {
    clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.checkoutStarted, {
      status: "started",
      source: "billing",
    });
    await runBillingAction(
      `attach-${planId}`,
      billingSettingsContentMessages.attachFailed,
      async () => {
        await attach({ planId });
        clientAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.planAttached, {
          status: "succeeded",
          source: "billing",
        });
      },
    );
  }

  async function handleCancelSubscription() {
    if (!activePlanId) {
      return;
    }

    await runBillingAction("cancel", billingSettingsContentMessages.cancelFailed, () =>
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

    await runBillingAction("uncancel", billingSettingsContentMessages.restoreFailed, () =>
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

    await runBillingAction("portal", billingSettingsContentMessages.portalFailed, () =>
      openCustomerPortal({ returnUrl }),
    );
  }

  if (isLoading) {
    return (
      <Rows spacing="3u">
        <BillingPageHeading />
        <BillingNotice
          title={<FormattedMessage {...billingSettingsContentMessages.loadingTitle} />}
          description={<FormattedMessage {...billingSettingsContentMessages.loadingDescription} />}
        />
      </Rows>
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
    <Rows spacing="3u" data-testid="page-billing">
      <BillingPageHeading
        action={
          <Button
            variant="outline"
            size="sm"
            pending={actionPending === "portal"}
            pendingLabel={<FormattedMessage {...billingSettingsContentMessages.openingPortal} />}
            disabled={!canManageBilling || actionPending !== null}
            onClick={() => void handleOpenPortal()}
          >
            <>
              <FormattedMessage {...billingSettingsContentMessages.manageBilling} />
              <ArrowSquareOutIcon data-icon="inline-end" />
            </>
          </Button>
        }
      />
      {failedAction === "portal" ? failure.notice : null}
      {!canManageBilling ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...billingSettingsContentMessages.adminOnlyPortal} />
        </Text>
      ) : null}

      <Row spacing="2u" collapseBelow="large">
        <BillingAiCreditCard
          meter={aiCreditMeter}
          cycleStart={activeSubscription?.currentPeriodStart ?? null}
          cycleEnd={activeSubscription?.currentPeriodEnd ?? aiCreditMeter?.resetAt ?? null}
        />

        <BillingCard className="gap-2 lg:w-70.5 lg:shrink-0" data-testid="billing-plan-card">
          <Text size="small" weight="medium" tone="subtle">
            <FormattedMessage {...billingSettingsContentMessages.currentPlanLabel} />
          </Text>
          <Row spacing="1u" alignY="center" width="auto">
            <Text
              tagName="p"
              size="xxlarge"
              minWidth="0"
              lineClamp={1}
              weight="semibold"
              tone="content"
            >
              {planName}
            </Text>
            {activeSubscription && isScheduledForCancel ? (
              <Badge variant="secondary">
                <FormattedMessage {...billingSettingsContentMessages.statusCanceling} />
              </Badge>
            ) : null}
          </Row>
          <Text size="small" tone="subtle">
            {planCopy}
          </Text>
          <Box display="flex" flexWrap="wrap" alignY="center" spacing="0.5u" paddingTop="1u">
            <Button
              variant="outline"
              size="sm"
              onClick={() => scrollToBillingSection(availablePlansSectionId)}
            >
              <FormattedMessage {...billingSettingsContentMessages.viewPlans} />
            </Button>
            {canManageBilling && isScheduledForCancel ? (
              <Button
                variant="quiet"
                size="sm"

                pending={actionPending === "uncancel"}
                pendingLabel={
                  <FormattedMessage {...billingSettingsContentMessages.restoringSubscription} />
                }
                disabled={actionPending !== null}
                onClick={() => void handleUncancelSubscription()}
              >
                <FormattedMessage {...billingSettingsContentMessages.restoreSubscription} />
              </Button>
            ) : null}
            {canManageBilling && activeSubscription && !isScheduledForCancel ? (
              <Button
                variant="quiet"
                size="sm"

                pending={actionPending === "cancel"}
                pendingLabel={
                  <FormattedMessage {...billingSettingsContentMessages.schedulingCancel} />
                }
                disabled={actionPending !== null}
                onClick={() => void handleCancelSubscription()}
              >
                <FormattedMessage {...billingSettingsContentMessages.cancelAtPeriodEnd} />
              </Button>
            ) : null}
          </Box>
          {failedAction === "cancel" || failedAction === "uncancel" ? failure.notice : null}
        </BillingCard>
      </Row>

      <Row spacing="2u" collapseBelow="large">
        <BillingAiUsageCard
          organizationSlug={organizationSlug}
          cycleStart={activeSubscription?.currentPeriodStart ?? null}
        />

        <BillingCard className="gap-2.5 lg:w-70.5 lg:shrink-0">
          <BillingCardHeader
            title={<FormattedMessage {...billingSettingsContentMessages.workspaceLimits} />}
          />
          <Rows spacing="0">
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
          </Rows>
        </BillingCard>
      </Row>

      <BillingCard>
        <BillingCardHeader
          title={<FormattedMessage {...billingSettingsContentMessages.invoicesTitle} />}
          action={
            canManageBilling ? (
              <button
                type="button"
                disabled={actionPending !== null}
                onClick={() => void handleOpenPortal()}
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline disabled:opacity-50"
              >
                <FormattedMessage {...billingSettingsContentMessages.viewAllInvoices} />
                <ArrowSquareOutIcon aria-hidden className="size-3.5" />
              </button>
            ) : null
          }
        />
        {invoices.length === 0 ? (
          <Box tagName="p" border="top" paddingTop="1.5u" textSize="small" textTone="subtle">
            <FormattedMessage {...billingSettingsContentMessages.noInvoices} />
          </Box>
        ) : (
          <Box border="top">
            <List variant="divided" density="compact" size="small">
              {invoices.map((invoice) => (
                <ListItem key={invoice.id}>
                  <Row spacing="1.5u" alignY="center">
                    <Text
                      tagName="span"
                      minWidth="0"
                      flexSize="grow"
                      lineClamp={1}
                      weight="medium"
                      tone="content"
                      size="inherit"
                    >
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
                    </Text>
                    <Text tagName="span" tone="subtle" numeric="tabular" size="inherit">
                      {formatBillingUsd(intl, invoice.total, invoice.currency)}
                    </Text>
                    <InvoiceStatus status={invoice.status} />
                  </Row>
                </ListItem>
              ))}
            </List>
          </Box>
        )}
      </BillingCard>

      <BillingCard id={availablePlansSectionId} className="scroll-mt-4 gap-0">
        <BillingCardHeader
          title={<FormattedMessage {...billingSettingsContentMessages.availablePlansTitle} />}
        />
        <Box display="flex" flexDirection="column" paddingTop="1.5u">
          {(plans ?? []).map((plan) => {
            const isCurrentPlan = plan.id === activePlanId;
            return (
              <Box key={plan.id} border="top" paddingY="1.5u">
                <Row spacing="2u" align="spaceBetween" alignY="center">
                  <Rows spacing="0.5u">
                    <Text size="small" weight="medium" tone="content">
                      {plan.name}
                    </Text>
                    <Text size="small" tone="subtle">
                      {plan.description ?? (
                        <FormattedMessage
                          {...billingSettingsContentMessages.planDescriptionFallback}
                        />
                      )}
                    </Text>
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
                {failedAction === `attach-${plan.id}` && failure.notice ? (
                  <Box paddingTop="1u">{failure.notice}</Box>
                ) : null}
              </Box>
            );
          })}
          {!plans?.length ? (
            <Box border="top" paddingY="1.5u">
              <Text size="small" tone="subtle">
                <FormattedMessage {...billingSettingsContentMessages.noPlansConfigured} />
              </Text>
            </Box>
          ) : null}
        </Box>
      </BillingCard>
    </Rows>
  );
}

function InvoiceStatus({ status }: { status: string }) {
  if (status === "paid") {
    return (
      <Column
        tagName="span"
        width="3rem"
        alignY="center"
        textAlign="end"
        textWeight="medium"
        textTone="positive"
      >
        <FormattedMessage {...billingSettingsContentMessages.invoicePaid} />
      </Column>
    );
  }
  if (status === "open") {
    return (
      <Column
        tagName="span"
        width="3rem"
        alignY="center"
        textAlign="end"
        textWeight="medium"
        textTone="warn"
      >
        <FormattedMessage {...billingSettingsContentMessages.invoiceOpen} />
      </Column>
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
            <Text tagName="span" size="small" tone="subtle">
              {cycleLabel}
            </Text>
          ) : null
        }
      />
      {!meter ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...billingSettingsContentMessages.aiCreditNoAllowance} />
        </Text>
      ) : (
        <>
          <Row
            spacing="1u"
            spacingY="0.5u"
            alignY="end"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <p className="font-heading text-4xl font-semibold tracking-[-0.04em] text-foreground tabular-nums">
              {formatBillingUsd(intl, meter.usage)}
            </p>
            <Box tagName="p" paddingBottom="0.5u" textSize="small" textTone="subtle">
              {meter.unlimited ? (
                <FormattedMessage {...billingSettingsContentMessages.aiCreditUnlimited} />
              ) : (
                <FormattedMessage
                  {...billingSettingsContentMessages.aiCreditIncluded}
                  values={{ granted: formatBillingUsd(intl, meter.granted) }}
                />
              )}
            </Box>
          </Row>
          {meter.percent !== null ? (
            <Meter
              size="large"
              label={intl.formatMessage(billingSettingsContentMessages.aiCreditThisCycle)}
              value={meter.percent}
              tone={meter.tone === "default" ? "primary" : meter.tone}
            />
          ) : null}
          <Row spacing="1.5u" alignX="spaceBetween" textSize="small" width="auto">
            {meter.unlimited ? (
              <Text tagName="span" size="inherit" />
            ) : (
              <Text
                tagName="span"
                weight="semibold"
                tone="content"
                numeric="tabular"
                size="inherit"
              >
                <FormattedMessage
                  {...billingSettingsContentMessages.usageRemaining}
                  values={{ remaining: formatBillingUsd(intl, meter.remaining) }}
                />
              </Text>
            )}
            {meter.resetAt ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...billingSettingsContentMessages.resetsOn}
                  values={{
                    date: intl.formatDate(new Date(meter.resetAt), {
                      month: "short",
                      day: "numeric",
                    }),
                  }}
                />
              </Text>
            ) : null}
          </Row>
        </>
      )}
    </BillingCard>
  );
}

function BillingPageHeading({ action }: { action?: ReactNode }) {
  return (
    <PageHeader
      titleVisibility="visible"
      title={<FormattedMessage {...billingSettingsContentMessages.pageTitle} />}
      description={<FormattedMessage {...billingSettingsContentMessages.pageDescription} />}
      actions={action}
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
        <Rows spacing="3u">
          <BillingPageHeading />
          <BillingUnavailableCard />
        </Rows>
      )}
    </main>
  );
}
