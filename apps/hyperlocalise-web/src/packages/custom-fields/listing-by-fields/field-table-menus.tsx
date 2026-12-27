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
import { PlusIcon, RowsIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { PropertyMenu } from "@/components/ui/property-menu";
import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import { fieldTypes } from "@/packages/custom-fields/defining-fields/field-type";

import type { FieldTableData } from "./field-table-view";
import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

/** What to group the list by and which fields to show, above a `FieldTable`. */
export function FieldTableMenus({
  data: { fields, view, onViewChange, columnActions },
}: {
  data: Pick<FieldTableData, "fields" | "view" | "onViewChange" | "columnActions">;
}) {
  const intl = useIntl();
  const groupable = fields.filter((field) => field.type === "single_select");
  const group = groupable.find((field) => field.id === view.groupFieldId);
  const option = (field: CustomField) => {
    const FieldIcon = fieldTypes[field.type].icon;
    return { value: field.id, label: field.name, icon: <FieldIcon /> };
  };
  return (
    <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      {groupable.length > 0 ? (
        <PropertyMenu
          name={intl.formatMessage(messages.group)}
          value={
            group
              ? intl.formatMessage(messages.groupedBy, { name: group.name })
              : intl.formatMessage(messages.group)
          }
          icon={<RowsIcon />}
          searchPlaceholder={intl.formatMessage(messages.groupSearch)}
          onClear={group ? () => onViewChange({ groupFieldId: null }) : undefined}
          groups={[
            {
              id: "fields",
              options: groupable.map((field) => ({
                ...option(field),
                checked: field.id === group?.id,
                onSelect: () => onViewChange({ groupFieldId: field.id }),
              })),
            },
          ]}
        />
      ) : null}
      {fields.length > 0 ? (
        <PropertyMenu
          name={intl.formatMessage(messages.columns)}
          value={intl.formatMessage(messages.columns)}
          icon={<SlidersHorizontalIcon />}
          searchPlaceholder={intl.formatMessage(messages.columnsSearch)}
          multiple
          groups={[
            {
              id: "fields",
              options: fields.map((field) => {
                const hidden = view.hiddenFieldIds.includes(field.id);
                return {
                  ...option(field),
                  checked: !hidden,
                  onSelect: () =>
                    onViewChange({
                      hiddenFieldIds: hidden
                        ? view.hiddenFieldIds.filter((id) => id !== field.id)
                        : [...view.hiddenFieldIds, field.id],
                    }),
                };
              }),
            },
          ]}
        />
      ) : null}
      {columnActions ? (
        <Button type="button" size="sm" variant="outline" onClick={columnActions.onAdd}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addField} />
        </Button>
      ) : null}
    </Row>
  );
}
