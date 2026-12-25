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
import { LinkBreakIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";

import { connectionDisconnectDialogMessages as messages } from "./connection-disconnect-dialog.messages";

/** Browsers report a lost connection as a TypeError, in English and in their own words. */
function reasonOf(error: Error) {
  return error instanceof TypeError || error.cause instanceof TypeError ? "" : error.message;
}

/** The question before a connection whose key must be entered again is removed. */
export function ConnectionDisconnectDialog({
  name,
  service,
  description,
  warning,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  /** The connection people want to remove, or null while nothing is asked. */
  name: string | null;
  /** The button names it: "Disconnect Figma". */
  service: string;
  /** What stops working, and what stays. */
  description: ReactNode;
  /** What people need to connect again. */
  warning: ReactNode;
  pending: boolean;
  /** Of the mutation. An empty message means that the server gave no reason. */
  error: Error | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();
  // The dialog still shows the name while it fades out.
  const [lastName, setLastName] = useState(name ?? "");
  if (name !== null && name !== lastName) setLastName(name);

  return (
    <DeleteDialog
      open={name !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.title} values={{ name: lastName }} />}
      description={description}
      warning={warning}
      icon={LinkBreakIcon}
      confirmLabel={<FormattedMessage {...messages.confirm} values={{ service }} />}
      pending={pending}
      failure={
        error ? (
          <FailureNotice
            title={intl.formatMessage(messages.failed, { name: lastName })}
            reason={reasonOf(error) || intl.formatMessage(messages.tryAgain)}
          />
        ) : null
      }
      onConfirm={onConfirm}
    />
  );
}
