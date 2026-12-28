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
import { useIntl } from "react-intl";
import { DatabaseIcon } from "@phosphor-icons/react";

import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import {
  MAX_PRETRANSLATION_MEMORY_THRESHOLD,
  PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";

import { pretranslationFieldsMessages as messages } from "./pretranslation-fields.messages";
import { pretranslationOptionsMessages as optionMessages } from "./pretranslation-options.messages";

/**
 * The pre-translation settings as the rows of a dialog. `PretranslationFields` shows them on a page
 * where each one saves by itself. `onChange` gets only what changed; turning confirmation off also
 * turns locking off, as the server does. `hideExactMatchApproval` leaves out confirming and locking,
 * which a job may only turn on for admins and localization managers.
 */
export function PretranslationOptions({
  value,
  disabled,
  hideExactMatchApproval = false,
  onChange,
}: {
  value: PretranslationPolicy;
  disabled?: boolean;
  hideExactMatchApproval?: boolean;
  onChange: (change: Partial<PretranslationPolicy>) => void;
}) {
  const { formatMessage } = useIntl();
  const thresholds = [
    ...new Set([...PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS, value.memoryThreshold]),
  ].toSorted((a, b) => b - a);

  return (
    <>
      <OptionRow
        label={formatMessage(messages.thresholdLabel)}
        help={formatMessage(messages.thresholdDescription)}
      >
        <OptionSelect
          label={formatMessage(messages.thresholdLabel)}
          value={String(value.memoryThreshold)}
          options={thresholds.map((threshold) => ({
            value: String(threshold),
            label:
              threshold === MAX_PRETRANSLATION_MEMORY_THRESHOLD
                ? formatMessage(messages.thresholdExact)
                : formatMessage(messages.thresholdAtLeast, { threshold }),
            icon: <DatabaseIcon />,
          }))}
          disabled={disabled}
          onValueChange={(next) => onChange({ memoryThreshold: Number(next) })}
        />
      </OptionRow>
      {hideExactMatchApproval ? null : (
        <>
          <OptionRow label={formatMessage(messages.confirmLabel)}>
            <OptionCheckbox
              checked={value.confirmExactMatches}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? { confirmExactMatches: true }
                    : { confirmExactMatches: false, lockExactMatches: false },
                )
              }
            >
              {formatMessage(messages.confirmDescription)}
            </OptionCheckbox>
          </OptionRow>
          <OptionRow label={formatMessage(messages.lockLabel)}>
            <OptionCheckbox
              checked={value.confirmExactMatches && value.lockExactMatches}
              disabled={disabled || !value.confirmExactMatches}
              onCheckedChange={(checked) => onChange({ lockExactMatches: checked })}
            >
              {formatMessage(optionMessages.lock)}
            </OptionCheckbox>
          </OptionRow>
        </>
      )}
      <OptionRow label={formatMessage(messages.aiFillLabel)}>
        <OptionCheckbox
          checked={value.aiFill}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ aiFill: checked })}
        >
          {formatMessage(optionMessages.aiFill)}
        </OptionCheckbox>
      </OptionRow>
      <OptionRow label={formatMessage(messages.memoryExamplesLabel)}>
        <OptionCheckbox
          checked={value.aiFill && value.memoryExamples}
          disabled={disabled || !value.aiFill}
          onCheckedChange={(checked) => onChange({ memoryExamples: checked })}
        >
          {formatMessage(optionMessages.memoryExamples)}
        </OptionCheckbox>
      </OptionRow>
      <OptionRow label={formatMessage(messages.strictTerminologyLabel)}>
        <OptionCheckbox
          checked={value.strictTerminology}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ strictTerminology: checked })}
        >
          {formatMessage(optionMessages.strictTerminology)}
        </OptionCheckbox>
      </OptionRow>
    </>
  );
}
