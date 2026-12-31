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
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

export function RenameScreenshotDialog({
  initialName,
  isSaving,
  onCancel,
  onSave,
}: {
  initialName: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [name, setName] = useState(initialName);
  const [showErrors, setShowErrors] = useState(false);
  const trimmed = name.trim();

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      size="lg"
      title={<FormattedMessage {...messages.renameTitle} />}
      description={<FormattedMessage {...messages.renameDescription} />}
      failure={failure.notice}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.renameSave} />}
      pending={isSaving}
      onSubmit={() => {
        failure.clear();
        if (!trimmed) {
          setShowErrors(true);
          return;
        }
        onSave(trimmed).catch((error: unknown) =>
          failure.show(intl.formatMessage(messages.renameFailed), error),
        );
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.renameLabel)}
        placeholder={intl.formatMessage(messages.renameLabel)}
        value={name}
        maxLength={256}
        selectText
        disabled={isSaving}
        error={showErrors && !trimmed ? intl.formatMessage(messages.renameRequired) : undefined}
        onValueChange={setName}
      />
    </FormDialog>
  );
}
