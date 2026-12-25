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
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { List, ListItem } from "@/components/ui/list";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { createElement, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { IssueColumnIcon } from "@/packages/queries/customizing-columns/issue-column-icon";
import { IssueColumnIconPicker } from "@/packages/queries/customizing-columns/issue-column-icon-picker";
import { TypographyP } from "@/components/ui/typography";
import {
  canDeleteIssueSheetColumn,
  isIssueSheetProtectedColumnKey,
} from "@/lib/projects/issue-sheet/issue-sheet-column-guards";
import {
  ISSUE_SHEET_SYSTEM_FIELD_DEFINITIONS,
  type IssueSheetColumn,
} from "@/packages/queries/answering-queries/issue-sheet-column-types";
import { EditColumnDialog } from "@/packages/queries/customizing-columns/edit-column-dialog";
import { IssueColumnTypeIcon } from "@/packages/queries/customizing-columns/issue-column-type-icon";

import { moveColumnIdInGroup } from "./column-order";
import { projectIssueColumnsSettingsMessages as messages } from "./query-columns-panel.messages";

type ColumnChange = Partial<Parameters<ComponentProps<typeof EditColumnDialog>["onSave"]>[0]> & {
  hidden?: boolean;
};

/** What the dialog for a new column gets. */
export type CreateColumnDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingKeys: string[];
  /** The new column shows in the list behind the dialog, before the dialog closes. */
  onCreated: (columnId: string) => Promise<void>;
};

const columnKey = (column: IssueSheetColumn) => column.id;

function columnTypeLabel(intl: ReturnType<typeof useIntl>, type: string) {
  switch (type) {
    case "text":
      return intl.formatMessage(messages.typeText);
    case "long_text":
      return intl.formatMessage(messages.typeLongText);
    case "select":
      return intl.formatMessage(messages.typeSelect);
    case "user":
      return intl.formatMessage(messages.typeUser);
    case "enrichment":
      return intl.formatMessage(messages.typeEnrichment);
    default:
      return type;
  }
}

/** The columns of a project's queries: their order, icon and choices, and which ones show. */
export function QueryColumnsPanel({
  columns: loadedColumns,
  isLoading,
  isError,
  renderCreateDialog,
  onRetry,
  onReload,
  onChangeColumn,
  onReorderColumns,
  onDeleteColumn,
}: {
  columns: IssueSheetColumn[] | undefined;
  isLoading: boolean;
  isError: boolean;
  renderCreateDialog: (props: CreateColumnDialogProps) => ReactNode;
  onRetry: () => void;
  /** Loads the columns again after a change. */
  onReload: () => Promise<void>;
  onChangeColumn: (columnId: string, change: ColumnChange) => Promise<unknown>;
  onReorderColumns: (columnIds: string[]) => Promise<unknown>;
  onDeleteColumn: (columnId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [createOpen, setCreateOpen] = useState(false);
  // Counts how often it opened, so each time starts from what is saved.
  const [edited, setEdited] = useState<{ column: IssueSheetColumn; opened: number } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteColumn, setDeleteColumn] = useState<IssueSheetColumn | null>(null);

  const columns = useMemo(() => loadedColumns ?? [], [loadedColumns]);
  const builtInColumns = useMemo(
    () => columns.filter((column) => isIssueSheetProtectedColumnKey(column.key)),
    [columns],
  );
  const customColumns = useMemo(
    () => columns.filter((column) => canDeleteIssueSheetColumn(column)),
    [columns],
  );

  const failure = useFailureNotice();
  const removeFailure = useFailureNotice();
  const done = useDoneMark();
  const removedColumn = useRemovedRow(customColumns, columnKey);
  const change = useAction({
    onStart: failure.clear,
    run: ({ columnId, ...changes }: ColumnChange & { columnId: string }) =>
      onChangeColumn(columnId, changes),
    onDone: async (_result, { columnId }) => {
      await onReload();
      done.show(intl.formatMessage(doneMarkMessages.saved), columnId);
    },
    onFail: (_change, error) => failure.show(intl.formatMessage(messages.toastError), error),
  });

  const reorder = useAction({
    onStart: failure.clear,
    run: ({ columnIds }: { columnId: string; columnIds: string[] }) => onReorderColumns(columnIds),
    onDone: async (_result, { columnId }) => {
      await onReload();
      done.show(intl.formatMessage(doneMarkMessages.saved), columnId);
    },
    onFail: (_order, error) => failure.show(intl.formatMessage(messages.toastError), error),
  });

  const remove = useAction({
    onStart: removeFailure.clear,
    run: (column: IssueSheetColumn) => onDeleteColumn(column.id),
    onDone: async (_result, column) => {
      setDeleteColumn(null);
      removedColumn.remove(column, intl.formatMessage(doneMarkMessages.removed));
      await onReload();
    },
    onFail: (_column, error) =>
      removeFailure.show(intl.formatMessage(messages.deleteFailed), error),
  });

  function moveColumn(column: IssueSheetColumn, group: IssueSheetColumn[], direction: -1 | 1) {
    const next = moveColumnIdInGroup(
      columns.map((entry) => entry.id),
      group.map((entry) => entry.id),
      column.id,
      direction,
    );
    if (!next) {
      return;
    }
    reorder.start({ columnId: column.id, columnIds: next });
  }

  const isBusy = change.isPending || reorder.isPending || remove.isPending;

  function renderColumnRow(column: IssueSheetColumn, group: IssueSheetColumn[]) {
    const groupIndex = group.findIndex((entry) => entry.id === column.id);
    const canMoveUp = groupIndex > 0;
    const canMoveDown = groupIndex >= 0 && groupIndex < group.length - 1;
    const deletable = canDeleteIssueSheetColumn(column);
    const removedMark = removedColumn.markAt(column.id);

    return (
      <ListItem key={column.id}>
        <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u">
          <Box display="flex" flexDirection="column" spacing="0.25u" minWidth="0" flexSize="grow">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              {deletable ? (
                <IssueColumnIconPicker
                  value={column.icon}
                  // A removed row keeps its icon, so the name stays where it was.
                  disabled={isBusy || removedMark !== null}
                  onChange={(icon) => change.start({ columnId: column.id, icon })}
                />
              ) : (
                <IssueColumnIcon iconId={column.icon} className="text-muted-foreground" />
              )}
              <TypographyP lineClamp={1} size="small" weight="medium" tone="content">
                {column.label}
              </TypographyP>
              <Badge variant="outline">
                {deletable ? (
                  <FormattedMessage {...messages.customBadge} />
                ) : (
                  <FormattedMessage {...messages.builtInBadge} />
                )}
              </Badge>
              <Badge variant="secondary">
                <IssueColumnTypeIcon type={column.type} />
                {columnTypeLabel(intl, column.type)}
              </Badge>
              {column.hidden ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.hide} />
                </Badge>
              ) : null}
              {removedMark ?? done.markAt(column.id)}
            </Row>
            <TypographyP lineClamp={1} size="xsmall" tone="subtle">
              {column.key}
            </TypographyP>
          </Box>
          {removedMark ? null : (
            <Row spacing="0.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={isBusy || !canMoveUp}
                aria-label={intl.formatMessage(messages.moveUp)}
                onClick={() => moveColumn(column, group, -1)}
              >
                <CaretUpIcon />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={isBusy || !canMoveDown}
                aria-label={intl.formatMessage(messages.moveDown)}
                onClick={() => moveColumn(column, group, 1)}
              >
                <CaretDownIcon />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={isBusy}
                aria-label={intl.formatMessage(column.hidden ? messages.show : messages.hide)}
                onClick={() => change.start({ columnId: column.id, hidden: !column.hidden })}
              >
                {createElement(column.hidden ? EyeIcon : EyeSlashIcon, {})}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isBusy}
                aria-label={intl.formatMessage(messages.editColumn, { column: column.label })}
                onClick={() => {
                  setEdited({ column, opened: (edited?.opened ?? 0) + 1 });
                  setEditOpen(true);
                }}
              >
                <PencilSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...messages.edit} />
              </Button>
              {deletable ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={isBusy}
                  aria-label={intl.formatMessage(messages.delete)}
                  onClick={() => setDeleteColumn(column)}
                >
                  <TrashIcon />
                </Button>
              ) : null}
            </Row>
          )}
        </Box>
      </ListItem>
    );
  }

  return (
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        actions={
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)} disabled={isBusy}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addColumn} />
          </Button>
        }
      />

      {failure.notice}

      {isLoading ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.loading} />
        </TypographyP>
      ) : null}

      {isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadError} />}
          onRetry={onRetry}
        />
      ) : null}

      {loadedColumns && !isError ? (
        <>
          <Section
            title={<FormattedMessage {...messages.systemTitle} />}
            description={<FormattedMessage {...messages.systemDescription} />}
          >
            <List variant="divided">
              {ISSUE_SHEET_SYSTEM_FIELD_DEFINITIONS.map((field) => (
                <ListItem key={field.key}>
                  <Row spacing="1u" alignX="spaceBetween" alignY="center">
                    <TypographyP size="small" tone="content">
                      {field.label}
                    </TypographyP>
                    <Badge variant="outline">
                      <FormattedMessage {...messages.builtInBadge} />
                    </Badge>
                  </Row>
                </ListItem>
              ))}
            </List>
          </Section>

          {builtInColumns.length > 0 ? (
            <Section title={<FormattedMessage {...messages.builtInTitle} />}>
              <List variant="divided">
                {builtInColumns.map((column) => renderColumnRow(column, builtInColumns))}
              </List>
            </Section>
          ) : null}

          <Section title={<FormattedMessage {...messages.customTitle} />}>
            {removedColumn.rows.length === 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.emptyCustom} />
              </TypographyP>
            ) : (
              <List variant="divided">
                {removedColumn.rows.map((column) => renderColumnRow(column, customColumns))}
              </List>
            )}
          </Section>
        </>
      ) : null}

      {renderCreateDialog({
        open: createOpen,
        onOpenChange: setCreateOpen,
        existingKeys: columns.map((column) => column.key),
        onCreated: async (columnId) => {
          await onReload();
          done.show(intl.formatMessage(doneMarkMessages.added), columnId);
        },
      })}

      {edited ? (
        <EditColumnDialog
          key={edited.opened}
          open={editOpen}
          onOpenChange={setEditOpen}
          column={edited.column}
          custom={canDeleteIssueSheetColumn(edited.column)}
          onSave={async (changes) => {
            await onChangeColumn(edited.column.id, changes);
            await onReload();
            done.show(intl.formatMessage(doneMarkMessages.saved), edited.column.id);
          }}
        />
      ) : null}

      <DeleteDialog
        open={deleteColumn !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteColumn(null);
            removeFailure.clear();
          }
        }}
        title={
          <FormattedMessage {...messages.deleteTitle} values={{ label: deleteColumn?.label }} />
        }
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={remove.isPending}
        failure={removeFailure.notice}
        onConfirm={() => {
          if (deleteColumn) {
            remove.start(deleteColumn);
          }
        }}
      />
    </Rows>
  );
}
