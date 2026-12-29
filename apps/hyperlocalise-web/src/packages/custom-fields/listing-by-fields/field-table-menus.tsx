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
import {
  ViewToolbarDisplayMenu,
  ViewToolbarIconButton,
  type ViewToolbarDisplayMenuProps,
} from "@/components/ui/view-toolbar";
import { PlusIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { TableColumnsMenu } from "@/components/ui/table-columns-menu";

import { fieldTableColumns, type FieldTableColumn } from "./field-table-columns";
import type { FieldTableData, FieldTableRow } from "./field-table-view";
import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

const NO_GROUP = "none";

/** What to group the list by, which columns to show and the row size, among a `ListToolbar`'s controls. */
export function FieldTableMenus<T extends FieldTableRow, TLayout extends string = string>({
  columns,
  layouts,
  data: { fields, view, table, onViewChange, columnActions },
}: {
  /** The same as those of the `FieldTable`. */
  columns: readonly FieldTableColumn<T>[];
  /** The list's other layouts, such as rows and a board, for the same menu as the groups. */
  layouts?: Pick<ViewToolbarDisplayMenuProps<TLayout>, "layouts" | "layout" | "onLayoutChange">;
  data: Pick<FieldTableData, "fields" | "view" | "table" | "onViewChange" | "columnActions">;
}) {
  const intl = useIntl();
  const groupable = fields.filter((field) => field.type === "single_select");
  const group = groupable.find((field) => field.id === view.groupFieldId);
  return (
    <>
      {groupable.length > 0 || layouts ? (
        <ViewToolbarDisplayMenu<TLayout>
          {...layouts}
          groupOptions={
            groupable.length > 0
              ? [
                  { value: NO_GROUP, label: intl.formatMessage(messages.noGroup) },
                  ...groupable.map(({ id, name }) => ({ value: id, label: name })),
                ]
              : undefined
          }
          groupBy={group?.id ?? NO_GROUP}
          onGroupByChange={(value) =>
            onViewChange({ groupFieldId: value === NO_GROUP ? null : value })
          }
          active={group !== undefined}
        />
      ) : null}
      <TableColumnsMenu columns={fieldTableColumns(columns, fields)} table={table} />
      {columnActions ? (
        <ViewToolbarIconButton
          label={intl.formatMessage(messages.addField)}
          onClick={columnActions.onAdd}
        >
          <PlusIcon aria-hidden />
        </ViewToolbarIconButton>
      ) : null}
    </>
  );
}
