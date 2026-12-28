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
import { PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { useAction } from "@/hooks/use-action";
import { HyperlabRequestError } from "@/packages/hyperlab/explaining-failures/request-error";

import { createKeyDialogMessages as messages } from "./create-key-dialog.messages";
import { keysSectionMessages } from "./keys-section.messages";

const KEY_NAME_MAX_LENGTH = 128;

type RevealedKey = { name: string; prefix: string; secret: string };

/**
 * Creates a key and shows its secret once. The secret lives only in this component's state: not
 * in the query cache, a store, storage, the URL or a toast. Closing drops it.
 */
export function CreateHyperlabKeyDialog({
  onCreate,
  onReload,
  onClose,
}: {
  onCreate: (name: string) => Promise<{ name: string; keyPrefix: string; secret: string }>;
  onReload: () => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<RevealedKey | null>(null);
  const [attempted, setAttempted] = useState(false);

  const creation = useAction({
    run: () => onCreate(name.trim()),
    onDone: async (key, _input: void) => {
      setRevealed({ name: key.name, prefix: key.keyPrefix, secret: key.secret });
      await onReload();
    },
  });

  if (revealed) {
    return (
      <CopyOnceDialog
        title={<FormattedMessage {...messages.revealTitle} />}
        description={
          <FormattedMessage
            {...messages.revealNote}
            values={{ prefix: <code>{revealed.prefix}</code> }}
          />
        }
        label={revealed.name}
        value={revealed.secret}
        copyLabel={<FormattedMessage {...messages.copy} />}
        dismissDescription={
          <FormattedMessage {...messages.dismissDescription} values={{ name: revealed.name }} />
        }
        onClose={onClose}
      />
    );
  }

  const nameError = name.trim() ? undefined : intl.formatMessage(messages.nameMissing);
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // The request may still make a key, and this dialog is the only place that can show it.
        if (!open && !creation.isPending) onClose();
      }}
      title={<FormattedMessage {...keysSectionMessages.create} />}
      description={<FormattedMessage {...messages.createDescription} />}
      showDescription
      failure={
        creation.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.createFailedTitle)}
            reason={
              creation.error instanceof HyperlabRequestError
                ? creation.error.message
                : intl.formatMessage(messages.createFailed)
            }
          />
        ) : null
      }
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.createSubmit} />}
      pending={creation.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError) creation.start();
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={name}
        maxLength={KEY_NAME_MAX_LENGTH}
        disabled={creation.isPending}
        error={attempted ? nameError : undefined}
        onValueChange={setName}
      />
    </FormDialog>
  );
}
