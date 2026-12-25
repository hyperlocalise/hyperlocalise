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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { createElement, useMemo, useState } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  PlusIcon,
  TableIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useRemovedRow } from "@/hooks/use-removed-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { IssueColumnIcon } from "@/packages/queries/customizing-columns/issue-column-icon";
import { IssueColumnIconPicker } from "@/packages/queries/customizing-columns/issue-column-icon-picker";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  canDeleteIssueSheetColumn,
  isIssueSheetProtectedColumnKey,
} from "@/lib/projects/issue-sheet/issue-sheet-column-guards";

import {
  ISSUE_SHEET_SYSTEM_FIELD_DEFINITIONS,
  type IssueSheetColumn,
} from "@/packages/queries/answering-queries/issue-sheet-column-types";
import {
  issueSheetColumnsQueryKey,
  useIssueSheetColumnsQuery,
} from "../../../../_components/issue-detail/use-issue-sheet-columns-query";
import { IssueSheetColumnTypeIcon } from "../../issue-sheet/_components/issue-sheet-column-type-icon";
import { IssueSheetCreateColumnDialog } from "../../issue-sheet/_components/issue-sheet-create-column-dialog";
import { ProjectIssueColumnEditDialog } from "./project-issue-column-edit-dialog";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import { moveColumnIdInGroup } from "./project-issue-columns-order";
import { projectIssueColumnsSettingsMessages as messages } from "./project-issue-columns-settings.messages";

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

export function ProjectIssueColumnsSettings({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const columnsQuery = useIssueSheetColumnsQuery({ organizationSlug, projectId });
  const [createOpen, setCreateOpen] = useState(false);
  // Counts how often it opened, so each time starts from what is saved.
  const [edited, setEdited] = useState<{ column: IssueSheetColumn; opened: number } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteColumn, setDeleteColumn] = useState<IssueSheetColumn | null>(null);

  const columns = useMemo(() => columnsQuery.data ?? [], [columnsQuery.data]);
  const builtInColumns = useMemo(
    () => columns.filter((column) => isIssueSheetProtectedColumnKey(column.key)),
    [columns],
  );
  const customColumns = useMemo(
    () => columns.filter((column) => canDeleteIssueSheetColumn(column)),
    [columns],
  );

  async function invalidateColumns() {
    await queryClient.invalidateQueries({
      queryKey: issueSheetColumnsQueryKey(organizationSlug, projectId),
    });
    await queryClient.invalidateQueries({
      queryKey: ["issue-sheet", organizationSlug, projectId],
    });
  }

  const failure = useFailureNotice();
  const done = useDoneMark();
  const removedColumn = useRemovedRow(customColumns, columnKey);
  const patchColumn = useMutation({
    onMutate: failure.clear,
    mutationFn: async (input: {
      columnId: string;
      body: {
        hidden?: boolean;
        icon?: string | null;
      };
    }) => {
      const toastError = intl.formatMessage(messages.toastError);
      try {
        return await goSvcClient.issueSheet.columns.update(
          organizationSlug,
          projectId,
          input.columnId,
          input.body,
        );
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, toastError), { cause: error });
      }
    },
    onSuccess: async (_data, variables) => {
      await invalidateColumns();
      done.show(intl.formatMessage(doneMarkMessages.saved), variables.columnId);
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.toastError), error);
    },
  });

  const reorderColumns = useMutation({
    onMutate: failure.clear,
    mutationFn: async ({ columnIds }: { columnId: string; columnIds: string[] }) => {
      const toastError = intl.formatMessage(messages.toastError);
      try {
        return await goSvcClient.issueSheet.columns.reorder(organizationSlug, projectId, columnIds);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, toastError), { cause: error });
      }
    },
    onSuccess: async (_data, { columnId }) => {
      await invalidateColumns();
      done.show(intl.formatMessage(doneMarkMessages.saved), columnId);
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.toastError), error);
    },
  });

  const removeColumn = useMutation({
    mutationFn: async (column: IssueSheetColumn) => {
      const toastError = intl.formatMessage(messages.toastError);
      try {
        await goSvcClient.issueSheet.columns.delete(organizationSlug, projectId, column.id);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, toastError), { cause: error });
      }
    },
    onSuccess: async (_data, column) => {
      setDeleteColumn(null);
      removedColumn.remove(column, intl.formatMessage(doneMarkMessages.removed));
      await invalidateColumns();
    },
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
    reorderColumns.mutate({ columnId: column.id, columnIds: next });
  }

  const isBusy = patchColumn.isPending || reorderColumns.isPending || removeColumn.isPending;

  function renderColumnRow(column: IssueSheetColumn, group: IssueSheetColumn[]) {
    const groupIndex = group.findIndex((entry) => entry.id === column.id);
    const canMoveUp = groupIndex > 0;
    const canMoveDown = groupIndex >= 0 && groupIndex < group.length - 1;
    const deletable = canDeleteIssueSheetColumn(column);
    const removedMark = removedColumn.markAt(column.id);

    return (
      <Box
        tagName="li"
        key={column.id}
        display="flex"
        flexWrap="wrap"
        alignY="center"
        spacing="1u"
        paddingY="1.5u"
      >
        <Box display="flex" flexDirection="column" spacing="0.25u" minWidth="0" flexSize="grow">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            {deletable ? (
              <IssueColumnIconPicker
                value={column.icon}
                // A removed row keeps its icon, so the name stays where it was.
                disabled={isBusy || removedMark !== null}
                onChange={(icon) =>
                  patchColumn.mutate({
                    columnId: column.id,
                    body: { icon },
                  })
                }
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
              <IssueSheetColumnTypeIcon type={column.type} />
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
              onClick={() =>
                patchColumn.mutate({
                  columnId: column.id,
                  body: { hidden: !column.hidden },
                })
              }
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
    );
  }

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={TableIcon}
        tone="dew"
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

      {columnsQuery.isLoading ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.loading} />
        </TypographyP>
      ) : null}

      {columnsQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadError} />}
          onRetry={() => void columnsQuery.refetch()}
        />
      ) : null}

      {columnsQuery.isSuccess ? (
        <Box display="grid" spacing="3u">
          <Rows spacing="1u">
            <Rows spacing="0.5u">
              <TypographyP size="small" weight="medium" tone="content">
                <FormattedMessage {...messages.systemTitle} />
              </TypographyP>
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.systemDescription} />
              </TypographyP>
            </Rows>
            <Rows tagName="ul" role="list" spacing="0" dividers>
              {ISSUE_SHEET_SYSTEM_FIELD_DEFINITIONS.map((field) => (
                <Box
                  tagName="li"
                  key={field.key}
                  display="flex"
                  alignX="spaceBetween"
                  alignY="center"
                  spacing="1u"
                  paddingY="1.5u"
                >
                  <TypographyP size="small" tone="content">
                    {field.label}
                  </TypographyP>
                  <Badge variant="outline">
                    <FormattedMessage {...messages.builtInBadge} />
                  </Badge>
                </Box>
              ))}
            </Rows>
          </Rows>

          <Rows spacing="0.5u">
            <TypographyP size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.builtInTitle} />
            </TypographyP>
            <Rows tagName="ul" role="list" spacing="0" dividers>
              {builtInColumns.map((column) => renderColumnRow(column, builtInColumns))}
            </Rows>
          </Rows>

          <Box>
            <TypographyP size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.customTitle} />
            </TypographyP>
            {removedColumn.rows.length === 0 ? (
              <Box paddingTop="1u">
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.emptyCustom} />
                </TypographyP>
              </Box>
            ) : (
              <Box paddingTop="0.5u">
                <Rows tagName="ul" role="list" spacing="0" dividers>
                  {removedColumn.rows.map((column) => renderColumnRow(column, customColumns))}
                </Rows>
              </Box>
            )}
          </Box>
        </Box>
      ) : null}

      <IssueSheetCreateColumnDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        existingKeys={columns.map((column) => column.key)}
        onCreated={async (columnId) => {
          await invalidateColumns();
          done.show(intl.formatMessage(doneMarkMessages.added), columnId);
        }}
      />

      {edited ? (
        <ProjectIssueColumnEditDialog
          key={edited.opened}
          open={editOpen}
          onOpenChange={setEditOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          column={edited.column}
          onSaved={async () => {
            await invalidateColumns();
            done.show(intl.formatMessage(doneMarkMessages.saved), edited.column.id);
          }}
        />
      ) : null}

      <DeleteDialog
        open={deleteColumn !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteColumn(null);
            removeColumn.reset();
          }
        }}
        title={
          <FormattedMessage {...messages.deleteTitle} values={{ label: deleteColumn?.label }} />
        }
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={removeColumn.isPending}
        failure={
          removeColumn.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={removeColumn.error.message}
            />
          ) : null
        }
        onConfirm={() => {
          if (deleteColumn) {
            removeColumn.mutate(deleteColumn);
          }
        }}
      />
    </Box>
  );
}
