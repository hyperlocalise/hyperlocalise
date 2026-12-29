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
import { ArrowCounterClockwiseIcon, ColumnsIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { PropertyPill } from "./property-menu";
import { tableColumnName, type TableControlledColumn } from "./table-column-head";
import { isColumnShown, orderColumns, showColumn } from "./table-column-layout";
import { tableColumnsMessages as messages } from "./table-columns.messages";
import type { TableLayoutState } from "./use-table-layout";
import { ViewToolbarIconButton } from "./view-toolbar";

/** Row size, which columns to show, and the way back, above a list whose columns people can change. */
export function TableColumnsMenu({
  columns,
  table: { layout, onLayoutChange, rowSize, onRowSizeChange, isChanged, onReset },
  look = "filter",
}: {
  columns: readonly TableControlledColumn[];
  table: TableLayoutState;
  /** What it stands beside: filters, or a `PropertyMenu`. */
  look?: "filter" | "property";
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          look === "property" ? (
            <PropertyPill icon={<ColumnsIcon />} />
          ) : (
            <ViewToolbarIconButton label={intl.formatMessage(messages.columns)} />
          )
        }
      >
        {look === "property" ? (
          <FormattedMessage {...messages.columns} />
        ) : (
          <ColumnsIcon aria-hidden />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width="sm">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.rowSize} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={rowSize}
            onValueChange={(value) =>
              onRowSizeChange(value === "comfortable" ? "comfortable" : "compact")
            }
          >
            <DropdownMenuRadioItem value="compact">
              <FormattedMessage {...messages.compact} />
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="comfortable">
              <FormattedMessage {...messages.comfortable} />
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.columns} />
          </DropdownMenuLabel>
          {orderColumns(columns, layout.order)
            .filter((column) => !column.primary && !column.actions && !column.onHide)
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={isColumnShown(column, layout)}
                onCheckedChange={(isShown) => onLayoutChange(showColumn(column, layout, isShown))}
              >
                {column.icon}
                {tableColumnName(column)}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuGroup>
        {isChanged ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onReset}>
              <ArrowCounterClockwiseIcon />
              <FormattedMessage {...messages.reset} />
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
