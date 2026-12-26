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
import { useCallback, useEffect, useRef, useState } from "react";
import { FormattedMessage } from "react-intl";

import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ResultList } from "@/components/ui/result-list";
import { ScrollArea } from "@/components/ui/scroll-area";
import { contentEditorQaSaveOverrideDialogMessages as messages } from "./content-editor-qa-save-override-dialog.messages";
import { WarningIcon } from "@phosphor-icons/react";

export function ContentEditorQaSaveOverrideDialog({
  checks,
  open,
  onSettle,
}: {
  checks: readonly ContentEditorFormatCheck[];
  open: boolean;
  onSettle: (confirmed: boolean) => void;
}) {
  const uniqueChecks = [
    ...new Map(checks.map((check) => [`${check.label}\u0000${check.message}`, check])).values(),
  ];
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onSettle(false);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      icon={WarningIcon}
      destructive
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      onConfirm={() => onSettle(true)}
    >
      <ScrollArea overscroll="contain" maxHeight="medium">
        <ResultList
          lines={uniqueChecks.map((check) => ({
            id: `${check.id}-${check.message}`,
            status: "failed",
            text: check.label,
            detail: check.message || undefined,
          }))}
        />
      </ScrollArea>
    </ConfirmDialog>
  );
}

type PendingOverride = {
  checks: readonly ContentEditorFormatCheck[];
};

/** Asks the translator to confirm a save that failing QA error checks would otherwise block. */
export function useContentEditorQaSaveOverride() {
  const [pending, setPending] = useState<PendingOverride | null>(null);
  const resolveRef = useRef<((confirmed: boolean) => void) | null>(null);
  // One dialog at a time: later requests wait for the open one to settle.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setPending(null);
    resolve?.(confirmed);
  }, []);

  useEffect(() => () => resolveRef.current?.(false), []);

  const confirmQaSaveOverride = useCallback((checks: readonly ContentEditorFormatCheck[]) => {
    const request = queueRef.current.then(
      () =>
        new Promise<boolean>((resolve) => {
          resolveRef.current = resolve;
          setPending({ checks });
        }),
    );
    queueRef.current = request;
    return request;
  }, []);

  const qaSaveOverrideDialog = (
    <ContentEditorQaSaveOverrideDialog
      checks={pending?.checks ?? []}
      open={pending !== null}
      onSettle={settle}
    />
  );

  return { confirmQaSaveOverride, qaSaveOverrideDialog };
}
