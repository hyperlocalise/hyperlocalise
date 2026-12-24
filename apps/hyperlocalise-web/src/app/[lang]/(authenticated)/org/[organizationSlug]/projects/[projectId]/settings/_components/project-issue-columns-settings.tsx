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
import { createElement, type FormEvent, useMemo, useState } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  EyeIcon,
  EyeSlashIcon,
  FloppyDiskIcon,
  PlusIcon,
  TableIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { useRemovedRow } from "@/hooks/use-removed-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IssueColumnIcon } from "@/components/issue-column-icon/issue-column-icon";
import { IssueColumnIconPicker } from "@/components/issue-column-icon/issue-column-icon-picker";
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
} from "../../../../_components/issue-detail/issue-sheet-column-types";
import {
  issueSheetColumnsQueryKey,
  useIssueSheetColumnsQuery,
} from "../../../../_components/issue-detail/use-issue-sheet-columns-query";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import { moveColumnIdInGroup } from "./project-issue-columns-order";
import {
  mergeSelectOptionsFromLabels,
  optionsToCsv,
  parseOptionLabelsCsv,
  selectOptionsFromLabels,
} from "./project-issue-columns-options";
import { projectIssueColumnsSettingsMessages as messages } from "./project-issue-columns-settings.messages";

const columnKey = (column: IssueSheetColumn) => column.id;

const COLUMN_TYPE_VALUES = ["text", "long_text", "select", "user"] as const;

function formString(formData: FormData, key: string, fallback = "") {
  const value = formData.get(key);
  return typeof value === "string" ? value : fallback;
}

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
  const [createIcon, setCreateIcon] = useState<string | null>(null);
  const [renameColumn, setRenameColumn] = useState<IssueSheetColumn | null>(null);
  const [optionsColumn, setOptionsColumn] = useState<IssueSheetColumn | null>(null);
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
        label?: string;
        hidden?: boolean;
        icon?: string | null;
        config?: { options?: { id: string; label: string; color?: string }[] };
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
      setRenameColumn(null);
      setOptionsColumn(null);
      done.show(intl.formatMessage(doneMarkMessages.saved), variables.columnId);
    },
    onError: (error) => {
      // A dialog covers the list, so the notice would not be seen.
      if (renameColumn || optionsColumn) {
        toast.error(error.message);
        return;
      }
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

  const createColumn = useMutation({
    mutationFn: async (formData: FormData) => {
      const type = formString(formData, "type", "text");
      const rawOptions = formString(formData, "options");
      const toastError = intl.formatMessage(messages.toastError);
      try {
        return await goSvcClient.issueSheet.columns.create(organizationSlug, projectId, {
          key: formString(formData, "key").trim(),
          label: formString(formData, "label").trim(),
          type,
          icon: createIcon,
          config:
            type === "select"
              ? { options: selectOptionsFromLabels(parseOptionLabelsCsv(rawOptions)) }
              : {},
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, toastError), { cause: error });
      }
    },
    onSuccess: async (created) => {
      await invalidateColumns();
      setCreateOpen(false);
      setCreateIcon(null);
      done.show(intl.formatMessage(doneMarkMessages.added), created.column.id);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.toastError));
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

  const isBusy =
    patchColumn.isPending ||
    reorderColumns.isPending ||
    removeColumn.isPending ||
    createColumn.isPending;

  function renderColumnRow(column: IssueSheetColumn, group: IssueSheetColumn[]) {
    const groupIndex = group.findIndex((entry) => entry.id === column.id);
    const canMoveUp = groupIndex > 0;
    const canMoveDown = groupIndex >= 0 && groupIndex < group.length - 1;
    const deletable = canDeleteIssueSheetColumn(column);
    const removedMark = removedColumn.markAt(column.id);
    const canEditOptions = deletable && column.type === "select";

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
            <Badge variant="secondary">{columnTypeLabel(intl, column.type)}</Badge>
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
              onClick={() => setRenameColumn(column)}
            >
              <FormattedMessage {...messages.rename} />
            </Button>
            {canEditOptions ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isBusy}
                onClick={() => setOptionsColumn(column)}
              >
                <FormattedMessage {...messages.editOptions} />
              </Button>
            ) : null}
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

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setCreateIcon(null);
          }
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              createColumn.mutate(new FormData(event.currentTarget));
            }}
          >
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.createTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.description} />
              </DialogDescription>
            </DialogHeader>
            <Row spacing="1.5u" alignY="start">
              <Box
                display="flex"
                flexSize="fixed"
                flexDirection="column"
                alignY="start"
                spacing="1u"
              >
                <FieldLabel>
                  <FormattedMessage {...messages.iconField} />
                </FieldLabel>
                <IssueColumnIconPicker value={createIcon} onChange={setCreateIcon} />
              </Box>
              <Field density="compact" width="fill">
                <FieldLabel htmlFor="issue-column-label">
                  <FormattedMessage {...messages.labelField} />
                </FieldLabel>
                <Input id="issue-column-label" name="label" required />
              </Field>
            </Row>
            <Field density="compact">
              <FieldLabel htmlFor="issue-column-key">
                <FormattedMessage {...messages.keyField} />
              </FieldLabel>
              <Input id="issue-column-key" name="key" required pattern="^[a-z][a-z0-9_]*$" />
            </Field>
            <Field density="compact">
              <FieldLabel>
                <FormattedMessage {...messages.typeField} />
              </FieldLabel>
              <Select
                name="type"
                defaultValue="text"
                items={COLUMN_TYPE_VALUES.map((value) => ({
                  value,
                  label: columnTypeLabel(intl, value),
                }))}
              >
                <SelectTrigger width="full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLUMN_TYPE_VALUES.map((value) => (
                    <SelectItem key={value} value={value} label={columnTypeLabel(intl, value)}>
                      {columnTypeLabel(intl, value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field density="compact">
              <FieldLabel htmlFor="issue-column-options">
                <FormattedMessage {...messages.optionsField} />
              </FieldLabel>
              <Input id="issue-column-options" name="options" />
            </Field>
            <DialogFooter>
              <Button
                type="submit"
                pending={createColumn.isPending}
                pendingLabel={<FormattedMessage {...messages.creating} />}
              >
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.create} />
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={renameColumn !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRenameColumn(null);
          }
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              if (!renameColumn) {
                return;
              }
              const formData = new FormData(event.currentTarget);
              patchColumn.mutate({
                columnId: renameColumn.id,
                body: { label: formString(formData, "label").trim() },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.renameTitle} />
              </DialogTitle>
            </DialogHeader>
            <Field density="compact">
              <FieldLabel htmlFor="rename-issue-column-label">
                <FormattedMessage {...messages.labelField} />
              </FieldLabel>
              <Input
                id="rename-issue-column-label"
                name="label"
                required
                defaultValue={renameColumn?.label ?? ""}
              />
            </Field>
            <DialogFooter>
              <Button
                type="submit"
                pending={patchColumn.isPending}
                pendingLabel={<FormattedMessage {...messages.saving} />}
              >
                <FloppyDiskIcon data-icon="inline-start" />
                <FormattedMessage {...messages.save} />
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={optionsColumn !== null}
        onOpenChange={(open) => {
          if (!open) {
            setOptionsColumn(null);
          }
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              if (!optionsColumn) {
                return;
              }
              const formData = new FormData(event.currentTarget);
              patchColumn.mutate({
                columnId: optionsColumn.id,
                body: {
                  config: {
                    options: mergeSelectOptionsFromLabels(
                      optionsColumn.config.options ?? [],
                      parseOptionLabelsCsv(formString(formData, "options")),
                    ),
                  },
                },
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.editOptionsTitle} />
              </DialogTitle>
            </DialogHeader>
            <Field density="compact">
              <FieldLabel htmlFor="edit-issue-column-options">
                <FormattedMessage {...messages.optionsField} />
              </FieldLabel>
              <Input
                id="edit-issue-column-options"
                name="options"
                defaultValue={optionsColumn ? optionsToCsv(optionsColumn.config.options ?? []) : ""}
              />
            </Field>
            <DialogFooter>
              <Button
                type="submit"
                pending={patchColumn.isPending}
                pendingLabel={<FormattedMessage {...messages.saving} />}
              >
                <FloppyDiskIcon data-icon="inline-start" />
                <FormattedMessage {...messages.save} />
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
