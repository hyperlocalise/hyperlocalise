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
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Alert } from "./alert";
import { Button } from "./button";
import { failureNoticeMessages as messages } from "./failure-notice.messages";

export type FailureNoticeProps = {
  /** What was not done, starting with "Couldn't": "Couldn't save the glossary". */
  title: string;
  /** Why it failed and how to fix it. Left out when it repeats the title or is only an error code. */
  reason?: string | null;
  /** Another way on, such as a Try again button. Shown under the reason. */
  action?: ReactNode;
  /** Closes the notice. Leave it out when the notice goes away by itself. */
  onDismiss?: () => void;
};

/** A title of one sentence has no full stop, whichever message it comes from. */
function asTitle(text: string) {
  const title = text.trim();
  return /[.!?]\s|[。！？]./.test(title) ? title : title.replace(/[.。]$/, "");
}

/** Codes such as "sync_failed" are for logs. People get the title alone. */
const isErrorCode = (text: string) => /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(text);

function asReason(reason: string | null | undefined, title: string) {
  const text = reason?.trim();
  return !text || isErrorCode(text) || asTitle(text) === asTitle(title) ? null : text;
}

/**
 * Says that an action failed, next to the control that started it, and stays until people try again
 * or close it. It has no outer margin, so the parent decides the space around it. For a page or list
 * that did not load, use `LoadError`. For one wrong field, use `FieldError`.
 */
export function FailureNotice({ title, reason, action, onDismiss }: FailureNoticeProps) {
  const intl = useIntl();
  const shownReason = asReason(reason, title);

  return (
    <Alert intent="destructive" size="compact" announce="urgent">
      <div className="flex min-w-0 items-start gap-2" data-slot="failure-notice">
        <WarningCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <div className="font-medium wrap-anywhere">{asTitle(title)}</div>
          {shownReason ? <div className="wrap-anywhere text-foreground">{shownReason}</div> : null}
          {action ? <div className="mt-1.5">{action}</div> : null}
        </div>
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-2xs"
            aria-label={intl.formatMessage(messages.dismiss)}
            onClick={onDismiss}
          >
            <XIcon aria-hidden />
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}

/**
 * Keeps the last failure of a panel, form or dialog. Call `show` where the action fails, `clear`
 * when any action starts, and render `notice` beside the buttons.
 */
export function useFailureNotice() {
  const [failure, setFailure] = useState<{ title: string; reason?: string } | null>(null);

  const show = useCallback((title: string, cause?: unknown) => {
    const reason =
      cause instanceof Error ? cause.message : typeof cause === "string" ? cause : undefined;
    setFailure({ title, reason });
  }, []);
  const clear = useCallback(() => setFailure(null), []);

  // One object until the failure changes, so callbacks can depend on it.
  return useMemo(
    () => ({
      show,
      clear,
      notice: failure ? (
        <FailureNotice title={failure.title} reason={failure.reason} onDismiss={clear} />
      ) : null,
    }),
    [clear, failure, show],
  );
}

export type FailureNoticeState = ReturnType<typeof useFailureNotice>;
