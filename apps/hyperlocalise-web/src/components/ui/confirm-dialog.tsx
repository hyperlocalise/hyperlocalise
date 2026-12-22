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
import { WarningCircleIcon, type Icon } from "@phosphor-icons/react";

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
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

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
  /** Why the action failed. The dialog stays open so people can try again. */
  error?: React.ReactNode;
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
 * Asks "are you sure" before an action. For a question with more than text or with other answers,
 * use the `AlertDialog` parts.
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
    error,
    onConfirm,
  }: ConfirmDialogContentProps & { open: boolean }) {
    return (
      <>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && !pending ? (
          <Alert intent="destructive" announce="urgent">
            <WarningCircleIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={pending || confirmDisabled}
            // Keeps the focus while the action runs, so a retry needs no search for the button.
            focusableWhenDisabled={pending}
            aria-busy={pending || undefined}
            onClick={onConfirm}
          >
            {pending ? (
              <Spinner
                aria-hidden="true"
                role={undefined}
                aria-label={undefined}
                {...(Icon
                  ? { "data-icon": "inline-start" }
                  : { className: "absolute inset-0 m-auto" })}
              />
            ) : Icon ? (
              <Icon data-icon="inline-start" />
            ) : null}
            {/* Without an icon the spinner covers the label, so the button keeps its width. */}
            <span className={cn(pending && !Icon && "opacity-0")}>{confirmLabel}</span>
          </AlertDialogAction>
        </AlertDialogFooter>
      </>
    );
  },
  (_, next) => !next.open,
);

export { ConfirmDialog };
