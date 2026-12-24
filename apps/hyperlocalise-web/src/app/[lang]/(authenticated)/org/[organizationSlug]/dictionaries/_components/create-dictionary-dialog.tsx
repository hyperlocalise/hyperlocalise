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
import { FormattedMessage, useIntl } from "react-intl";

import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";

import type { DictionaryCreateForm } from "../store/dictionaries-page-store";
import { dictionariesPageContentMessages as contentMessages } from "./dictionaries-page-content.messages";
import { dictionariesPageViewMessages as messages } from "./dictionaries-page-view.messages";

export function CreateDictionaryDialog({
  open,
  onOpenChange,
  form,
  onFormChange,
  errors,
  isCreating,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: DictionaryCreateForm;
  onFormChange: (form: DictionaryCreateForm) => void;
  errors: { name?: string; submit?: string };
  isCreating: boolean;
  onSubmit: () => void;
}) {
  const intl = useIntl();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.createDialogTitle} />}
      description={<FormattedMessage {...messages.createDialogDescription} />}
      failure={
        errors.submit ? (
          <FailureNotice
            title={intl.formatMessage(contentMessages.createFailed)}
            reason={errors.submit}
          />
        ) : null
      }
      note={<FormattedMessage {...messages.createDialogNote} />}
      submitLabel={<FormattedMessage {...messages.createDictionary} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      pending={isCreating}
      onSubmit={onSubmit}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={form.name}
        error={errors.name}
        disabled={isCreating}
        onValueChange={(name) => onFormChange({ ...form, name })}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={form.description}
        disabled={isCreating}
        onValueChange={(description) => onFormChange({ ...form, description })}
      />
    </FormDialog>
  );
}
