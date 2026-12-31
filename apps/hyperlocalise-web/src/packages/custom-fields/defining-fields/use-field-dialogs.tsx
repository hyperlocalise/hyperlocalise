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
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";

import type {
  CustomField,
  CustomFieldDraft,
  CustomFieldTarget,
  CustomFieldUsage,
} from "./custom-field";
import { definingFieldsMessages as messages } from "./defining-fields.messages";
import { DeleteFieldDialog } from "./delete-field-dialog";
import { FieldDialog } from "./field-dialog";

/** What the dialogs ask the app to do. The message of an error is the reason to show. */
export type CustomFieldActions = {
  /** Adds a field, or changes `field`. Done once the fields are up to date. */
  save: (draft: CustomFieldDraft, field: CustomField | null) => Promise<CustomField>;
  remove: (field: CustomField) => Promise<void>;
  loadUsage: (field: CustomField) => Promise<CustomFieldUsage>;
};

/** The dialogs to add, change and delete a field, for the settings page and for a list's columns. */
export function useFieldDialogs({
  fields,
  usedOn,
  actions,
  onSaved,
  onRemoved,
}: {
  /** Every field of the workspace, because names must differ. */
  fields: readonly CustomField[];
  /** Where a new field starts out being used. */
  usedOn: readonly CustomFieldTarget[];
  actions: CustomFieldActions;
  onSaved?: (field: CustomField, isNew: boolean) => void;
  onRemoved?: (field: CustomField) => void;
}) {
  const intl = useIntl();
  const [edited, setEdited] = useState<CustomField | null>(null);
  const [open, setOpen] = useState(false);
  const [deleted, setDeleted] = useState<CustomField | null>(null);
  const [counted, setCounted] = useState<{ fieldId: string; usage: CustomFieldUsage } | null>(null);
  const saveFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();

  const save = useAction({
    onStart: saveFailure.clear,
    run: ({ draft, field }: { draft: CustomFieldDraft; field: CustomField | null }) =>
      actions.save(draft, field),
    onDone: (saved, { field }) => {
      setOpen(false);
      onSaved?.(saved, field === null);
    },
    onFail: (_input, error) => saveFailure.show(intl.formatMessage(messages.saveFailed), error),
  });
  const remove = useAction({
    onStart: deleteFailure.clear,
    run: actions.remove,
    onDone: (_result, field) => {
      setDeleted(null);
      onRemoved?.(field);
    },
    onFail: (_input, error) => deleteFailure.show(intl.formatMessage(messages.deleteFailed), error),
  });

  const show = (field: CustomField | null) => {
    saveFailure.clear();
    setEdited(field);
    setOpen(true);
  };

  return {
    add: () => show(null),
    edit: (field: CustomField) => show(field),
    askToDelete: (field: CustomField) => {
      deleteFailure.clear();
      setDeleted(field);
      // Without the count, the question is still right.
      actions.loadUsage(field).then(
        (usage) => setCounted({ fieldId: field.id, usage }),
        () => {},
      );
    },
    /** Render it once, anywhere on the page. */
    element: (
      <>
        <FieldDialog
          open={open}
          field={edited}
          usedOn={usedOn}
          otherNames={fields.filter((field) => field.id !== edited?.id).map((field) => field.name)}
          isSaving={save.isPending}
          failure={saveFailure.notice}
          onOpenChange={setOpen}
          onSubmit={(draft) => save.start({ draft, field: edited })}
        />
        <DeleteFieldDialog
          field={deleted}
          usage={counted && counted.fieldId === deleted?.id ? counted.usage : null}
          isDeleting={remove.isPending}
          failure={deleteFailure.notice}
          onClose={() => setDeleted(null)}
          onConfirm={remove.start}
        />
      </>
    ),
  };
}
