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
import { SettingsItem } from "@/components/settings/settings-item";
import { Rows } from "@/components/ui/layout/rows";
import { FormattedMessage, useIntl } from "react-intl";
import type { ReactNode } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  MAX_PRETRANSLATION_MEMORY_THRESHOLD,
  PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";

import { pretranslationFieldsMessages } from "./pretranslation-fields.messages";

/**
 * The pre-translation settings, for a project, a template or one job. `onChange` gets only the
 * fields that changed; turning confirmation off also turns locking off, as the server does.
 * `hideExactMatchApproval` leaves out confirming and locking exact matches, which a job may only
 * turn on for admins and localization managers.
 */
export function PretranslationFields({
  idPrefix,
  value,
  disabled,
  hideExactMatchApproval,
  markAt,
  onChange,
}: {
  idPrefix: string;
  value: PretranslationPolicy;
  disabled?: boolean;
  hideExactMatchApproval?: boolean;
  /** "Saved" beside the setting that changed, where each change saves by itself. */
  markAt?: (setting: keyof PretranslationPolicy) => ReactNode;
  onChange: (change: Partial<PretranslationPolicy>) => void;
}) {
  const intl = useIntl();
  const thresholdOptions = PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS.map((threshold) => ({
    value: String(threshold),
    label:
      threshold === MAX_PRETRANSLATION_MEMORY_THRESHOLD
        ? intl.formatMessage(pretranslationFieldsMessages.thresholdExact)
        : intl.formatMessage(pretranslationFieldsMessages.thresholdAtLeast, { threshold }),
  }));
  const threshold = String(value.memoryThreshold);

  return (
    <Rows spacing="0">
      <SettingsItem
        control="select"
        htmlFor={`${idPrefix}-threshold`}
        done={markAt?.("memoryThreshold")}
        label={<FormattedMessage {...pretranslationFieldsMessages.thresholdLabel} />}
        description={<FormattedMessage {...pretranslationFieldsMessages.thresholdDescription} />}
      >
        <Select
          value={threshold}
          items={thresholdOptions}
          disabled={disabled}
          onValueChange={(next) => {
            if (next && next !== threshold) onChange({ memoryThreshold: Number(next) });
          }}
        >
          <SelectTrigger id={`${idPrefix}-threshold`} variant="ghost" tone="subtle">
            <SelectValue>
              {thresholdOptions.find((option) => option.value === threshold)?.label ??
                `${value.memoryThreshold}%`}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {thresholdOptions.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsItem>
      {hideExactMatchApproval ? null : (
        <>
          <SettingsItem
            htmlFor={`${idPrefix}-confirm`}
            done={markAt?.("confirmExactMatches")}
            label={<FormattedMessage {...pretranslationFieldsMessages.confirmLabel} />}
            description={<FormattedMessage {...pretranslationFieldsMessages.confirmDescription} />}
          >
            <Switch
              id={`${idPrefix}-confirm`}
              checked={value.confirmExactMatches}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? { confirmExactMatches: true }
                    : { confirmExactMatches: false, lockExactMatches: false },
                )
              }
            />
          </SettingsItem>
          <SettingsItem
            htmlFor={`${idPrefix}-lock`}
            done={markAt?.("lockExactMatches")}
            label={<FormattedMessage {...pretranslationFieldsMessages.lockLabel} />}
            description={
              <FormattedMessage
                {...(value.confirmExactMatches
                  ? pretranslationFieldsMessages.lockDescription
                  : pretranslationFieldsMessages.lockNeedsConfirm)}
              />
            }
          >
            <Switch
              id={`${idPrefix}-lock`}
              checked={value.confirmExactMatches && value.lockExactMatches}
              disabled={disabled || !value.confirmExactMatches}
              onCheckedChange={(checked) => onChange({ lockExactMatches: checked })}
            />
          </SettingsItem>
        </>
      )}
      <SettingsItem
        htmlFor={`${idPrefix}-ai-fill`}
        done={markAt?.("aiFill")}
        label={<FormattedMessage {...pretranslationFieldsMessages.aiFillLabel} />}
        description={<FormattedMessage {...pretranslationFieldsMessages.aiFillDescription} />}
      >
        <Switch
          id={`${idPrefix}-ai-fill`}
          checked={value.aiFill}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ aiFill: checked })}
        />
      </SettingsItem>
      <SettingsItem
        htmlFor={`${idPrefix}-memory-examples`}
        done={markAt?.("memoryExamples")}
        label={<FormattedMessage {...pretranslationFieldsMessages.memoryExamplesLabel} />}
        description={
          <FormattedMessage
            {...(value.aiFill
              ? pretranslationFieldsMessages.memoryExamplesDescription
              : pretranslationFieldsMessages.memoryExamplesNeedsAi)}
          />
        }
      >
        <Switch
          id={`${idPrefix}-memory-examples`}
          checked={value.aiFill && value.memoryExamples}
          disabled={disabled || !value.aiFill}
          onCheckedChange={(checked) => onChange({ memoryExamples: checked })}
        />
      </SettingsItem>
      <SettingsItem
        htmlFor={`${idPrefix}-strict-terminology`}
        done={markAt?.("strictTerminology")}
        label={<FormattedMessage {...pretranslationFieldsMessages.strictTerminologyLabel} />}
        description={
          <FormattedMessage {...pretranslationFieldsMessages.strictTerminologyDescription} />
        }
      >
        <Switch
          id={`${idPrefix}-strict-terminology`}
          checked={value.strictTerminology}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ strictTerminology: checked })}
        />
      </SettingsItem>
    </Rows>
  );
}
