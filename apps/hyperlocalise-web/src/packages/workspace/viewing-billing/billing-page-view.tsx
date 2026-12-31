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
import { useState, type ReactElement, type ReactNode } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { LockedNote } from "@/components/ui/locked";
import { Meter } from "@/components/ui/meter";
import { PageHeader } from "@/components/ui/page-header";
import { PlanLimitMeter } from "@/components/ui/plan-limit";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { formatDay, formatFullDay } from "@/lib/time-zone/format-timestamp";

import type { AiCredit, BillingPlan, PlanOffer } from "./billing";
import { billingSettingsContentMessages as messages } from "./billing.messages";
import {
  BillingCard,
  BillingCardHeader,
  BillingCardRow,
  formatBillingUsd,
} from "./showing-cards/billing-card";

function formatCurrentPlanCopy({
  intl,
  hasActiveSubscription,
  hasContract,
  isScheduledForCancel,
  renewalLabel,
}: {
  intl: IntlShape;
  hasActiveSubscription: boolean;
  hasContract: boolean;
  isScheduledForCancel: boolean;
  renewalLabel: string | null;
}) {
  if (!hasActiveSubscription) {
    return intl.formatMessage(messages.subscriptionEmptyDescription);
  }

  const renewal = renewalLabel
    ? intl.formatMessage(isScheduledForCancel ? messages.accessUntilDate : messages.renewsDate, {
        date: renewalLabel,
      })
    : null;
  const hint = intl.formatMessage(
    hasContract
      ? messages.contractDescription
      : isScheduledForCancel
        ? messages.subscriptionCancelingDescription
        : messages.subscriptionActiveDescription,
  );

  return renewal ? `${renewal}. ${hint}` : hint;
}

type BillingAction = { id: string; failed: MessageDescriptor; run: () => Promise<void> };

/** The plan of a workspace, what it used and what it paid. */
export function BillingPageView({
  plan,
  offers,
  canManageBilling,
  aiCreditByFeature,
  autoTopup,
  usageSectionId,
  plansSectionId,
  onViewPlans,
  onOpenPortal,
  onSelectPlan,
  onCancelPlan,
  onRestorePlan,
  renderContactLink,
}: {
  plan: BillingPlan;
  /** The plans that people can choose from. */
  offers: readonly PlanOffer[];
  canManageBilling: boolean;
  /** The `AiCreditByFeatureCard`. */
  aiCreditByFeature: ReactNode;
  /** The `AutoTopupCard`, for a plan that can top up its AI credit. */
  autoTopup?: ReactNode;
  /** The ids that links to a part of the page use. */
  usageSectionId: string;
  plansSectionId: string;
  onViewPlans: () => void;
  /** This and the next three reject with an error whose message is the reason to show. */
  onOpenPortal: () => Promise<void>;
  onSelectPlan: (planId: string) => Promise<void>;
  onCancelPlan: () => Promise<void>;
  onRestorePlan: () => Promise<void>;
  /** The link to contact us about a plan that has or needs a contract. */
  renderContactLink: () => ReactElement;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [failedAction, setFailedAction] = useState<string | null>(null);
  const action = useAction({
    onStart: failure.clear,
    run: ({ run }: BillingAction) => run(),
    onFail: ({ id, failed }, error) => {
      setFailedAction(id);
      failure.show(intl.formatMessage(failed), error instanceof Error ? error.message : undefined);
    },
  });
  const actionPending = action.input?.id;
  const canChangePlan = canManageBilling && !plan.hasContract;
  const planCopy = formatCurrentPlanCopy({
    intl,
    hasActiveSubscription: plan.isActive,
    hasContract: plan.hasContract,
    isScheduledForCancel: plan.isScheduledForCancel,
    renewalLabel: plan.renewalLabel,
  });
  const invoices = [...plan.invoices]
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, 3);

  return (
    <Rows spacing="3u" data-testid="page-billing">
      <BillingPageHeading
        action={
          canManageBilling ? (
            <Button
              variant="outline"
              size="sm"
              pending={actionPending === "portal"}
              pendingLabel={<FormattedMessage {...messages.openingPortal} />}
              disabled={action.isPending}
              onClick={() =>
                action.start({ id: "portal", failed: messages.portalFailed, run: onOpenPortal })
              }
            >
              <>
                <FormattedMessage {...messages.manageBilling} />
                <ArrowSquareOutIcon data-icon="inline-end" />
              </>
            </Button>
          ) : null
        }
      />
      {failedAction === "portal" ? failure.notice : null}
      {!canManageBilling ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      ) : null}

      <Row spacing="2u" collapseBelow="large">
        <BillingAiCreditCard
          sectionId={usageSectionId}
          credit={plan.aiCredit}
          cycleStart={plan.cycleStart}
          cycleEnd={plan.cycleEnd ?? plan.aiCredit?.resetAt ?? null}
        />

        <BillingCard className="gap-2 lg:w-70.5 lg:shrink-0" data-testid="billing-plan-card">
          <Text size="small" weight="medium" tone="subtle">
            <FormattedMessage {...messages.currentPlanLabel} />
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
              {plan.name ?? <FormattedMessage {...messages.noActivePlanTitle} />}
            </Text>
            {plan.isActive && plan.isScheduledForCancel ? (
              <Badge variant="secondary">
                <FormattedMessage {...messages.statusCanceling} />
              </Badge>
            ) : null}
          </Row>
          <Text size="small" tone="subtle">
            {planCopy}
          </Text>
          <Box display="flex" flexWrap="wrap" alignY="center" spacing="0.5u" paddingTop="1u">
            <Button variant="outline" size="sm" onClick={onViewPlans}>
              <FormattedMessage {...messages.viewPlans} />
            </Button>
            {canManageBilling && plan.hasContract ? (
              <Button variant="quiet" size="sm" render={renderContactLink()}>
                <FormattedMessage {...messages.contactSales} />
              </Button>
            ) : null}
            {canChangePlan && plan.isScheduledForCancel ? (
              <Button
                variant="quiet"
                size="sm"

                pending={actionPending === "uncancel"}
                pendingLabel={<FormattedMessage {...messages.restoringSubscription} />}
                disabled={action.isPending}
                onClick={() =>
                  action.start({
                    id: "uncancel",
                    failed: messages.restoreFailed,
                    run: onRestorePlan,
                  })
                }
              >
                <FormattedMessage {...messages.restoreSubscription} />
              </Button>
            ) : null}
            {canChangePlan && plan.isActive && !plan.isScheduledForCancel ? (
              <Button
                variant="quiet"
                size="sm"

                pending={actionPending === "cancel"}
                pendingLabel={<FormattedMessage {...messages.schedulingCancel} />}
                disabled={action.isPending}
                onClick={() =>
                  action.start({ id: "cancel", failed: messages.cancelFailed, run: onCancelPlan })
                }
              >
                <FormattedMessage {...messages.cancelAtPeriodEnd} />
              </Button>
            ) : null}
          </Box>
          {failedAction === "cancel" || failedAction === "uncancel" ? failure.notice : null}
        </BillingCard>
      </Row>

      {autoTopup}

      <Row spacing="2u" collapseBelow="large">
        {aiCreditByFeature}

        <BillingCard className="gap-2.5 lg:w-70.5 lg:shrink-0">
          <BillingCardHeader title={<FormattedMessage {...messages.workspaceLimits} />} />
          <Rows spacing="0">
            {plan.limits.map((row) =>
              row.isUsageUnknown ? (
                <BillingCardRow
                  key={row.id}
                  label={row.label}
                  value={
                    <FormattedMessage
                      {...messages.planLimit}
                      values={{
                        granted: intl.formatNumber(row.granted, { maximumFractionDigits: 0 }),
                      }}
                    />
                  }
                />
              ) : (
                <Box key={row.id} border="top" paddingY="1u">
                  <PlanLimitMeter
                    id={row.id}
                    label={row.label}
                    used={row.usage}
                    limit={row.unlimited ? null : row.granted}
                    plan={plan.name}
                  />
                </Box>
              ),
            )}
          </Rows>
        </BillingCard>
      </Row>

      <BillingCard>
        <BillingCardHeader
          title={<FormattedMessage {...messages.invoicesTitle} />}
          action={
            canManageBilling ? (
              <button
                type="button"
                disabled={action.isPending}
                onClick={() =>
                  action.start({ id: "portal", failed: messages.portalFailed, run: onOpenPortal })
                }
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline disabled:opacity-50"
              >
                <FormattedMessage {...messages.viewAllInvoices} />
                <ArrowSquareOutIcon aria-hidden className="size-4" />
              </button>
            ) : null
          }
        />
        {invoices.length === 0 ? (
          <Box tagName="p" border="top" paddingTop="1.5u" textSize="small" textTone="subtle">
            <FormattedMessage {...messages.noInvoices} />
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
                          {formatFullDay(invoice.createdAt, intl)}
                        </a>
                      ) : (
                        formatFullDay(invoice.createdAt, intl)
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

      <BillingCard id={plansSectionId} className="scroll-mt-4 gap-0">
        <BillingCardHeader title={<FormattedMessage {...messages.availablePlansTitle} />} />
        <Box display="flex" flexDirection="column" paddingTop="1.5u">
          {offers.map((offer) => {
            const isCurrentPlan = offer.id === plan.id;
            return (
              <Box key={offer.id} border="top" paddingY="1.5u" data-testid="billing-plan-offer">
                <Row spacing="2u" align="spaceBetween" alignY="center">
                  <Rows spacing="0.5u">
                    <Text size="small" weight="medium" tone="content">
                      {offer.name}
                    </Text>
                    <Text size="small" tone="subtle">
                      {offer.description ?? (
                        <FormattedMessage {...messages.planDescriptionFallback} />
                      )}
                    </Text>
                  </Rows>
                  {isCurrentPlan ? (
                    <Badge variant="secondary">
                      <FormattedMessage {...messages.currentPlan} />
                    </Badge>
                  ) : canManageBilling && (offer.isSalesLed || plan.hasContract) ? (
                    <Button size="sm" variant="outline" render={renderContactLink()}>
                      <FormattedMessage {...messages.contactSales} />
                    </Button>
                  ) : canManageBilling ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={action.isPending}
                      onClick={() =>
                        action.start({
                          id: `attach-${offer.id}`,
                          failed: messages.attachFailed,
                          run: () => onSelectPlan(offer.id),
                        })
                      }
                    >
                      {actionPending === `attach-${offer.id}` ? (
                        <FormattedMessage {...messages.startingPlan} />
                      ) : (
                        <FormattedMessage {...messages.selectPlan} />
                      )}
                    </Button>
                  ) : null}
                </Row>
                {failedAction === `attach-${offer.id}` && failure.notice ? (
                  <Box paddingTop="1u">{failure.notice}</Box>
                ) : null}
              </Box>
            );
          })}
          {offers.length === 0 ? (
            <Box border="top" paddingY="1.5u">
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.noPlansConfigured} />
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
        <FormattedMessage {...messages.invoicePaid} />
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
        <FormattedMessage {...messages.invoiceOpen} />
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
  sectionId,
  credit,
  cycleStart,
  cycleEnd,
}: {
  sectionId: string;
  credit: AiCredit | null;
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
    <BillingCard id={sectionId} className="min-w-0 flex-1 scroll-mt-4 gap-4 bg-primary-muted">
      <BillingCardHeader
        title={<FormattedMessage {...messages.aiCreditThisCycle} />}
        action={
          cycleLabel ? (
            <Text tagName="span" size="small" tone="subtle">
              {cycleLabel}
            </Text>
          ) : null
        }
      />
      {!credit ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.aiCreditNoAllowance} />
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
              {formatBillingUsd(intl, credit.usage)}
            </p>
            <Box tagName="p" paddingBottom="0.5u" textSize="small" textTone="subtle">
              {credit.unlimited ? (
                <FormattedMessage {...messages.aiCreditUnlimited} />
              ) : (
                <FormattedMessage
                  {...messages.aiCreditIncluded}
                  values={{ granted: formatBillingUsd(intl, credit.granted) }}
                />
              )}
            </Box>
          </Row>
          {credit.percent !== null ? (
            <Meter
              size="large"
              label={intl.formatMessage(messages.aiCreditThisCycle)}
              value={credit.percent}
              tone={credit.tone === "default" ? "primary" : credit.tone}
            />
          ) : null}
          <Row spacing="1.5u" alignX="spaceBetween" textSize="small" width="auto">
            {credit.unlimited ? (
              <Text tagName="span" size="inherit" />
            ) : (
              <Text
                tagName="span"
                weight="semibold"
                tone="content"
                numeric="tabular"
                size="inherit"
              >
                {credit.overage ? (
                  <FormattedMessage
                    {...messages.aiCreditOverage}
                    values={{ amount: formatBillingUsd(intl, credit.overage) }}
                  />
                ) : (
                  <FormattedMessage
                    {...messages.usageRemaining}
                    values={{ remaining: formatBillingUsd(intl, credit.remaining) }}
                  />
                )}
              </Text>
            )}
            {credit.resetAt ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...messages.resetsOn}
                  values={{
                    date: formatDay(credit.resetAt, intl),
                  }}
                />
              </Text>
            ) : null}
          </Row>
          {credit.overage !== null ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.aiCreditOverageAllowed} />
            </Text>
          ) : null}
        </>
      )}
    </BillingCard>
  );
}

/** In place of the page while the plan loads, when it can't, or where billing is off. */
/** The page while the plan loads: its cards, with what they hold still to come. */
export function BillingPageLoading() {
  return (
    <Rows spacing="3u" aria-busy="true">
      <BillingPageHeading />
      {["credit", "limits"].map((row, index) => (
        <Row key={row} spacing="2u" collapseBelow="large">
          <BillingCard className="min-w-0 flex-1">
            <LoadingRows
              label={index === 0 ? <FormattedMessage {...messages.loadingTitle} /> : null}
              rows={4}
              value
              flush
            />
          </BillingCard>
          <BillingCard className="lg:w-70.5 lg:shrink-0">
            <LoadingRows label={null} rows={4} value flush />
          </BillingCard>
        </Row>
      ))}
    </Rows>
  );
}

export function BillingNoticeView({
  title,
  description,
  onRetry,
}: {
  title: ReactNode;
  description: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <Rows spacing="3u">
      <BillingPageHeading />
      <Rows spacing="1u">
        <Text size="small" weight="medium" tone="content">
          {title}
        </Text>
        <Text wrapStyle="pretty" size="small" tone="subtle">
          {description}
        </Text>
      </Rows>
      {onRetry ? (
        <Row spacing="0">
          <Button variant="outline" size="sm" onClick={onRetry}>
            <FormattedMessage {...messages.tryAgain} />
          </Button>
        </Row>
      ) : null}
    </Rows>
  );
}

function BillingPageHeading({ action }: { action?: ReactNode }) {
  return (
    <PageHeader
      titleVisibility="visible"
      title={<FormattedMessage {...messages.pageTitle} />}
      description={<FormattedMessage {...messages.pageDescription} />}
      actions={action}
    />
  );
}
