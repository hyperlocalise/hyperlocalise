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
import { PencilSimpleIcon, PlusIcon, RowsIcon, TrashIcon } from "@phosphor-icons/react";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RowMenu, RowMenuButton, type RowMenuContent } from "@/components/ui/row-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import {
  TableColumnHead,
  TableColumnWidths,
  useTableColumnControls,
} from "@/components/ui/table-column-head";
import { tableColumnWidths } from "@/components/ui/table-column-layout";
import { Text } from "@/components/ui/typography";
import { TableRowSizeProvider } from "@/components/ui/use-table-layout";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot } from "@/packages/custom-fields/defining-fields/field-type";
import { FieldControl } from "@/packages/custom-fields/filling-in-fields/field-control";

import { groupByField } from "./field-list";
import {
  fieldTableColumns,
  type FieldTableColumn,
  type FieldTableShownColumn,
} from "./field-table-columns";
import type {
  FieldColumnActions,
  FieldTableData,
  FieldTableRow,
  FieldTableView,
} from "./field-table-view";
import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

/** Jobs or projects with a column for each field, which people fill in down the list. */
export function FieldTable<T extends FieldTableRow>({
  label,
  nameLabel,
  nameSortable = false,
  rows,
  columns,
  data: { fields, view, table, addedFieldId, onViewChange, onChange, onAddOption, columnActions },
  renderName,
  rowMenu,
  selection,
  highlightedIds,
  isLoading = false,
  emptyLabel,
}: {
  /** Names the table, such as "Jobs". */
  label: string;
  nameLabel: string;
  /** The page can sort by the name: `view.sort` then has the ID `name`. */
  nameSortable?: boolean;
  /** Already filtered and sorted. */
  rows: readonly T[];
  columns: readonly FieldTableColumn<T>[];
  data: FieldTableData;
  /** A `RowName` with its link. */
  renderName: (row: T) => ReactNode;
  /** The menu of a row, for a right-click and for the button at the end of the row. */
  rowMenu: (row: T) => RowMenuContent;
  selection?: {
    isSelected: (id: string) => boolean;
    count: number;
    onSetMany: (ids: readonly string[], selected: boolean) => void;
  };
  /** Rows just made here, which flash once. */
  highlightedIds?: ReadonlySet<string>;
  isLoading?: boolean;
  /** Said when no row is left by the search and the filters. */
  emptyLabel: ReactNode;
}) {
  const intl = useIntl();
  const group = fields.find(
    (field) => field.id === view.groupFieldId && field.type === "single_select",
  );
  const groups = group ? groupByField(rows, group) : [{ option: null, rows }];
  const ids = groups.flatMap((entry) => entry.rows.map((row) => row.id));
  const select = useRangeSelection({
    ids,
    selectedCount: selection?.count ?? 0,
    onSelect: (picked, on) => selection?.onSetMany(picked, on),
  });

  const controls = useTableColumnControls<FieldTableShownColumn<T>>({
    columns: [
      { id: "name", label: nameLabel, primary: true, width: "fill", sortable: nameSortable },
      ...fieldTableColumns(columns, fields),
      { id: "actions", label: "", actions: true, width: "icon", sortable: false },
    ],
    layout: table.layout,
    onLayoutChange: table.onLayoutChange,
    sort: view.sort && { columnId: view.sort.fieldId, descending: view.sort.descending },
    onSortChange: (sort) =>
      onViewChange({ sort: sort && { fieldId: sort.columnId, descending: sort.descending } }),
  });
  const { shown } = controls;
  const widths = tableColumnWidths(shown, table.layout.widths, {
    hasCheckbox: selection !== undefined,
  });

  // A new column is often past the edge, so the table moves to it. It stays where it is when a field
  // that somebody else added arrives, or when people come back to the table.
  const scroller = useRef<HTMLDivElement>(null);
  const movedTo = useRef(addedFieldId);
  const added = fields.some((field) => field.id === addedFieldId) ? addedFieldId : undefined;
  useEffect(() => {
    if (!added || movedTo.current === added) return;
    movedTo.current = added;
    const head = scroller.current?.querySelector(`th[data-column="${CSS.escape(added)}"]`);
    // With the one after it, because the edge fades while there is more to see.
    (head?.nextElementSibling ?? head)?.scrollIntoView({
      inline: "end",
      block: "nearest",
      behavior: preferredScrollBehavior(),
    });
  }, [added]);

  const span = shown.length + (selection ? 1 : 0);

  return (
    <TableRowSizeProvider value={table.rowSize}>
      <Box ref={controls.root}>
        <Table
          aria-label={label}
          layout="fixed"
          density={table.rowSize === "compact" ? "one-line" : "two-lines"}
          minWidth={{ rem: widths.total }}
          stickyFirstColumn={selection ? "after-checkbox" : true}
          stickyOn="all"
          scrollRef={scroller}
          frame="card"
          rowHover
          busy={isLoading}
        >
          <TableColumnWidths widths={widths} hasCheckbox={selection !== undefined} />
          <TableHeader background="muted">
            <TableRow>
              {selection ? (
                <TableHead alignY="middle">
                  <Checkbox
                    aria-label={intl.formatMessage(messages.selectAll)}
                    checked={
                      selection.count === 0
                        ? false
                        : selection.count >= rows.length
                          ? true
                          : "indeterminate"
                    }
                    onCheckedChange={(on) => selection.onSetMany(ids, on === true)}
                  />
                </TableHead>
              ) : null}
              {shown.map((column) =>
                column.actions ? (
                  <TableHead key={column.id} alignY="middle">
                    {columnActions ? (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="quiet"
                        aria-label={intl.formatMessage(messages.addField)}
                        onClick={columnActions.onAdd}
                      >
                        <PlusIcon />
                      </Button>
                    ) : (
                      <VisuallyHidden>
                        <FormattedMessage {...messages.rowActions} />
                      </VisuallyHidden>
                    )}
                  </TableHead>
                ) : (
                  <TableColumnHead
                    key={column.id}
                    column={column}
                    controls={controls}
                    sortable={column.sortable}
                    menuItems={
                      column.field && (columnActions || column.field.type === "single_select") ? (
                        <FieldMenuItems
                          field={column.field}
                          view={view}
                          onViewChange={onViewChange}
                          actions={columnActions}
                        />
                      ) : null
                    }
                  />
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? <TableLoadingRows columns={span} rows={5} /> : null}
            {isLoading
              ? null
              : groups.map((entry) => (
                  <Fragment key={entry.option?.id ?? "none"}>
                    {group ? (
                      <TableGroupRow colSpan={span} count={intl.formatNumber(entry.rows.length)}>
                        {entry.option ? (
                          <Row
                            tagName="span"
                            spacing="1u"
                            alignY="center"
                            width="auto"
                            minWidth="0"
                          >
                            <FieldOptionDot field={group} optionId={entry.option.id} />
                            <Text tagName="span" size="inherit" lineClamp={1} dir="auto" lang="">
                              {entry.option.value}
                            </Text>
                          </Row>
                        ) : (
                          <FormattedMessage
                            {...messages.noGroupValue}
                            values={{ name: group.name }}
                          />
                        )}
                      </TableGroupRow>
                    ) : null}
                    {entry.rows.map((row) => (
                      <RowMenu key={row.id} {...rowMenu(row)}>
                        <TableRow
                          selected={selection?.isSelected(row.id)}
                          flash={highlightedIds?.has(row.id)}
                        >
                          {selection ? (
                            <TableCell>
                              <Checkbox
                                aria-label={intl.formatMessage(messages.selectNamed, {
                                  name: row.name,
                                })}
                                checked={selection.isSelected(row.id)}
                                onCheckedChange={(on, { shiftKey }) =>
                                  select(row.id, on === true, shiftKey)
                                }
                              />
                            </TableCell>
                          ) : null}
                          {shown.map((column) =>
                            column.primary ? (
                              <TableRowHeader key={column.id}>
                                <Box data-column-content={column.id} minWidth="0">
                                  {renderName(row)}
                                </Box>
                              </TableRowHeader>
                            ) : (
                              <TableCell
                                key={column.id}
                                numeric={column.numeric}
                                holdsPill={column.field !== undefined}
                              >
                                {column.field ? (
                                  <FieldCell
                                    row={row}
                                    field={column.field}
                                    onChange={onChange}
                                    onAddOption={onAddOption}
                                  />
                                ) : column.render ? (
                                  <Box data-column-content={column.id} minWidth="0">
                                    {column.render(row)}
                                  </Box>
                                ) : column.actions ? (
                                  <RowMenuButton />
                                ) : null}
                              </TableCell>
                            ),
                          )}
                        </TableRow>
                      </RowMenu>
                    ))}
                  </Fragment>
                ))}
            {!isLoading && rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={span}>
                  <Text tagName="div" size="small" tone="subtle">
                    {emptyLabel}
                  </Text>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        <VisuallyHidden aria-live="polite">{controls.announcement}</VisuallyHidden>
      </Box>
    </TableRowSizeProvider>
  );
}

function FieldCell({
  row,
  field,
  onChange,
  onAddOption,
}: { row: FieldTableRow; field: CustomField } & Pick<FieldTableData, "onChange" | "onAddOption">) {
  const isNumber = field.type === "number";
  return (
    <Box
      data-column-content={field.id}
      display="flex"
      alignY="center"
      alignX={isNumber ? "end" : "start"}
      minWidth="0"
      // As far from the edge of the cell as a value that can be changed.
      paddingX={row.editable ? "0" : "1u"}
    >
      <FieldControl
        field={field}
        value={row.values[field.id]}
        editable={row.editable}
        onChange={(value) => onChange(row, field, value)}
        onAddOption={onAddOption ? (name) => onAddOption(row, field, name) : undefined}
      />
    </Box>
  );
}

/** What else people can do with the column of a field, in the menu of its heading. */
function FieldMenuItems({
  field,
  view,
  onViewChange,
  actions,
}: {
  field: CustomField;
  view: FieldTableView;
  onViewChange: (change: Partial<FieldTableView>) => void;
  actions?: FieldColumnActions;
}) {
  const grouped = view.groupFieldId === field.id;
  return (
    <>
      {field.type === "single_select" ? (
        <DropdownMenuItem onClick={() => onViewChange({ groupFieldId: grouped ? null : field.id })}>
          <RowsIcon />
          <FormattedMessage {...(grouped ? messages.stopGrouping : messages.groupByThis)} />
        </DropdownMenuItem>
      ) : null}
      {actions ? (
        <>
          <DropdownMenuItem onClick={() => actions.onEdit(field)}>
            <PencilSimpleIcon />
            <FormattedMessage {...messages.editField} />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => actions.onDelete(field)}>
            <TrashIcon />
            <FormattedMessage {...messages.deleteField} />
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}
