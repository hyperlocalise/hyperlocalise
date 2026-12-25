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

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import type { MemoryImportOptions } from "./memory-import-options";
import { memoryImportOptionsFieldsMessages as messages } from "./memory-import-options-fields.messages";

function OptionToggle<Value extends string>({
  label,
  value,
  options,
  disabled,
  onValueChange,
}: {
  label: string;
  value: Value;
  options: { value: Value; label: string }[];
  disabled?: boolean;
  onValueChange: (value: Value) => void;
}) {
  return (
    <Box display="grid" spacing="1u" role="group" aria-label={label}>
      <Text tagName="span" size="small" weight="medium" tone="content">
        {label}
      </Text>
      <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
        {options.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={value === option.value ? "default" : "outline"}
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onValueChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </Row>
    </Box>
  );
}

/** How imported entries are reviewed, and what happens to entries that are already there. */
export function MemoryImportOptionsFields({
  value,
  disabled,
  showConflictMode = true,
  onValueChange,
}: {
  value: MemoryImportOptions;
  disabled?: boolean;
  /** Off for an empty memory, which has no entries to keep or overwrite. */
  showConflictMode?: boolean;
  onValueChange: (value: MemoryImportOptions) => void;
}) {
  const intl = useIntl();
  return (
    <>
      <OptionToggle
        label={intl.formatMessage(messages.importReviewStatusLabel)}
        value={value.reviewStatus}
        disabled={disabled}
        onValueChange={(reviewStatus) => onValueChange({ ...value, reviewStatus })}
        options={[
          { value: "pending", label: intl.formatMessage(messages.importReviewStatusPending) },
          { value: "approved", label: intl.formatMessage(messages.importReviewStatusApproved) },
        ]}
      />
      {showConflictMode ? (
        <OptionToggle
          label={intl.formatMessage(messages.importConflictModeLabel)}
          value={value.conflictMode}
          disabled={disabled}
          onValueChange={(conflictMode) => onValueChange({ ...value, conflictMode })}
          options={[
            { value: "add", label: intl.formatMessage(messages.importConflictModeAdd) },
            {
              value: "overwrite",
              label: intl.formatMessage(messages.importConflictModeOverwrite),
            },
          ]}
        />
      ) : null}
    </>
  );
}
