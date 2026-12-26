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
import { useId } from "react";
import { ArrowClockwiseIcon, WarningIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "./button";
import { noValueMessages as messages } from "./no-value.messages";

/** The sign itself, for text that can't hold a component, such as a printed document. */
export const NO_VALUE_SIGN = "—";

/**
 * Stands where there is no value: a grey dash that screen readers call "No value". It takes the size
 * of the text around it. Zero is a value, so it stays 0. While a value loads, show a `Skeleton`, and
 * when it did not load, a `ValueLoadError`.
 */
export function NoValue({
  label,
}: {
  /** What is missing, for screen readers, such as "No due date". */
  label?: string;
}) {
  const intl = useIntl();
  return (
    <span
      data-slot="no-value"
      role="img"
      aria-label={label ?? intl.formatMessage(messages.noValue)}
      className="font-normal text-muted-foreground"
    >
      {NO_VALUE_SIGN}
    </span>
  );
}

/**
 * Stands where one value did not load, such as a total or a table cell. For a list, a panel or a
 * page that did not load, use `LoadError`.
 */
export function ValueLoadError({
  onRetry,
  retrying = false,
}: {
  /** Loads it again. Leave it out when a button close by already does. */
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const intl = useIntl();
  const textId = useId();
  return (
    <span
      data-slot="value-load-error"
      className="inline-flex max-w-full items-center gap-1 text-xs font-normal whitespace-nowrap text-foreground"
    >
      <WarningIcon weight="fill" aria-hidden className="size-3.5 shrink-0 text-warning" />
      <span id={textId}>{intl.formatMessage(messages.loadFailed)}</span>
      {onRetry ? (
        <Button
          type="button"
          size="icon-xs"
          variant="quiet"
          aria-label={intl.formatMessage(messages.tryAgain)}
          aria-describedby={textId}
          pending={retrying}
          onClick={onRetry}
        >
          <ArrowClockwiseIcon />
        </Button>
      ) : null}
    </span>
  );
}
