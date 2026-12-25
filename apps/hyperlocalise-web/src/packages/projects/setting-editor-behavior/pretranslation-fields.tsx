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
import { FormattedMessage, useIntl } from "react-intl";
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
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
    <Box display="grid" spacing="1.5u">
      <Row
        id={`${idPrefix}-threshold`}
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
          <SelectTrigger id={`${idPrefix}-threshold`} width="sm">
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
      </Row>
      {hideExactMatchApproval ? null : (
        <>
          <Row
            id={`${idPrefix}-confirm`}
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
          </Row>
          <Row
            id={`${idPrefix}-lock`}
            done={markAt?.("lockExactMatches")}
            label={<FormattedMessage {...pretranslationFieldsMessages.lockLabel} />}
            description={<FormattedMessage {...pretranslationFieldsMessages.lockDescription} />}
          >
            <Switch
              id={`${idPrefix}-lock`}
              checked={value.confirmExactMatches && value.lockExactMatches}
              disabled={disabled || !value.confirmExactMatches}
              onCheckedChange={(checked) => onChange({ lockExactMatches: checked })}
            />
          </Row>
        </>
      )}
      <Row
        id={`${idPrefix}-ai-fill`}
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
      </Row>
      <Row
        id={`${idPrefix}-memory-examples`}
        done={markAt?.("memoryExamples")}
        label={<FormattedMessage {...pretranslationFieldsMessages.memoryExamplesLabel} />}
        description={
          <FormattedMessage {...pretranslationFieldsMessages.memoryExamplesDescription} />
        }
      >
        <Switch
          id={`${idPrefix}-memory-examples`}
          checked={value.aiFill && value.memoryExamples}
          disabled={disabled || !value.aiFill}
          onCheckedChange={(checked) => onChange({ memoryExamples: checked })}
        />
      </Row>
      <Row
        id={`${idPrefix}-strict-terminology`}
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
      </Row>
    </Box>
  );
}

function Row({
  id,
  label,
  done,
  description,
  children,
}: {
  id: string;
  label: ReactNode;
  done?: ReactNode;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <Box
      display="flex"
      alignX="spaceBetween"
      alignY="start"
      spacing="2u"
      collapseBelow="small"
      borderRadius="standard"
      border="standard"
      background="canvas"
      padding="2u"
    >
      <Box minWidth="0">
        <Text tagName="div" size="small">
          <label htmlFor={id} className="text-sm font-medium">
            {label}
          </label>{" "}
          {done}
        </Text>
        <Box paddingTop="0.5u">
          <TypographyP maxWidth="42rem" size="small" tone="subtle">
            {description}
          </TypographyP>
        </Box>
      </Box>
      {children}
    </Box>
  );
}
