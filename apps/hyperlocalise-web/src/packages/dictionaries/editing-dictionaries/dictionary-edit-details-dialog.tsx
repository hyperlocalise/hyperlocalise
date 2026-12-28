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

import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";

import { dictionaryEditDetailsMessages as messages } from "./dictionary-edit-details-dialog.messages";

type DictionaryEditDetailsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  description: string;
  pending: boolean;
  /** Why it was not saved. */
  error?: string | null;
  onSave: (values: { name: string; description: string }) => void;
};

export function DictionaryEditDetailsDialog(props: DictionaryEditDetailsDialogProps) {
  // Each time it opens it starts afresh, and keeps what it shows while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <DictionaryEditDetailsForm key={opened.count} {...props} />;
}

function DictionaryEditDetailsForm({
  open,
  onOpenChange,
  name: initialName,
  description: initialDescription,
  pending,
  error,
  onSave,
}: DictionaryEditDetailsDialogProps) {
  const intl = useIntl();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [submitted, setSubmitted] = useState(false);
  const nameMissing = !name.trim();

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={
        error ? (
          <FailureNotice title={intl.formatMessage(messages.saveFailed)} reason={error} />
        ) : null
      }
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={pending}
      onSubmit={() => {
        setSubmitted(true);
        if (!nameMissing) onSave({ name: name.trim(), description: description.trim() });
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={name}
        maxLength={200}
        disabled={pending}
        error={submitted && nameMissing ? intl.formatMessage(messages.nameRequired) : undefined}
        onValueChange={setName}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={description}
        maxLength={10000}
        disabled={pending}
        onValueChange={setDescription}
      />
    </FormDialog>
  );
}
