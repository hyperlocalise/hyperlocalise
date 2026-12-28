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
import { isComposing } from "@ui-sdk/core";
import { useEffect, useEffectEvent, useState } from "react";
import { FormattedMessage, type IntlShape } from "react-intl";

import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { contentEditorQueueFilterCategoryMessages as messages } from "./filter-categories.messages";
import {
  CUSTOM_MEMORY_MATCH_VALUE,
  HIGHEST_MEMORY_MATCH,
  LOWEST_MEMORY_MATCH,
  MEMORY_MATCH_BAND_ORDER,
  parseMemoryMatchRange,
  parseMemoryMatchScore,
  selectedMemoryMatchBand,
  type MemoryMatchBand,
  type MemoryMatchRange,
} from "./memory-match-range";

/** Long enough that the list doesn't load for every digit. */
const APPLY_DELAY_MS = 300;
/** The same in every language, so it is no message. */
const PERCENT_SIGN = "%";

const BAND_MESSAGES = {
  "101": messages.contextMatch,
  "100": messages.exactMatch,
  "95-99": messages.fuzzyMatch95,
  "85-94": messages.fuzzyMatch85,
  "75-84": messages.fuzzyMatch75,
  "50-74": messages.lowMatch,
} satisfies Record<MemoryMatchBand, unknown>;

/** Scores that are none of the bands as text, such as "80–90%". */
function customRangeLabel(intl: IntlShape, { from, to }: MemoryMatchRange) {
  if (from && to) {
    return from === to
      ? intl.formatMessage(messages.matchOf, { score: from })
      : intl.formatMessage(messages.matchBetween, { from, to });
  }
  return from
    ? intl.formatMessage(messages.matchFrom, { score: from })
    : intl.formatMessage(messages.matchUpTo, { score: to });
}

/** The bands, and the scores someone typed when they are none of them. */
export function memoryMatchOptions(intl: IntlShape, range: MemoryMatchRange) {
  const custom = selectedMemoryMatchBand(range)[0] === CUSTOM_MEMORY_MATCH_VALUE;
  return [
    ...MEMORY_MATCH_BAND_ORDER.map((band) => ({
      value: band,
      label: intl.formatMessage(BAND_MESSAGES[band]),
    })),
    ...(custom ? [{ value: CUSTOM_MEMORY_MATCH_VALUE, label: customRangeLabel(intl, range) }] : []),
  ];
}

const textOf = ({ from, to }: MemoryMatchRange) => ({
  from: from ? String(from) : "",
  to: to ? String(to) : "",
});
const isSameRange = (left: MemoryMatchRange, right: MemoryMatchRange) =>
  left.from === right.from && left.to === right.to;

/**
 * The lowest and highest score of the matches to find. They apply after a pause in typing, on
 * Enter, or on closing, once both are scores a match can have.
 */
export function MemoryMatchFilter({
  value,
  onChange,
}: {
  value: MemoryMatchRange;
  onChange: (range: MemoryMatchRange) => void;
}) {
  const [typed, setTyped] = useState(() => textOf(value));
  // The filter as last drawn, and as last set from here. A change from elsewhere, such as a band or
  // Clear, replaces what is typed. Our own must not: the two scores can come back swapped while
  // someone still types the second one.
  const [shown, setShown] = useState(value);
  const [applied, setApplied] = useState(value);
  if (!isSameRange(value, shown)) {
    setShown(value);
    if (!isSameRange(value, applied)) {
      setApplied(value);
      setTyped(textOf(value));
    }
  }

  const applyTyped = () => {
    const next = parseMemoryMatchRange(typed);
    if (!next || isSameRange(next, applied)) return;
    setApplied(next);
    onChange(next);
  };
  const apply = useEffectEvent(applyTyped);
  useEffect(() => {
    const timer = setTimeout(() => apply(), APPLY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => () => apply(), []);

  const ends = [
    { end: "from", label: messages.matchFromLabel },
    { end: "to", label: messages.matchToLabel },
  ] as const;
  return (
    <Rows spacing="1u">
      <Grid columns={2} spacing="1u">
        {ends.map(({ end, label }) => (
          <Field key={end} density="compact">
            <FieldLabel size="xsmall" tone="subtle">
              <FormattedMessage {...label} />
            </FieldLabel>
            <InputGroup size="sm">
              <InputGroupInput
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                value={typed[end]}
                aria-invalid={parseMemoryMatchScore(typed[end]) === null}
                onChange={(event) => setTyped({ ...typed, [end]: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || isComposing(event)) return;
                  event.preventDefault();
                  applyTyped();
                }}
                // Lets the menu's arrow keys reach the field.
                data-filter-search=""
              />
              <InputGroupAddon align="inline-end">{PERCENT_SIGN}</InputGroupAddon>
            </InputGroup>
          </Field>
        ))}
      </Grid>
      <Text size="xsmall" tone="subtle" breakBehavior="word">
        <FormattedMessage
          {...messages.memoryMatchHint}
          values={{ lowest: LOWEST_MEMORY_MATCH, highest: HIGHEST_MEMORY_MATCH }}
        />
      </Text>
    </Rows>
  );
}
