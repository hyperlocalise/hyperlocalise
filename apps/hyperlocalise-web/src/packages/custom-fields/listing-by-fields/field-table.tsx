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
  ArrowDownIcon,
  ArrowUpIcon,
  CaretDownIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  PlusIcon,
  RowsIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
  type TableColumnWidth,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useRangeSelection } from "@/hooks/use-range-selection";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";
import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldOptionDot, fieldTypes } from "@/packages/custom-fields/defining-fields/field-type";
import { FieldControl } from "@/packages/custom-fields/filling-in-fields/field-control";

import { groupByField } from "./field-list";
import type {
  FieldColumnActions,
  FieldTableData,
  FieldTableRow,
  FieldTableView,
} from "./field-table-view";
import { listingByFieldsMessages as messages } from "./listing-by-fields.messages";

/** A column that is not one of the workspace's own fields. */
export type FieldTableColumn<T extends FieldTableRow> = {
  id: string;
  heading: ReactNode;
  width: TableColumnWidth;
  render: (row: T) => ReactNode;
};

/** How wide the table must be, in rem: the names, and each other column (`medium`). */
const NAME_WIDTH = 20;
const COLUMN_WIDTH = 12;

/** Jobs or projects with a column for each field, which people fill in down the list. */
export function FieldTable<T extends FieldTableRow>({
  label,
  nameHeading,
  rows,
  columns,
  data: { fields, view, addedFieldId, onViewChange, onChange, onAddOption, columnActions },
  renderName,
  selection,
  highlightedIds,
  isLoading = false,
  emptyLabel,
}: {
  /** Names the table, such as "Jobs". */
  label: string;
  nameHeading: ReactNode;
  /** Already filtered and sorted. */
  rows: readonly T[];
  columns: readonly FieldTableColumn<T>[];
  data: FieldTableData;
  /** The name with its link, and a second line. */
  renderName: (row: T) => ReactNode;
  selection?: {
    isSelected: (id: string) => boolean;
    count: number;
    onSetMany: (ids: readonly string[], selected: boolean) => void;
  };
  /** Rows just made here, which flash once. */
  highlightedIds?: ReadonlySet<string>;
  isLoading?: boolean;
  /** Said when no row is left by the search and the filters. */
  emptyLabel: string;
}) {
  const intl = useIntl();
  const shown = fields.filter((field) => !view.hiddenFieldIds.includes(field.id));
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

  // A new column goes last, often past the edge, so the table moves to it. It stays where it is when
  // a field that somebody else added arrives, or when people come back to the table.
  const scroller = useRef<HTMLDivElement>(null);
  const movedTo = useRef(addedFieldId);
  const added = fields.some((field) => field.id === addedFieldId) ? addedFieldId : undefined;
  useEffect(() => {
    if (!added || movedTo.current === added) return;
    movedTo.current = added;
    scroller.current
      ?.querySelector("thead th:last-child")
      ?.scrollIntoView({ inline: "end", block: "nearest", behavior: preferredScrollBehavior() });
  }, [added]);

  const span = 1 + columns.length + shown.length + (selection ? 1 : 0) + (columnActions ? 1 : 0);

  return (
    <Table
      aria-label={label}
      layout="fixed"
      minWidth={{ rem: NAME_WIDTH + (columns.length + shown.length) * COLUMN_WIDTH }}
      stickyFirstColumn={selection ? "after-checkbox" : true}
      stickyOn="all"
      scrollRef={scroller}
      frame="card"
      rowHover
      busy={isLoading}
    >
      <TableHeader background="muted">
        <TableRow>
          {selection ? (
            <TableHead width="icon" alignY="middle">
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
          <TableHead alignY="middle">{nameHeading}</TableHead>
          {columns.map((column) => (
            <TableHead key={column.id} width={column.width} alignY="middle">
              {column.heading}
            </TableHead>
          ))}
          {shown.map((field) => (
            <FieldHead
              key={field.id}
              field={field}
              view={view}
              onViewChange={onViewChange}
              actions={columnActions}
            />
          ))}
          {columnActions ? (
            <TableHead width="icon" alignY="middle">
              <Button
                type="button"
                size="icon-xs"
                variant="quiet"
                aria-label={intl.formatMessage(messages.addField)}
                onClick={columnActions.onAdd}
              >
                <PlusIcon />
              </Button>
            </TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading
          ? Array.from({ length: 5 }, (_, index) => (
              <TableRow key={index} aria-hidden>
                <TableCell colSpan={span}>
                  <Skeleton height={8} width="full" />
                </TableCell>
              </TableRow>
            ))
          : groups.map((entry) => (
              <Fragment key={entry.option?.id ?? "none"}>
                {group ? (
                  <TableGroupRow colSpan={span} count={intl.formatNumber(entry.rows.length)}>
                    {entry.option ? (
                      <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
                        <FieldOptionDot field={group} optionId={entry.option.id} />
                        <Text tagName="span" size="inherit" lineClamp={1} dir="auto" lang="">
                          {entry.option.value}
                        </Text>
                      </Row>
                    ) : (
                      <FormattedMessage {...messages.noGroupValue} values={{ name: group.name }} />
                    )}
                  </TableGroupRow>
                ) : null}
                {entry.rows.map((row) => (
                  <TableRow
                    key={row.id}
                    selected={selection?.isSelected(row.id)}
                    flash={highlightedIds?.has(row.id)}
                  >
                    {selection ? (
                      <TableCell width="icon">
                        <Checkbox
                          aria-label={intl.formatMessage(messages.selectNamed, { name: row.name })}
                          checked={selection.isSelected(row.id)}
                          onCheckedChange={(on, { shiftKey }) =>
                            select(row.id, on === true, shiftKey)
                          }
                        />
                      </TableCell>
                    ) : null}
                    <TableRowHeader overflow="anywhere">{renderName(row)}</TableRowHeader>
                    {columns.map((column) => (
                      <TableCell key={column.id}>{column.render(row)}</TableCell>
                    ))}
                    {shown.map((field) => (
                      <TableCell key={field.id} align={field.type === "number" ? "end" : "start"}>
                        <Box
                          display="flex"
                          alignY="center"
                          alignX={field.type === "number" ? "end" : "start"}
                          minWidth="0"
                          // As far from the edge of the cell as a value that can be changed.
                          paddingX={row.editable ? "0" : "1u"}
                          textNumeric={field.type === "number" ? "tabular" : undefined}
                        >
                          <FieldControl
                            field={field}
                            value={row.values[field.id]}
                            editable={row.editable}
                            onChange={(value) => onChange(row, field, value)}
                            onAddOption={
                              onAddOption ? (name) => onAddOption(row, field, name) : undefined
                            }
                          />
                        </Box>
                      </TableCell>
                    ))}
                    {columnActions ? <TableCell /> : null}
                  </TableRow>
                ))}
              </Fragment>
            ))}
        {!isLoading && rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={span}>
              <Text size="small" tone="subtle">
                {emptyLabel}
              </Text>
            </TableCell>
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}

/** The name of a column, which opens what people can do with it. */
function FieldHead({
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
  const FieldIcon = fieldTypes[field.type].icon;
  const direction =
    view.sort?.fieldId === field.id ? (view.sort.descending ? "descending" : "ascending") : null;
  const isNumber = field.type === "number";
  const grouped = view.groupFieldId === field.id;
  const sortBy = (descending: boolean) => onViewChange({ sort: { fieldId: field.id, descending } });
  const DirectionIcon = direction === "descending" ? ArrowDownIcon : ArrowUpIcon;

  return (
    <TableHead align={isNumber ? "end" : "start"} width="medium" aria-sort={direction ?? undefined}>
      <DropdownMenu>
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  // As far from the edge of the cell as the values under it.
                  <Button type="button" variant="ghost" size="xs" tone="muted" width="shrink" />
                }
              />
            }
          >
            <FieldIcon aria-hidden data-icon="inline-start" />
            <Text tagName="span" size="inherit" lineClamp={1} minWidth="0" dir="auto" lang="">
              {field.name}
            </Text>
            {direction ? <DirectionIcon aria-hidden /> : <CaretDownIcon aria-hidden />}
          </TooltipTrigger>
          <TooltipContent>
            <Text tagName="span" size="inherit" dir="auto" lang="">
              {field.name}
            </Text>
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent align={isNumber ? "end" : "start"}>
          <DropdownMenuItem onClick={() => sortBy(false)}>
            <ArrowUpIcon />
            <FormattedMessage {...messages.sortUp} />
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => sortBy(true)}>
            <ArrowDownIcon />
            <FormattedMessage {...messages.sortDown} />
          </DropdownMenuItem>
          {direction ? (
            <DropdownMenuItem onClick={() => onViewChange({ sort: null })}>
              <FormattedMessage {...messages.stopSorting} />
            </DropdownMenuItem>
          ) : null}
          {field.type === "single_select" ? (
            <DropdownMenuItem
              onClick={() => onViewChange({ groupFieldId: grouped ? null : field.id })}
            >
              <RowsIcon />
              <FormattedMessage {...(grouped ? messages.stopGrouping : messages.groupByThis)} />
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => onViewChange({ hiddenFieldIds: [...view.hiddenFieldIds, field.id] })}
          >
            <EyeSlashIcon />
            <FormattedMessage {...messages.hideColumn} />
          </DropdownMenuItem>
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
        </DropdownMenuContent>
      </DropdownMenu>
    </TableHead>
  );
}
