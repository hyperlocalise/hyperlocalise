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

import { useId, useState } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isApiResponseErrorCode } from "@/lib/api-error";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";

import { stepLabel } from "./report-format";
import { ReportSelect } from "./reports-filter-bar";
import { useSetTaskPricing, type TaskReport } from "./reports-queries";
import { taskReportMessages as messages } from "./task-report.messages";
import { FloppyDiskIcon } from "@phosphor-icons/react";

type StepPricing = NonNullable<TaskReport["pricing"]>[number];

const NONE = "__none__";
const USD = /^\d{1,12}(\.\d{1,8})?$/;
const MAX_MINUTES = 525_600;

/** A step's own pricing for one task: its rate card, time estimate and fixed fee. */
export function TaskPricingDialog({
  organizationSlug,
  jobId,
  pricing,
  rateCardNames,
  onClose,
}: {
  organizationSlug: string;
  jobId: string;
  pricing: StepPricing;
  rateCardNames: string[];
  onClose: () => void;
}) {
  const intl = useIntl();
  const save = useSetTaskPricing(organizationSlug);
  const [rateCard, setRateCard] = useState(pricing.rateCardName ?? NONE);
  const [minutes, setMinutes] = useState(pricing.estimatedMinutes?.toString() ?? "");
  const [fee, setFee] = useState(pricing.overrideUsd ? String(Number(pricing.overrideUsd)) : "");
  const [error, setError] = useState<string | null>(null);
  const ids = { minutes: useId(), fee: useId() };
  const step = stepLabel(intl, pricing.step);

  async function submit() {
    setError(null);
    const estimatedMinutes = minutes.trim() === "" ? null : Number(minutes);
    if (
      estimatedMinutes !== null &&
      (!Number.isInteger(estimatedMinutes) ||
        estimatedMinutes < 0 ||
        estimatedMinutes > MAX_MINUTES)
    )
      return setError(intl.formatMessage(messages.minutesInvalid));
    const overrideUsd = fee.trim() === "" ? null : fee.trim();
    if (overrideUsd !== null && !USD.test(overrideUsd))
      return setError(intl.formatMessage(messages.feeInvalid));
    try {
      await save.mutateAsync({
        jobId,
        step: pricing.step,
        rateCardName: rateCard === NONE ? null : rateCard,
        estimatedMinutes,
        overrideUsd,
      });
      toast.success(intl.formatMessage(messages.pricingSaved));
      onClose();
    } catch (failure) {
      setError(
        isApiResponseErrorCode(failure, "task_rate_locked")
          ? intl.formatMessage(messages.pricingLocked)
          : failure instanceof Error
            ? failure.message
            : String(failure),
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? null : onClose())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(messages.pricingTitle, { step })}</DialogTitle>
          <DialogDescription>{intl.formatMessage(messages.pricingDescription)}</DialogDescription>
        </DialogHeader>
        <Box display="grid" spacing="2u">
          <Box display="grid" spacing="0.75u">
            <ReportSelect
              width="full"
              label={intl.formatMessage(messages.rateCardField)}
              value={rateCard}
              options={[
                { value: NONE, label: intl.formatMessage(messages.noCard) },
                ...rateCardNames.map((name) => ({ value: name, label: name })),
              ]}
              onChange={setRateCard}
            />
            <FieldDescription>
              {intl.formatMessage(messages.rateCardHelp, { step })}
            </FieldDescription>
          </Box>
          <Grid columns={{ small: 2, base: 1 }} spacing="2u">
            <Field>
              <FieldLabel htmlFor={ids.minutes}>
                {intl.formatMessage(messages.estimateField)}
              </FieldLabel>
              <Input
                id={ids.minutes}
                type="number"
                min={0}
                inputMode="numeric"
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
              <FieldDescription>{intl.formatMessage(messages.estimateHelp)}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.fee}>{intl.formatMessage(messages.feeField)}</FieldLabel>
              <Input
                id={ids.fee}
                inputMode="decimal"
                value={fee}
                onChange={(event) => setFee(event.target.value)}
              />
              <FieldDescription>{intl.formatMessage(messages.feeHelp, { step })}</FieldDescription>
            </Field>
          </Grid>
          {error ? <FieldError data-slot="field-error">{error}</FieldError> : null}
        </Box>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button
            pending={save.isPending}
            pendingLabel={intl.formatMessage(messages.saving)}
            onClick={() => void submit()}
          >
            <FloppyDiskIcon data-icon="inline-start" />
            {intl.formatMessage(messages.savePricing)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
