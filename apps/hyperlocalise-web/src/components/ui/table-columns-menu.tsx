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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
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
import { orderColumns } from "./table-column-layout";
import { tableColumnsMessages as messages } from "./table-columns.messages";
import type { TableLayoutState } from "./use-table-layout";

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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          look === "property" ? (
            <PropertyPill icon={<ColumnsIcon />} />
          ) : (
            <Button type="button" variant="quiet" size="compact" shape="pill" />
          )
        }
      >
        {look === "property" ? null : <ColumnsIcon data-icon="inline-start" />}
        <FormattedMessage {...messages.columns} />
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
                checked={!layout.hidden.includes(column.id)}
                onCheckedChange={(shown) =>
                  onLayoutChange({
                    hidden: shown
                      ? layout.hidden.filter((id) => id !== column.id)
                      : [...layout.hidden, column.id],
                  })
                }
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
