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
import { FloppyDiskIcon, GlobeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { OptionRow } from "@/components/ui/option-row";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import {
  MEMORY_DESCRIPTION_MAX_LENGTH,
  MEMORY_NAME_MAX_LENGTH,
  type MemoryDetails,
  type MemoryDetailsChanges,
} from "./memory-details";
import { memoryDetailsDialogMessages as messages } from "./memory-details-dialog.messages";

/** Edits the name, description and languages of a workspace memory. */
export function MemoryDetailsDialog({
  memory,
  isSaving,
  error,
  onSave,
  onClose,
}: {
  /** The memory to edit, or null while the dialog is closed. */
  memory: MemoryDetails | null;
  isSaving: boolean;
  /** Why the details were not saved. */
  error: string | null;
  onSave: (memoryId: string, changes: MemoryDetailsChanges) => void;
  onClose: () => void;
}) {
  // The last memory stays on show while the dialog fades out, and each opening starts afresh.
  const [shown, setShown] = useState({ memory, open: memory !== null, opened: 0 });
  if (memory !== null ? memory !== shown.memory || !shown.open : shown.open) {
    setShown({
      memory: memory ?? shown.memory,
      open: memory !== null,
      opened: memory && !shown.open ? shown.opened + 1 : shown.opened,
    });
  }

  return shown.memory ? (
    <MemoryDetailsForm
      key={`${shown.memory.id}:${shown.opened}`}
      open={memory !== null}
      memory={shown.memory}
      isSaving={isSaving}
      error={error}
      onCancel={() => {
        if (!isSaving) onClose();
      }}
      onSave={onSave}
    />
  ) : null;
}

type MemoryDetailsFormProps = {
  open: boolean;
  memory: MemoryDetails;
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (memoryId: string, changes: MemoryDetailsChanges) => void;
};

function MemoryDetailsForm({
  open,
  memory,
  isSaving,
  error,
  onCancel,
  onSave,
}: MemoryDetailsFormProps) {
  const intl = useIntl();
  // What the person started from. `memory` can be refreshed while they type, and comparing with the
  // newer values would send an untouched field back and undo someone else's edit.
  const [initial] = useState({
    name: memory.name,
    description: memory.description,
    sourceLocale: memory.sourceLocale ?? "",
    targetLocales: memory.targetLocales,
  });
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [sourceLocale, setSourceLocale] = useState(initial.sourceLocale);
  const [targetLocales, setTargetLocales] = useState(initial.targetLocales);
  const [submitted, setSubmitted] = useState(false);

  const nameChanged = name.trim() !== initial.name;
  const descriptionChanged = description.trim() !== initial.description.trim();
  // With entries the language is fixed, also when they came while the dialog was open.
  const sourceLocaleChanged =
    memory.sourceLocales.length === 0 && sourceLocale !== initial.sourceLocale;
  const targetLocalesChanged =
    targetLocales.toSorted().join() !== initial.targetLocales.toSorted().join();
  const tooLong = (max: number) => intl.formatMessage(messages.nameTooLong, { max });
  const nameError = !name.trim()
    ? intl.formatMessage(messages.nameRequired)
    : name.trim().length > MEMORY_NAME_MAX_LENGTH
      ? tooLong(MEMORY_NAME_MAX_LENGTH)
      : undefined;
  const descriptionError =
    descriptionChanged && description.trim().length > MEMORY_DESCRIPTION_MAX_LENGTH
      ? tooLong(MEMORY_DESCRIPTION_MAX_LENGTH)
      : undefined;

  function submit() {
    setSubmitted(true);
    if (isSaving || nameError || descriptionError) return;
    if (!nameChanged && !descriptionChanged && !sourceLocaleChanged && !targetLocalesChanged) {
      onCancel();
      return;
    }
    // Only what changed, so someone else's edit to another field stays.
    onSave(memory.id, {
      ...(nameChanged ? { name: name.trim() } : {}),
      ...(descriptionChanged ? { description: description.trim() } : {}),
      ...(sourceLocaleChanged ? { sourceLocale } : {}),
      ...(targetLocalesChanged ? { targetLocales } : {}),
    });
  }

  const sourceLabel = intl.formatMessage(messages.sourceLocaleLabel);
  const targetLabel = intl.formatMessage(messages.targetLocalesLabel);
  const fixedSources = [
    ...new Set([...(memory.sourceLocale ? [memory.sourceLocale] : []), ...memory.sourceLocales]),
  ];
  const isSourceFixed = memory.sourceLocales.length > 0;

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={
        error && !isSaving ? (
          <FailureNotice title={intl.formatMessage(messages.saveFailed)} reason={error} />
        ) : null
      }
      note={
        <FormattedMessage
          {...messages.characterCount}
          values={{ current: description.trim().length, max: MEMORY_DESCRIPTION_MAX_LENGTH }}
        />
      }
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      onSubmit={submit}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.nameLabel)}
        value={name}
        disabled={isSaving}
        error={submitted ? nameError : undefined}
        onValueChange={setName}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={description}
        disabled={isSaving}
        error={descriptionError}
        onValueChange={setDescription}
      />
      <OptionRow
        label={sourceLabel}
        help={
          <FormattedMessage
            {...(!isSourceFixed
              ? messages.sourceLocaleHint
              : fixedSources.length === 1
                ? messages.sourceLocaleFixed
                : messages.sourceLocalesFixed)}
          />
        }
      >
        {isSourceFixed ? (
          <Box paddingX="1u" paddingY="0.5u">
            <LanguageList locales={fixedSources} />
          </Box>
        ) : (
          <LocaleMenu
            showCaret
            name={sourceLabel}
            placeholder={intl.formatMessage(messages.sourceLocalePlaceholder)}
            icon={<GlobeIcon />}
            value={sourceLocale || null}
            locales={COMMON_LOCALES}
            allowOther
            disabled={isSaving}
            onValueChange={(locale) => {
              setSourceLocale(locale);
              setTargetLocales(targetLocales.filter((target) => target !== locale));
            }}
          />
        )}
      </OptionRow>
      <OptionRow label={targetLabel} help={<FormattedMessage {...messages.targetLocalesHint} />}>
        <LocalesMenu
          showCaret
          name={targetLabel}
          placeholder={intl.formatMessage(messages.targetLocalesPlaceholder)}
          value={targetLocales}
          sourceLocale={sourceLocale}
          disabled={isSaving}
          onValueChange={setTargetLocales}
        />
      </OptionRow>
    </FormDialog>
  );
}
