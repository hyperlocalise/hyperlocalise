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
import { Column } from "@/components/ui/layout/column";
import {
  WarningIcon,
  WarningCircleIcon,
  CheckCircleIcon,
  InfinityIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, FormattedNumber, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { contentEditorTargetEditorMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Row } from "@/components/ui/layout/row";
import { Meter, type MeterTone } from "@/components/ui/meter";
import { Text } from "@/components/ui/typography";
import { createElement } from "react";

const NEAR_LIMIT_RATIO = 0.9;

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
  if (count >= maxLength * NEAR_LIMIT_RATIO) {
    return "near";
  }
  return "within";
}

const STATE_TEXT_CLASS_NAME: Record<ContentEditorCharacterMeterState, string> = {
  none: "text-muted-foreground",
  within: "text-success",
  near: "text-warning",
  over: "text-destructive",
};

const STATE_TONE: Record<ContentEditorCharacterMeterState, MeterTone> = {
  none: "neutral",
  within: "positive",
  near: "warning",
  over: "critical",
};

const STATE_ICON = {
  none: InfinityIcon,
  within: CheckCircleIcon,
  near: WarningIcon,
  over: WarningCircleIcon,
} as const;

function CharacterMeterStatus({
  state,
  count,
  maxLength,
  className,
}: {
  state: ContentEditorCharacterMeterState;
  count: number;
  maxLength?: number | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 font-medium",
        STATE_TEXT_CLASS_NAME[state],
        className,
      )}
    >
      {createElement(STATE_ICON[state], { className: "size-3.5 shrink-0", "aria-hidden": true })}
      {/* In a narrow cell the status gives way to the count, which says the same in numbers. */}
      <Text tagName="span" lineClamp={1} size="inherit">
        {state === "over" && maxLength != null ? (
          <FormattedMessage
            {...contentEditorTargetEditorMessages.characterMeterOverLimit}
            values={{ count: count - maxLength }}
          />
        ) : state === "near" ? (
          <FormattedMessage {...contentEditorTargetEditorMessages.characterMeterNearLimit} />
        ) : state === "within" ? (
          <FormattedMessage {...contentEditorTargetEditorMessages.characterMeterWithinLimit} />
        ) : (
          <FormattedMessage {...contentEditorTargetEditorMessages.characterMeterNoLimit} />
        )}
      </Text>
    </span>
  );
}

function CharacterMeterBar({
  state,
  count,
  maxLength,
  size,
  label,
}: {
  label: string;
  state: ContentEditorCharacterMeterState;
  count: number;
  maxLength: number;
  size?: "small" | "medium";
}) {
  return (
    <Meter
      label={label}
      size={size}
      value={Math.min(count, maxLength)}
      max={maxLength}
      tone={STATE_TONE[state]}
    />
  );
}

export function ContentEditorCharacterMeter({
  count,
  maxLength,
  variant = "panel",
  unit = true,
  countOnly = false,
  className,
}: {
  count: number;
  maxLength?: number | null;
  /** `inline` fits one line of a grid cell: the bar and the count, without the status. */
  variant?: "panel" | "compact" | "inline";
  /** Turn off where the label beside it already says these are characters. */
  unit?: boolean;
  /** `inline` only: ends at the slash, for a field beside it that holds the limit. */
  countOnly?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const state = characterMeterState(count, maxLength);
  const hasLimit = state !== "none" && maxLength != null;
  const ariaLabel = hasLimit
    ? intl.formatMessage(contentEditorTargetEditorMessages.characterCountAria, {
        count,
        maxLength,
      })
    : intl.formatMessage(contentEditorTargetEditorMessages.characterCountOnlyAria, { count });
  const countLabel = hasLimit ? (
    <FormattedMessage
      {...(unit
        ? contentEditorTargetEditorMessages.characterCount
        : contentEditorTargetEditorMessages.characterCountShort)}
      values={{ count, maxLength }}
    />
  ) : (
    <FormattedMessage
      {...contentEditorTargetEditorMessages.characterCountOnly}
      values={{ count }}
    />
  );

  if (variant === "inline") {
    return (
      <div
        role="status"
        className={cn("flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap", className)}
        data-state={state}
        aria-live="polite"
        aria-label={ariaLabel}
      >
        {hasLimit ? (
          <Column tagName="span" width="2.5rem" alignY="center">
            <CharacterMeterBar
              label={ariaLabel}
              state={state}
              count={count}
              maxLength={maxLength}
              size="small"
            />
          </Column>
        ) : null}
        <Text
          tagName="span"
          size="inherit"
          numeric="tabular"
          aria-hidden
          minWidth="0"
          lineClamp={1}
          weight={state === "over" ? "medium" : undefined}
          tone={state === "over" ? "critical" : "subtle"}
        >
          {countOnly ? (
            <>
              <FormattedNumber value={count} /> /
            </>
          ) : (
            countLabel
          )}
        </Text>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        role="status"
        className={cn("flex min-w-0 items-center gap-2 text-xs", className)}
        data-state={state}
        aria-live="polite"
        aria-label={ariaLabel}
      >
        {hasLimit ? (
          <Column tagName="span" width="3.5rem" alignY="center">
            <CharacterMeterBar
              label={ariaLabel}
              state={state}
              count={count}
              maxLength={maxLength}
              size="small"
            />
          </Column>
        ) : null}
        <Text
          tagName="span"
          size="inherit"
          numeric="tabular"
          flexSize="fixed"
          weight={state === "over" ? "medium" : undefined}
          tone={state === "over" ? "critical" : "subtle"}
        >
          {countLabel}
        </Text>
        <CharacterMeterStatus state={state} count={count} maxLength={maxLength} />
      </div>
    );
  }

  return (
    <div
      role="status"
      className={cn("min-w-0 space-y-2", className)}
      data-state={state}
      aria-live="polite"
      aria-label={ariaLabel}
    >
      {hasLimit ? (
        <CharacterMeterBar label={ariaLabel} state={state} count={count} maxLength={maxLength} />
      ) : (
        <div className="h-1.5 rounded-full border border-dashed border-border" />
      )}
      <Row
        spacing="1.5u"
        spacingY="0.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        textSize="small"
        width="auto"
      >
        <Text
          tagName="span"
          size="inherit"
          numeric="tabular"
          weight={state === "over" ? "medium" : undefined}
          tone={state === "over" ? "critical" : "subtle"}
        >
          {countLabel}
        </Text>
        <CharacterMeterStatus state={state} count={count} maxLength={maxLength} />
      </Row>
    </div>
  );
}
