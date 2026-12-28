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
import { useEffect, useState } from "react";
import { RulerIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { characterMeterMessages } from "@/packages/strings/describing-strings/character-meter.messages";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter, type MeterTone } from "@/components/ui/meter";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

/** The last tenth of the limit is near it, and never less than the last two characters. */
const NEAR_LIMIT_RATIO = 0.1;
const NEAR_LIMIT_CHARACTERS = 2;

/** Screen readers hear the count once somebody stops typing, not at every key. */
const ANNOUNCE_AFTER_MS = 1000;

export type ContentEditorCharacterMeterState = "none" | "within" | "near" | "over";

export function characterMeterState(
  count: number,
  maxLength?: number | null,
): ContentEditorCharacterMeterState {
  if (maxLength == null || maxLength <= 0) {
    return "none";
  }
  if (count > maxLength) {
    return "over";
  }
  const near = Math.max(NEAR_LIMIT_CHARACTERS, Math.ceil(maxLength * NEAR_LIMIT_RATIO));
  return maxLength - count <= near ? "near" : "within";
}

const STATE_TONE: Record<Exclude<ContentEditorCharacterMeterState, "none">, MeterTone> = {
  within: "primary",
  near: "warning",
  over: "critical",
};

const STATE_TEXT_TONE = {
  within: "content",
  near: "warn",
  over: "critical",
} as const;

/** "8 left" or "2 over". On its own where there is no room for the rest of the meter. */
export function CharactersLeft({ count, maxLength }: { count: number; maxLength: number }) {
  const state = characterMeterState(count, maxLength);
  const isOver = state === "over";
  return (
    <Box
      tagName="span"
      display="inline-flex"
      spacing="0.5u"
      alignY="center"
      flexSize="fixed"
      textTone={state === "none" ? "subtle" : STATE_TEXT_TONE[state]}
      data-state={state}
    >
      {isOver ? (
        <WarningCircleIcon weight="fill" className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <RulerIcon className="size-3.5 shrink-0" aria-hidden />
      )}
      <Text
        tagName="span"
        size="xsmall"
        weight="medium"
        numeric="tabular"
        tone="inherit"
        flexSize="fixed"
      >
        <FormattedMessage
          {...(isOver
            ? characterMeterMessages.charactersOver
            : characterMeterMessages.charactersLeft)}
          values={{ count: Math.abs(maxLength - count) }}
        />
      </Text>
    </Box>
  );
}

function useAnnouncedLabel(label: string) {
  const [first] = useState(label);
  const [announced, setAnnounced] = useState("");
  useEffect(() => {
    if (label === first && announced === "") return;
    const timer = setTimeout(() => setAnnounced(label), ANNOUNCE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [announced, first, label]);
  return announced;
}

/**
 * How much room a translation has left. Only for a limit that somebody set: text in an image or a
 * video has none, and says "May not fit" instead.
 */
export function ContentEditorCharacterMeter({
  count,
  maxLength,
  variant = "inline",
  bar = true,
  countOnly = false,
}: {
  count: number;
  maxLength?: number | null;
  /** `panel` puts the bar on its own line, as wide as the panel. */
  variant?: "panel" | "inline";
  /** Turn off where many meters stand below each other, such as one per plural form. */
  bar?: boolean;
  /** `inline` only: ends at the slash, for a field beside it that holds the limit. */
  countOnly?: boolean;
}) {
  const intl = useIntl();
  const state = characterMeterState(count, maxLength);
  const limit = state === "none" || maxLength == null ? null : maxLength;
  const label =
    limit === null
      ? intl.formatMessage(characterMeterMessages.characterCountOnlyAria, { count })
      : intl.formatMessage(characterMeterMessages.characterCountAria, {
          count,
          maxLength: limit,
        });
  const announced = useAnnouncedLabel(label);

  const meter =
    state === "none" || limit === null ? null : (
      <Meter
        size={variant === "panel" ? "medium" : "small"}
        value={Math.min(count, limit)}
        max={limit}
        tone={STATE_TONE[state]}
        // It follows the keyboard.
        animated={false}
      />
    );
  const left = limit === null ? null : <CharactersLeft count={count} maxLength={limit} />;
  const counts = (
    <Text tagName="span" size="xsmall" numeric="tabular" tone="subtle" minWidth="0" lineClamp={1}>
      {limit === null ? (
        <FormattedMessage {...characterMeterMessages.characterCountOnly} values={{ count }} />
      ) : countOnly ? (
        <>
          <FormattedNumber value={count} /> /
        </>
      ) : (
        <FormattedMessage
          {...characterMeterMessages.characterCount}
          values={{ count, maxLength: limit }}
        />
      )}
    </Text>
  );
  const heard = <VisuallyHidden role="status">{limit === null ? null : announced}</VisuallyHidden>;

  if (variant === "panel") {
    return (
      <div role="group" aria-label={label} data-state={state} className="min-w-0">
        <Rows spacing="1u">
          {meter}
          <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
            {left}
            {counts}
          </Row>
        </Rows>
        {heard}
      </div>
    );
  }

  return (
    <div role="group" aria-label={label} data-state={state} className="min-w-0">
      <Row spacing="1u" alignY="center" width="auto" minWidth="0">
        {bar && meter ? (
          // The bar gives way first where there is little room: the numbers say the same.
          <span className="w-12 min-w-3 shrink">{meter}</span>
        ) : null}
        {left}
        <Column tagName="span" width="content">
          {counts}
        </Column>
      </Row>
      {heard}
    </div>
  );
}
