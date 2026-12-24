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
import { CheckCircleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { announce } from "@ui-sdk/core";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { selectionBarMessages as messages } from "./selection-bar.messages";

/** Longer than a `DoneMark`, because it holds a count to read. */
const SUCCESS_SHOWN_MS = 4000;

export type SelectionResult = {
  /** What worked, with the count: "12 jobs updated". Leave it out when nothing did. */
  title?: string;
  /** Why some rows stayed as they were, or that people stopped it. One line for each. */
  reasons?: readonly string[];
};

function resultLines({ title, reasons = [] }: SelectionResult) {
  return title ? [title, ...reasons] : reasons;
}

/**
 * Keeps the result of a bulk action for the `result` of `SelectionBar`, and tells screen readers.
 * Without `reasons` it goes away by itself. With them it stays until people close it, clear the
 * selection or start the next action, for which the list calls `clear`.
 */
export function useSelectionResult() {
  const [shown, setShown] = useState<SelectionResult | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    setShown(null);
  }, []);
  const show = useCallback((result: SelectionResult) => {
    window.clearTimeout(timer.current);
    setShown(result);
    announce(resultLines(result).join(" "));
    if (!result.reasons?.length) {
      timer.current = window.setTimeout(() => setShown(null), SUCCESS_SHOWN_MS);
    }
  }, []);

  // One object until the result changes, so callbacks can depend on it.
  return useMemo(() => ({ shown, show, clear }), [clear, show, shown]);
}

export type SelectionResultState = ReturnType<typeof useSelectionResult>;

/** The result as `SelectionBar` shows it. */
export function SelectionResultNotice({
  result,
  onDismiss,
}: {
  result: SelectionResult;
  onDismiss: () => void;
}) {
  const intl = useIntl();
  const hasReasons = Boolean(result.reasons?.length);
  const Icon = hasReasons ? WarningIcon : CheckCircleIcon;
  return (
    <div data-slot="selection-result" className="flex min-w-0 items-start gap-2 text-sm">
      <Icon
        weight="fill"
        aria-hidden
        className={cn("mt-0.5 size-4 shrink-0", hasReasons ? "text-warning" : "text-success")}
      />
      <div className="min-w-0 flex-1 wrap-anywhere text-foreground tabular-nums">
        {resultLines(result).map((line) => (
          <div key={line} className="first:font-medium">
            {line}
          </div>
        ))}
      </div>
      {hasReasons ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-2xs"
          aria-label={intl.formatMessage(messages.dismissResult)}
          onClick={onDismiss}
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
