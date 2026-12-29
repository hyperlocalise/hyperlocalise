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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";

import { captureViewportLabel } from "./capture-groups";
import { capturesMessages as messages } from "./captures.messages";

/** Asks before one size, theme and language of a screen is deleted. */
export function DeleteCaptureDialog({
  capture,
  onDelete,
  onClose,
}: {
  capture: ProjectCapture;
  /** Rejects with the reason when the capture was not deleted. */
  onDelete: (capture: ProjectCapture) => Promise<void>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <DeleteDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        <FormattedMessage
          {...messages.deleteTitle}
          values={{ name: capture.title?.trim() || capture.screenId }}
        />
      }
      description={
        <FormattedMessage
          {...messages.deleteDescription}
          values={{ viewport: captureViewportLabel(capture) }}
        />
      }
      warning={<FormattedMessage {...messages.deleteWarning} />}
      confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
      pending={isDeleting}
      failure={
        error ? (
          <FailureNotice title={intl.formatMessage(messages.deleteFailed)} reason={error} />
        ) : null
      }
      onConfirm={async () => {
        setError(null);
        setIsDeleting(true);
        try {
          await onDelete(capture);
          onClose();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setIsDeleting(false);
        }
      }}
    />
  );
}
