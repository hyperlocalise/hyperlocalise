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

import { useId } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Field, FieldTitle } from "@/components/ui/field";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/typography";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";

/** Which of a product's data centers has the account. */
export function RegionField<Region extends string>({
  label,
  hint,
  regions,
  regionLabel,
  value,
  disabled,
  onValueChange,
}: {
  label: MessageDescriptor;
  hint: MessageDescriptor;
  regions: readonly Region[];
  regionLabel: (region: Region) => string;
  value: Region | null;
  disabled: boolean;
  onValueChange: (region: Region) => void;
}) {
  const labelId = useId();
  const isViewOnly = useViewOnly();
  return (
    <Field>
      <FieldTitle id={labelId}>
        <FormattedMessage {...label} />
      </FieldTitle>
      {isViewOnly ? (
        <ViewOnlyValue>{value ? regionLabel(value) : null}</ViewOnlyValue>
      ) : (
        <SegmentedControl
          aria-labelledby={labelId}
          variant="outline"
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
        >
          {regions.map((region) => (
            <SegmentedControlItem key={region} value={region}>
              {regionLabel(region)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      )}
      <Text size="small" tone="subtle">
        <FormattedMessage {...hint} />
      </Text>
    </Field>
  );
}
