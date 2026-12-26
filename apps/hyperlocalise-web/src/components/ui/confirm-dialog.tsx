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
import * as React from "react";
import { WarningCircleIcon, WarningIcon, type Icon } from "@phosphor-icons/react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type ConfirmDialogContentProps = {
  /** The question, such as "Delete this glossary?". */
  title: React.ReactNode;
  /** What happens on confirming, and whether it can be undone. */
  description: React.ReactNode;
  /** Names the action, such as "Delete glossary", so the button makes sense on its own. */
  confirmLabel: React.ReactNode;
  cancelLabel: React.ReactNode;
  /** Shown before `confirmLabel`. The spinner takes its place while `pending`. */
  icon?: Icon;
  /** For an action that deletes or can't be undone. */
  destructive?: boolean;
  /** The action is running. The dialog can't be closed or confirmed again until it ends. */
  pending?: boolean;
  confirmDisabled?: boolean;
  /** What to know before going on, in amber, such as strings that are not translated yet. */
  warning?: React.ReactNode;
  /** Why the action failed. The dialog stays open so people can try again. */
  error?: React.ReactNode;
  /** The same as a `FailureNotice`, which also has a reason. Use it instead of `error`. */
  failure?: React.ReactNode;
  /** What the action changes, under the description: a short list, or a link to something first. */
  children?: React.ReactNode;
  /** Another answer, at the start of the footer, such as an "Archive instead" button. */
  otherAction?: React.ReactNode;
  /** Takes the place of the confirm button while the action can't be done: a link to what is first, or `null`. */
  insteadOfConfirm?: React.ReactNode;
  /** Runs the action. Close the dialog yourself once it has worked. */
  onConfirm: () => void;
};

type ConfirmDialogProps = ConfirmDialogContentProps & {
  open?: boolean;
  /** Called with `false` for Cancel and Escape, but not while `pending`. */
  onOpenChange?: (open: boolean) => void;
  /** The button that opens the dialog, when it sits next to it. */
  trigger?: React.ReactElement;
};

/**
 * Asks "are you sure" before an action. To delete something for good, use `DeleteDialog`. For a
 * question that this layout can't hold, use the `AlertDialog` parts.
 */
function ConfirmDialog({
  open: openProp,
  onOpenChange,
  trigger,
  onConfirm,
  ...content
}: ConfirmDialogProps) {
  const [openState, setOpenState] = React.useState(false);
  const open = openProp ?? openState;
  const openRef = React.useRef(open);
  React.useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (content.pending) return;
        setOpenState(next);
        onOpenChange?.(next);
      }}
    >
      {trigger ? <AlertDialogTrigger render={trigger} /> : null}
      <AlertDialogContent>
        <ConfirmDialogBody
          {...content}
          open={open}
          onConfirm={() => {
            // A press that lands while the dialog fades out must not run the action again.
            if (openRef.current) onConfirm();
          }}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Keeps what it last showed while the dialog fades out, after the caller has cleared its data. */
const ConfirmDialogBody = React.memo(
  function ConfirmDialogBody({
    title,
    description,
    confirmLabel,
    cancelLabel,
    icon: Icon,
    destructive = false,
    pending = false,
    confirmDisabled = false,
    warning,
    error,
    failure,
    children,
    otherAction,
    insteadOfConfirm,
    onConfirm,
  }: ConfirmDialogContentProps & { open: boolean }) {
    const cancelRef = React.useRef<HTMLButtonElement>(null);
    const canConfirm = insteadOfConfirm === undefined;
    const couldConfirmRef = React.useRef(canConfirm);
    React.useEffect(() => {
      // The button that was just pressed is gone, so the focus goes to the one beside it.
      if (couldConfirmRef.current && !canConfirm) cancelRef.current?.focus();
      couldConfirmRef.current = canConfirm;
    }, [canConfirm]);
    return (
      <>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {warning ? (
          <Alert intent="warning" size="compact" announce="polite">
            <WarningIcon weight="fill" />
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        ) : null}
        {children}
        {error && !pending ? (
          <Alert intent="destructive" announce="urgent">
            <WarningCircleIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {pending ? null : failure}
        <AlertDialogFooter>
          {otherAction ? <div className="flex flex-col sm:me-auto">{otherAction}</div> : null}
          <AlertDialogCancel ref={cancelRef} disabled={pending}>
            {cancelLabel}
          </AlertDialogCancel>
          {!canConfirm ? (
            insteadOfConfirm
          ) : (
            <AlertDialogAction
              type="button"
              variant={destructive ? "destructive" : "default"}
              pending={pending}
              disabled={confirmDisabled}
              onClick={onConfirm}
            >
              {Icon ? <Icon data-icon="inline-start" /> : null}
              {confirmLabel}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </>
    );
  },
  (_, next) => !next.open,
);

export { ConfirmDialog, type ConfirmDialogProps };
