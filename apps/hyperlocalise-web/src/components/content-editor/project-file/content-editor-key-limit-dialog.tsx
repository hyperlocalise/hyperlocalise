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
import { useEffect, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { ContentEditorBulkProgressListener } from "@/components/content-editor/shared/dependencies";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { OperationProgress } from "@/components/ui/operation-progress";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { parseMaxLengthDraft } from "@/packages/content-editor/changing-strings/length-limit";
import { lengthLimitMessages } from "@/packages/content-editor/changing-strings/length-limit.messages";

import { contentEditorKeyLimitDialogMessages as messages } from "./content-editor-key-limit-dialog.messages";

/** Sets one character limit on all the ticked strings, or removes it. */
export function ContentEditorKeyLimitDialog({
  open,
  onOpenChange,
  stringCount,
  sharedLimit,
  canRemove,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stringCount: number;
  /** The limit all of the strings have now, which the field starts with. */
  sharedLimit: number | null;
  /** Whether any of the strings may have a limit, so that an empty field has something to remove. */
  canRemove: boolean;
  /** `null` removes the limit. */
  onSave: (
    maxLength: number | null,
    onProgress: ContentEditorBulkProgressListener,
  ) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { clear: clearFailure } = failure;
  const [draft, setDraft] = useState("");
  /** The number is checked on save, not while people are still typing it. */
  const [isChecked, setIsChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  /** Set while the strings take more than one request. */
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(sharedLimit === null ? "" : String(sharedLimit));
      setIsChecked(false);
      clearFailure();
    }
  }, [open, sharedLimit, clearFailure]);

  const isEmpty = draft.trim() === "";
  const limit = parseMaxLengthDraft(draft);
  const isInvalid = !isEmpty && limit === null;

  async function save() {
    failure.clear();
    if (isInvalid) {
      setIsChecked(true);
      return;
    }
    setIsSaving(true);
    try {
      await onSave(limit, (completed, total) => setProgress({ completed, total }));
      onOpenChange(false);
    } catch (saveError) {
      failure.show(intl.formatMessage(messages.saveFailed), saveError);
    } finally {
      setIsSaving(false);
      setProgress(null);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !isSaving) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} values={{ count: stringCount }} />}
      description={
        <FormattedMessage
          {...(canRemove ? messages.description : messages.descriptionWithoutLimit)}
        />
      }
      showDescription
      failure={failure.notice}
      progress={
        progress ? (
          <OperationProgress label={<FormattedMessage {...messages.saving} />} {...progress} />
        ) : null
      }
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={
        <FormattedMessage {...(isEmpty && canRemove ? messages.remove : messages.save)} />
      }
      pending={isSaving}
      onSubmit={() => void save()}
    >
      <OptionRow
        label={<FormattedMessage {...messages.label} />}
        error={
          isChecked && isInvalid
            ? intl.formatMessage(lengthLimitMessages.maxLengthInvalid)
            : undefined
        }
      >
        <OptionInput
          label={intl.formatMessage(messages.label)}
          value={draft}
          required={canRemove ? undefined : intl.formatMessage(messages.limitRequired)}
          autoFocus
          inputMode="numeric"
          placeholder={intl.formatMessage(lengthLimitMessages.maxLengthInputPlaceholder)}
          disabled={isSaving}
          invalid={isChecked && isInvalid}
          onValueChange={(value) => {
            setDraft(value);
            setIsChecked(false);
          }}
        />
      </OptionRow>
    </FormDialog>
  );
}
