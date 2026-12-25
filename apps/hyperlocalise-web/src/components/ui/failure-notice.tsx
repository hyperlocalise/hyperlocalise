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
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { Alert } from "./alert";
import { Button } from "./button";
import { failureNoticeMessages as messages } from "./failure-notice.messages";

/** A button in the notice that fixes the problem, such as Undo or Reload. */
export type FailureNoticeAction = { label: ReactNode; onClick: () => void };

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

/** The reason to show under a title: none when it repeats the title or is only an error code. */
export function failureReason(reason: string | null | undefined, title: string) {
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
  const shownReason = failureReason(reason, title);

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
            {/* In a span, because side panels hide an icon that ends a button until hover. */}
            <span className="contents">
              <XIcon aria-hidden />
            </span>
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}

/**
 * Keeps the last failure of a panel, form or dialog. Call `show` where the action fails, `clear`
 * when any action starts, and render `notice` beside the buttons. When people have left the screen
 * before the action fails, there is no place for it any more, so a toast says it instead.
 * `show` can also take a button that fixes the problem, which closes the notice.
 */
export function useFailureNotice() {
  const [failure, setFailure] = useState<{
    title: string;
    reason?: string;
    action?: FailureNoticeAction;
  } | null>(null);

  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const show = useCallback((title: string, cause?: unknown, action?: FailureNoticeAction) => {
    const reason =
      cause instanceof Error ? cause.message : typeof cause === "string" ? cause : undefined;
    if (!isMounted.current) {
      toast.error(asTitle(title), { description: failureReason(reason, title) });
      return;
    }
    setFailure({ title, reason, action });
  }, []);
  const clear = useCallback(() => setFailure(null), []);

  // One object until the failure changes, so callbacks can depend on it.
  return useMemo(
    () => ({
      show,
      clear,
      notice: failure ? (
        <FailureNotice
          title={failure.title}
          reason={failure.reason}
          action={
            failure.action ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  clear();
                  failure.action?.onClick();
                }}
              >
                {failure.action.label}
              </Button>
            ) : undefined
          }
          onDismiss={clear}
        />
      ) : null,
    }),
    [clear, failure, show],
  );
}

export type FailureNoticeState = ReturnType<typeof useFailureNotice>;

/** A small control, such as a field of a side panel, with its failure under it. */
export function WithFailureNotice({
  notice,
  done,
  children,
}: {
  /** The `notice` of `useFailureNotice`. */
  notice: ReactNode;
  /** The `markAt()` of `useDoneMark`, shown beside the control after a change was saved. */
  done?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        {children}
        {done}
      </div>
      {notice ? <div data-slot="control-failure">{notice}</div> : null}
    </div>
  );
}
