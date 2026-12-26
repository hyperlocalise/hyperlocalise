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

import { useRef, useState, type ReactNode } from "react";
import { CheckCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/confirm-dialog";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { DistributionRefusal } from "../distribution-change";
import { distributionChangeDialogsMessages as messages } from "../distribution-change-dialogs.messages";

function problemState(error: unknown): ChangeState<never> {
  if (!(error instanceof DistributionRefusal)) {
    return { kind: "unconfirmed" };
  }
  return error.kind === "outdated"
    ? { kind: "outdated" }
    : { kind: "failed", message: error.message };
}

type ChangeState<T> =
  | { kind: "confirm" }
  | { kind: "running" }
  /** Refused or failed before anything changed for apps. */
  | { kind: "failed"; message: string }
  /** Someone else rotated the hash first, so trying again with this one cannot work. */
  | { kind: "outdated" }
  /** No answer came back, so the change may have landed. */
  | { kind: "unconfirmed" }
  | { kind: "done"; result: T };

/** Runs one change at a time and always reloads the page's data, whatever the outcome. */
export function useDistributionChange<T>(run: () => Promise<T>, onSettled: () => Promise<void>) {
  const [state, setState] = useState<ChangeState<T>>({ kind: "confirm" });
  // A ref, not state: a second click in the same frame must see the first one.
  const inFlight = useRef(false);

  async function start() {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setState({ kind: "running" });
    try {
      setState({ kind: "done", result: await run() });
    } catch (error) {
      setState(problemState(error));
    } finally {
      inFlight.current = false;
      // The page behind shows its own error if this reload fails.
      await onSettled().catch(() => undefined);
    }
  }
  return { state, start };
}

/** Nothing is left to do here: it worked, or trying again from this dialog can't help. */
export function isOver(state: ChangeState<unknown>) {
  return state.kind === "done" || state.kind === "unconfirmed" || state.kind === "outdated";
}

export function DoneTitle({ message }: { message: MessageDescriptor }) {
  return (
    <Row tagName="span" spacing="1u" alignY="center" width="auto">
      <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0 text-success" />
      <FormattedMessage {...message} />
    </Row>
  );
}

/** Asks before a change, then shows in the same place how it went. */
export function ChangeQuestion({
  state,
  title,
  description,
  confirm,
  liveManifestUrl,
  onClose,
  children,
  ...props
}: Pick<
  ConfirmDialogProps,
  "title" | "description" | "warning" | "icon" | "destructive" | "confirmDisabled" | "onConfirm"
> & {
  state: ChangeState<unknown>;
  confirm: MessageDescriptor;
  liveManifestUrl: string | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const over = isOver(state);
  return (
    <ConfirmDialog
      {...props}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      warning={over ? undefined : props.warning}
      // Kept open while a change runs, so its outcome has somewhere to show.
      pending={state.kind === "running"}
      failure={<ChangeProblem state={state} liveManifestUrl={liveManifestUrl} />}
      confirmLabel={<FormattedMessage {...(state.kind === "failed" ? messages.retry : confirm)} />}
      cancelLabel={<FormattedMessage {...(over ? messages.close : messages.cancel)} />}
      insteadOfConfirm={over ? null : undefined}
    >
      {children}
    </ConfirmDialog>
  );
}

/** Failure and unconfirmed notices, with what apps get now. */
export function ChangeProblem({
  state,
  liveManifestUrl,
}: {
  state: ChangeState<unknown>;
  liveManifestUrl: string | null;
}) {
  if (state.kind === "failed") {
    return (
      <Alert announce="urgent" intent="destructive">
        <WarningIcon />
        <AlertTitle>
          <FormattedMessage {...messages.failedTitle} />
        </AlertTitle>
        <AlertDescription spacing="0.5u">
          <Text size="inherit">{state.message}</Text>
          {liveManifestUrl ? (
            <Text size="inherit">
              <FormattedMessage
                {...messages.stillLiveAt}
                values={{
                  url: (
                    <Text tagName="span" font="mono" size="xsmall" breakBehavior="anywhere">
                      {liveManifestUrl}
                    </Text>
                  ),
                }}
              />
            </Text>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  }
  if (state.kind === "unconfirmed" || state.kind === "outdated") {
    const isOutdated = state.kind === "outdated";
    return (
      <Alert announce="urgent" intent="warning">
        <WarningIcon />
        <AlertTitle>
          <FormattedMessage
            {...(isOutdated ? messages.outdatedTitle : messages.unconfirmedTitle)}
          />
        </AlertTitle>
        <AlertDescription>
          <FormattedMessage
            {...(isOutdated ? messages.outdatedDescription : messages.unconfirmedDescription)}
          />
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}
