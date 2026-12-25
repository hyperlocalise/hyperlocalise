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
"use client";

import { useState } from "react";
import {
  ClockIcon,
  CurrencyDollarIcon,
  FloppyDiskIcon,
  ReceiptIcon,
  WalletIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { useAction } from "@/hooks/use-action";
import { failureCode } from "@/packages/reports/showing-figures/report-read";
import { parseDuration, writeDuration } from "@/packages/reports/measuring-work/duration";

import { stepLabel } from "@/packages/reports/showing-figures/report-format";
import type { TaskPricingDraft, TaskStepPricing } from "./task-pricing";
import { taskPricingDialogMessages as messages } from "./task-pricing-dialog.messages";

const NONE = "__none__";
const USD = /^\d{1,12}(\.\d{1,8})?$/;
const MAX_MINUTES = 525_600;

/** A step's own pricing for one task: its rate card, time estimate and fixed fee. */
export function TaskPricingDialog({
  pricing,
  rateCardNames,
  onSave,
  onSaved,
  onClose,
}: {
  pricing: TaskStepPricing;
  rateCardNames: string[];
  /** Saves the pricing, and is over once the page has the new figures. */
  onSave: (pricing: TaskPricingDraft) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [rateCard, setRateCard] = useState(pricing.rateCardName ?? NONE);
  const [estimate, setEstimate] = useState(
    pricing.estimatedMinutes === null ? "" : writeDuration(pricing.estimatedMinutes),
  );
  const [fee, setFee] = useState(pricing.overrideUsd ? String(Number(pricing.overrideUsd)) : "");
  const [errors, setErrors] = useState<{ estimate?: string; fee?: string }>({});
  const failure = useFailureNotice();
  const save = useAction({
    run: onSave,
    onDone: () => {
      onSaved();
      onClose();
    },
    onFail: (_pricing, cause) =>
      failure.show(
        intl.formatMessage(messages.pricingFailed),
        failureCode(cause) === "task_rate_locked"
          ? intl.formatMessage(messages.pricingLocked)
          : cause,
      ),
  });
  const step = stepLabel(intl, pricing.step);

  function submit() {
    failure.clear();
    const estimatedMinutes = estimate.trim() === "" ? null : parseDuration(estimate);
    const overrideUsd = fee.trim() === "" ? null : fee.trim();
    const wrong = {
      estimate:
        estimate.trim() !== "" && (estimatedMinutes === null || estimatedMinutes > MAX_MINUTES)
          ? intl.formatMessage(messages.estimateInvalid)
          : undefined,
      fee:
        overrideUsd !== null && !USD.test(overrideUsd)
          ? intl.formatMessage(messages.feeInvalid)
          : undefined,
    };
    setErrors(wrong);
    if (wrong.estimate || wrong.fee) return;
    save.start({
      step: pricing.step,
      rateCardName: rateCard === NONE ? null : rateCard,
      estimatedMinutes,
      overrideUsd,
    });
  }

  const rateCardLabel = intl.formatMessage(messages.rateCardField);
  const estimateLabel = intl.formatMessage(messages.estimateField);
  const feeLabel = intl.formatMessage(messages.feeField);

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || save.isPending ? null : onClose())}
      title={intl.formatMessage(messages.pricingTitle, { step })}
      description={intl.formatMessage(messages.pricingDescription)}
      submitLabel={intl.formatMessage(messages.savePricing)}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      pending={save.isPending}
      failure={failure.notice}
      onSubmit={() => submit()}
    >
      <Box display="grid" spacing="1u">
        <OptionRow
          label={rateCardLabel}
          help={intl.formatMessage(
            rateCard === NONE ? messages.projectCardHelp : messages.rateCardHelp,
            { step },
          )}
        >
          <OptionSelect
            label={rateCardLabel}
            value={rateCard}
            disabled={save.isPending}
            onValueChange={setRateCard}
            options={[
              {
                value: NONE,
                label: intl.formatMessage(messages.noCard),
                icon: <WalletIcon aria-hidden className="size-4 text-muted-foreground" />,
              },
              ...rateCardNames.map((name) => ({
                value: name,
                label: name,
                icon: <ReceiptIcon aria-hidden className="size-4 text-primary" />,
              })),
            ]}
          />
        </OptionRow>
        <OptionRow
          label={estimateLabel}
          error={errors.estimate}
          help={intl.formatMessage(messages.estimateHelp)}
        >
          <OptionInput
            label={estimateLabel}
            icon={<ClockIcon />}
            placeholder={writeDuration(90)}
            value={estimate}
            invalid={Boolean(errors.estimate)}
            disabled={save.isPending}
            onValueChange={setEstimate}
          />
        </OptionRow>
        <OptionRow
          label={feeLabel}
          error={errors.fee}
          help={intl.formatMessage(messages.feeHelp, { step })}
        >
          <OptionInput
            label={feeLabel}
            icon={<CurrencyDollarIcon />}
            inputMode="decimal"
            value={fee}
            invalid={Boolean(errors.fee)}
            disabled={save.isPending}
            onValueChange={setFee}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
