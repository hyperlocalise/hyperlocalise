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

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { memoryPenaltySelectMessages as messages } from "./memory-penalty-select.messages";

/** The penalties offered, in percentage points. go-svc takes any whole number from 0 to 50. */
const PENALTIES = [0, 1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50];

/**
 * Picks how much a project lowers the match scores of an attached translation memory, for a memory
 * it trusts less than its others. A memory with a penalty never gives an exact match.
 */
export function MemoryPenaltySelect({
  id,
  penalty = 0,
  disabled,
  onPenaltyChange,
}: {
  id: string;
  penalty?: number;
  disabled?: boolean;
  onPenaltyChange: (penalty: number) => void;
}) {
  const intl = useIntl();
  const label = (value: number) =>
    value === 0
      ? intl.formatMessage(messages.none)
      : intl.formatMessage(messages.points, { penalty: value });
  // A penalty set through the API may be one that is not offered here.
  const options = PENALTIES.includes(penalty)
    ? PENALTIES
    : [...PENALTIES, penalty].toSorted((left, right) => left - right);

  return (
    <Select
      value={String(penalty)}
      disabled={disabled}
      onValueChange={(value) => {
        const next = Number(value);
        if (value !== null && next !== penalty) onPenaltyChange(next);
      }}
    >
      <SelectTrigger id={id} size="sm" width="xs" aria-label={intl.formatMessage(messages.label)}>
        <SelectValue>{label(penalty)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false} width="content">
        {options.map((option) => (
          <SelectItem
            key={option}
            value={String(option)}
            label={label(option)}
            description={
              option === 0
                ? intl.formatMessage(messages.noneDescription)
                : intl.formatMessage(messages.pointsDescription, { score: 100 - option })
            }
          >
            {label(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
