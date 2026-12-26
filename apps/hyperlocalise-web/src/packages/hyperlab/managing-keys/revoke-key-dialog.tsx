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
import { ProhibitIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { HyperlabRequestError } from "@/packages/hyperlab/explaining-failures/request-error";

import type { HyperlabClientKey } from "./key";
import { KeyDate } from "./showing-dates/key-date";
import { keysSectionMessages } from "./keys-section.messages";
import { revokeKeyDialogMessages as messages } from "./revoke-key-dialog.messages";

export function RevokeHyperlabKeyDialog({
  apiKey,
  onRevoke,
  onReload,
  onClose,
  onRevoked,
}: {
  apiKey: HyperlabClientKey;
  onRevoke: () => Promise<unknown>;
  /** Loads the list again. */
  onReload: () => Promise<unknown>;
  onClose: () => void;
  /** Runs once the list has the key's new status. */
  onRevoked: () => void;
}) {
  const intl = useIntl();
  const revocation = useAction({
    run: onRevoke,
    onDone: async () => {
      await onReload();
      onRevoked();
      onClose();
    },
    // After a failure too: the list must show the status the server has, never a guess.
    onFail: (_input: void) => void onReload(),
  });

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.revokeTitle} values={{ name: apiKey.name }} />}
      description={<FormattedMessage {...messages.revokeDescription} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.revokeConfirm} />}
      icon={ProhibitIcon}
      destructive
      pending={revocation.isPending}
      warning={<FormattedMessage {...messages.revokeAdvice} />}
      failure={
        revocation.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.revokeFailedTitle)}
            reason={
              revocation.error instanceof HyperlabRequestError && revocation.error.status < 500
                ? revocation.error.message
                : intl.formatMessage(messages.revokeFailedDescription)
            }
          />
        ) : null
      }
      onConfirm={() => revocation.start()}
    >
      <DescriptionList frame="outline">
        <DescriptionItem label={<FormattedMessage {...keysSectionMessages.columnPrefix} />} mono>
          {apiKey.keyPrefix}…
        </DescriptionItem>
        <DescriptionItem label={<FormattedMessage {...keysSectionMessages.columnLastUsed} />}>
          <KeyDate value={apiKey.lastUsedAt} />
        </DescriptionItem>
      </DescriptionList>
    </ConfirmDialog>
  );
}
