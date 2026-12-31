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
import { useIntl } from "react-intl";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OptionRow } from "@/components/ui/option-row";
import { Text } from "@/components/ui/typography";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";

import { rolloutControlMessages as messages } from "./rollout-control.messages";
import { percentToRollout, rolloutToPercent } from "./rollout";

/** A share of the visitors, as a row with a slider and its number. */
export function HyperlabRolloutControl({
  id,
  value,
  onChange,
  label,
  help,
  unsaved,
  invalid,
}: {
  id: string;
  value: number;
  onChange: (next: number) => void;
  /** "Share of visitors" when left out. */
  label?: string;
  help?: ReactNode;
  /** Changed on a page that isn't saved yet. */
  unsaved?: boolean;
  invalid?: boolean;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const percent = rolloutToPercent(value);
  const name = label ?? intl.formatMessage(messages.rolloutLabel);
  return (
    <OptionRow label={name} help={help} unsaved={unsaved}>
      <Box paddingStart="1u" width="full" maxWidth="form">
        {viewOnly ? (
          <ViewOnlyValue label={name}>
            {intl.formatNumber(percent / 100, { style: "percent", maximumFractionDigits: 2 })}
          </ViewOnlyValue>
        ) : (
          <Row spacing="1.5u" alignY="center">
            <input
              id={id}
              aria-label={name}
              type="range"
              min={0}
              max={10000}
              step={100}
              value={value}
              onChange={(event) => onChange(Number(event.target.value))}
              className="h-8 w-full min-w-0 flex-1 cursor-pointer accent-primary pointer-coarse:h-11"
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
                aria-labelledby={`${id} ${id}-unit`}
              />
            </Field>
            <Text tagName="span" id={`${id}-unit`} size="small" tone="subtle">
              %
            </Text>
          </Row>
        )}
      </Box>
    </OptionRow>
  );
}
