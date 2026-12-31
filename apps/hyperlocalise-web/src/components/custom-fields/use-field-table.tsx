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
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { useTableLayout } from "@/components/ui/use-table-layout";
import {
  readBrowserLocalStorageItem,
  removeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import {
  fieldsUsedOn,
  type CustomField,
  type CustomFieldTarget,
  type CustomFieldValue,
} from "@/packages/custom-fields/defining-fields/custom-field";
import { useFieldDialogs } from "@/packages/custom-fields/defining-fields/use-field-dialogs";
import {
  readHiddenFieldIds,
  type FieldTableData,
  type FieldTableView,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { customFieldsMessages as messages } from "./custom-fields.messages";
import { useCustomFields } from "./use-custom-fields";
import { useSetCustomFieldValues } from "./use-set-custom-field-values";

/** Where the hidden columns were before `useTableLayout` kept them. */
const hiddenFieldsKey = (target: CustomFieldTarget) => `hidden-custom-fields:${target}:v1`;

export type FieldTableSource = FieldTableData & {
  /** False while no field is used on the list and the person can't add one. */
  isUseful: boolean;
  /** Gives several rows the same value. Fails with the reason to show. */
  setMany: (ids: readonly string[], field: CustomField, value: CustomFieldValue) => Promise<void>;
  /** The dialogs, and what failed, to render above the table. */
  notice: ReactNode;
  dialogs: ReactNode;
};

/** What a list of jobs or projects needs to show, fill in and set up its field columns. */
export function useFieldTable({
  organizationSlug,
  target,
  view,
  onViewChange,
}: {
  organizationSlug: string;
  target: CustomFieldTarget;
  /** Kept with the list's filters. The columns are kept in the browser. */
  view: FieldTableView;
  onViewChange: (change: Partial<FieldTableView>) => void;
}): FieldTableSource & { customFields: ReturnType<typeof useCustomFields> } {
  const intl = useIntl();
  const customFields = useCustomFields(organizationSlug);
  const { fields: allFields, canManage, actions } = customFields;
  const fields = useMemo(() => fieldsUsedOn(allFields, target), [allFields, target]);
  const setValues = useSetCustomFieldValues(organizationSlug, target);
  const failure = useFailureNotice();
  const [addedFieldId, setAddedFieldId] = useState<string>();
  const dialogs = useFieldDialogs({
    fields: allFields,
    usedOn: [target],
    actions,
    onSaved: (saved, isNew) => {
      if (isNew) setAddedFieldId(saved.id);
    },
  });
  const table = useTableLayout(`${target}s`);
  const { layout, onLayoutChange } = table;
  useEffect(() => {
    const hidden = readHiddenFieldIds(readBrowserLocalStorageItem(hiddenFieldsKey(target)));
    if (hidden.length === 0) return;
    onLayoutChange({ hidden: [...new Set([...layout.hidden, ...hidden])] });
    removeBrowserLocalStorageItem(hiddenFieldsKey(target));
  }, [target, layout.hidden, onLayoutChange]);

  const save = (field: CustomField, run: () => Promise<unknown>) => {
    failure.clear();
    run().catch((error: unknown) =>
      failure.show(intl.formatMessage(messages.saveFailed, { name: field.name }), error, {
        label: intl.formatMessage(operationProgressMessages.retryFailed),
        onClick: () => save(field, run),
      }),
    );
  };

  return {
    customFields,
    fields,
    isUseful: fields.length > 0 || (canManage && customFields.query.isSuccess),
    view,
    table,
    addedFieldId,
    onViewChange,
    onChange: ({ id }, field, value) => save(field, () => setValues([id], { [field.id]: value })),
    onAddOption: canManage
      ? ({ id, values }, field, name) =>
          save(field, async () => {
            const option = await actions.addOption(field, name);
            const held = values[field.id];
            await setValues([id], {
              [field.id]:
                field.type === "multi_select"
                  ? [...(Array.isArray(held) ? held : []), option.id]
                  : option.id,
            });
          })
      : undefined,
    columnActions: canManage
      ? { onAdd: dialogs.add, onEdit: dialogs.edit, onDelete: dialogs.askToDelete }
      : undefined,
    setMany: (ids, field, value) => setValues(ids, { [field.id]: value }),
    notice: failure.notice,
    dialogs: dialogs.element,
  };
}
