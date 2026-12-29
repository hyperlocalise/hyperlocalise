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
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import {
  AUTO_TOPUP_LIMITS,
  autoTopupMistakes,
  draftOf,
  settingsOf,
  type AutoTopup,
  type AutoTopupDraft,
  type AutoTopupSettings,
} from "./auto-topup";
import { autoTopupMessages as messages } from "./auto-topup.messages";
import { BillingCard, BillingCardHeader, formatBillingUsd } from "./showing-cards/billing-card";

/** Buys AI credit by itself when it runs low. For a plan that can. */
export function AutoTopupCard({
  autoTopup,
  canManageBilling,
  onSave,
  onOpenPortal,
}: {
  autoTopup: AutoTopup;
  canManageBilling: boolean;
  /** This and the next one reject with an error whose message is the reason to show. */
  onSave: (settings: AutoTopupSettings) => Promise<unknown>;
  /** Opens the page where people change their card. */
  onOpenPortal: () => Promise<void>;
}) {
  const isOn = autoTopup.settings?.enabled ?? false;
  return (
    <BillingCard data-testid="billing-auto-topup">
      <Rows spacing="0.5u">
        <BillingCardHeader title={<FormattedMessage {...messages.title} />} />
        <Text size="small" tone="subtle" wrapStyle="pretty">
          <FormattedMessage {...messages.intro} />
        </Text>
      </Rows>
      <CardProblem
        autoTopup={autoTopup}
        canManageBilling={canManageBilling}
        onOpenPortal={onOpenPortal}
      />
      {!canManageBilling ? (
        <AutoTopupSummary settings={autoTopup.settings} />
      ) : autoTopup.hasPaymentMethod || isOn ? (
        <AutoTopupForm autoTopup={autoTopup} onSave={onSave} />
      ) : null}
    </BillingCard>
  );
}

export function AutoTopupLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <BillingCard>
      <BillingCardHeader title={<FormattedMessage {...messages.title} />} />
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        size="compact"
        frame="none"
        onRetry={onRetry}
      />
    </BillingCard>
  );
}

/** A card that is missing or declined, and the way to change it. */
function CardProblem({
  autoTopup: { hasPaymentMethod, paused, settings },
  canManageBilling,
  onOpenPortal,
}: {
  autoTopup: AutoTopup;
  canManageBilling: boolean;
  onOpenPortal: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const open = useAction({
    onStart: failure.clear,
    run: (_input: undefined) => onOpenPortal(),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.portalFailed), error),
  });
  const isOn = settings?.enabled ?? false;
  const problem = !hasPaymentMethod
    ? isOn
      ? messages.cardGone
      : messages.noCard
    : paused
      ? messages.paused
      : null;
  if (!problem || (!canManageBilling && !isOn)) return null;
  const text = (
    <Text size="small" wrapStyle="pretty">
      <FormattedMessage {...problem} />
    </Text>
  );
  return (
    <Rows spacing="1u">
      {isOn ? (
        <Alert announce="static" intent="destructive" size="compact">
          {text}
        </Alert>
      ) : (
        text
      )}
      {canManageBilling ? (
        <Button
          variant="outline"
          size="sm"
          width="content"
          pending={open.isPending}
          onClick={() => open.start(undefined)}
        >
          <FormattedMessage {...(hasPaymentMethod ? messages.updateCard : messages.addCard)} />
        </Button>
      ) : null}
      {failure.notice}
    </Rows>
  );
}

function AutoTopupSummary({ settings }: { settings: AutoTopupSettings | null }) {
  const intl = useIntl();
  if (!settings?.enabled) {
    return (
      <Text size="small">
        <FormattedMessage {...messages.viewOff} />
      </Text>
    );
  }
  return (
    <Rows spacing="0.5u">
      <Text size="small">
        <FormattedMessage
          {...messages.viewOn}
          values={{
            amount: formatBillingUsd(intl, settings.amountUsd),
            threshold: formatBillingUsd(intl, settings.thresholdUsd),
          }}
        />
      </Text>
      {settings.monthlyLimitUsd !== null ? (
        <Text size="small">
          <FormattedMessage
            {...messages.viewLimit}
            values={{ limit: formatBillingUsd(intl, settings.monthlyLimitUsd) }}
          />
        </Text>
      ) : null}
    </Rows>
  );
}

function AutoTopupForm({
  autoTopup,
  onSave,
}: {
  autoTopup: AutoTopup;
  onSave: (settings: AutoTopupSettings) => Promise<unknown>;
}) {
  const intl = useIntl();
  const saved = draftOf(autoTopup.settings);
  const [changed, setChanged] = useState<AutoTopupDraft | null>(null);
  const [hasTried, setHasTried] = useState(false);
  const failure = useFailureNotice();
  const done = useDoneMark();
  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setChanged(null);
      setHasTried(false);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_settings, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const draft = changed ?? saved;
  const mistakes = autoTopupMistakes(draft);
  const isWrong = draft.enabled && Object.values(mistakes).some(Boolean);
  const isDirty = draft.enabled ? JSON.stringify(draft) !== JSON.stringify(saved) : saved.enabled;
  const change = (values: Partial<AutoTopupDraft>) => setChanged({ ...draft, ...values });
  const usd = (value: number) => formatBillingUsd(intl, value);
  const range = ({ min, max }: { min: number; max: number }) =>
    intl.formatMessage(messages.thresholdWrong, { min: usd(min), max: usd(max) });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setHasTried(true);
        if (!isDirty || isWrong || save.isPending) return;
        // Turning it off keeps the saved amounts, whatever was typed.
        save.start(settingsOf(draft.enabled ? draft : { ...saved, enabled: false }));
      }}
    >
      <Rows spacing="2u">
        <Field orientation="horizontal">
          <Checkbox
            checked={draft.enabled}
            disabled={save.isPending}
            onCheckedChange={(checked) => change({ enabled: checked === true })}
          />
          <FieldLabel>
            <FormattedMessage {...messages.enabled} />
          </FieldLabel>
        </Field>
        {draft.enabled ? (
          <Grid columns={{ base: 1, medium: 3 }} spacing="2u">
            <DollarField
              label={messages.threshold}
              hint={intl.formatMessage(messages.thresholdHint)}
              value={draft.threshold}
              error={hasTried && mistakes.threshold ? range(AUTO_TOPUP_LIMITS.threshold) : null}
              disabled={save.isPending}
              onChange={(threshold) => change({ threshold })}
            />
            <DollarField
              label={messages.amount}
              hint={intl.formatMessage(messages.amountHint)}
              value={draft.amount}
              error={hasTried && mistakes.amount ? range(AUTO_TOPUP_LIMITS.amount) : null}
              disabled={save.isPending}
              onChange={(amount) => change({ amount })}
            />
            <DollarField
              label={messages.monthlyLimit}
              optional
              hint={
                autoTopup.chargedThisMonthUsd === null
                  ? intl.formatMessage(messages.monthlyLimitHint)
                  : intl.formatMessage(messages.chargedThisMonth, {
                      charged: usd(autoTopup.chargedThisMonthUsd),
                    })
              }
              value={draft.monthlyLimit}
              error={
                hasTried && mistakes.monthlyLimit
                  ? intl.formatMessage(messages.monthlyLimitWrong, {
                      max: usd(AUTO_TOPUP_LIMITS.monthlyLimit.max),
                    })
                  : null
              }
              disabled={save.isPending}
              onChange={(monthlyLimit) => change({ monthlyLimit })}
            />
          </Grid>
        ) : null}
        {failure.notice}
        {isDirty || save.isPending || done.labelAt() !== null ? (
          <Row spacing="1u">
            <Button
              type="submit"
              size="sm"
              pending={save.isPending}
              pendingLabel={<FormattedMessage {...messages.saving} />}
              done={done.labelAt()}
            >
              <FormattedMessage {...messages.save} />
            </Button>
          </Row>
        ) : null}
      </Rows>
    </form>
  );
}

function DollarField({
  label,
  optional,
  hint,
  value,
  error,
  disabled,
  onChange,
}: {
  label: MessageDescriptor;
  optional?: boolean;
  hint: string;
  value: string;
  error: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel optional={optional}>
        <FormattedMessage {...label} />
      </FieldLabel>
      <InputGroup>
        <InputGroupAddon align="inline-start">
          <InputGroupText>$</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          inputMode="numeric"
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </InputGroup>
      {error ? <FieldError>{error}</FieldError> : <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}
