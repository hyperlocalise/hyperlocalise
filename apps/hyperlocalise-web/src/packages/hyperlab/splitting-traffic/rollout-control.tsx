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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";

import { rolloutControlMessages as messages } from "./rollout-control.messages";
import { percentToRollout, rolloutToPercent } from "./rollout";

export function HyperlabRolloutControl({
  id,
  value,
  onChange,
  label,
  unsaved,
  invalid,
}: {
  id: string;
  value: number;
  onChange: (next: number) => void;
  label?: ReactNode;
  /** Changed on a page that isn't saved yet. */
  unsaved?: boolean;
  invalid?: boolean;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const percent = rolloutToPercent(value);
  if (viewOnly) {
    return (
      <Field>
        <FieldLabel>{label ?? <FormattedMessage {...messages.rolloutLabel} />}</FieldLabel>
        <ViewOnlyValue>
          {intl.formatNumber(percent / 100, { style: "percent", maximumFractionDigits: 2 })}
        </ViewOnlyValue>
      </Field>
    );
  }
  return (
    <Field>
      <FieldLabel id={`${id}-label`} htmlFor={id} unsaved={unsaved}>
        {label ?? <FormattedMessage {...messages.rolloutLabel} />}
      </FieldLabel>
      <Row spacing="1.5u" alignY="center">
        <input
          id={id}
          type="range"
          min={0}
          max={10000}
          step={100}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-2 w-full flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
        />
        <Field width="2xs">
          <Input
            type="number"
            min={0}
            max={100}
            step={1}
            value={percent}
            onChange={(event) => onChange(percentToRollout(Number(event.target.value)))}
            inputMode="decimal"
            aria-invalid={invalid || undefined}
            aria-labelledby={`${id}-label ${id}-unit`}
          />
        </Field>
        <Text tagName="span" id={`${id}-unit`} size="small" tone="subtle">
          %
        </Text>
      </Row>
    </Field>
  );
}
