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
import { Rows } from "@/components/ui/layout/rows";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useId, type ReactNode } from "react";
import { ArrowUpIcon, GitMergeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";

import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import type { ProjectBranch } from "./project-branch";
import { branchesPageMessages as messages } from "./branches-page.messages";

export type BranchMergeCounts = {
  added: number;
  changed: number;
  conflicted: number;
  removed: number;
};

const MERGE_COUNTS = [
  { count: "added", intent: "success", message: messages.mergeAdded },
  { count: "changed", intent: "info", message: messages.mergeChanged },
  { count: "conflicted", intent: "warning", message: messages.mergeConflicted },
  { count: "removed", intent: "destructive", message: messages.mergeRemoved },
] as const;

export function BranchesPage({
  canManage,
  isProviderProject,
  isLoading,
  isError,
  errorMessage,
  branches,
  deletedMarkAt,
  done,
  name,
  title,
  baseBranchName,
  onNameChange,
  onTitleChange,
  onBaseBranchNameChange,
  onCreate,
  isCreating,
  createFailure,
  onProtectChange,
  protectFailure,
  onSync,
  syncBranch,
  onCloseSync,
  onConfirmSync,
  syncError,
  isSyncing,
  onDelete,
  deleteBranch,
  onCloseDelete,
  onConfirmDelete,
  deleteError,
  isDeleting,
  mergeBranch,
  mergeStrategy,
  onMergeStrategyChange,
  onOpenMerge,
  onCloseMerge,
  onConfirmMerge,
  isMerging,
  mergeFailure,
  isMergePreviewLoading,
  previewCounts,
  propagateRemovals,
  onPropagateRemovalsChange,
}: {
  canManage: boolean;
  isProviderProject: boolean;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  branches: ProjectBranch[];
  /** "Deleted" in the row of the branch that was just deleted. */
  deletedMarkAt?: (branchName: string) => ReactNode;
  /** What just worked, by branch name. */
  done?: DoneMarkState;
  name: string;
  title: string;
  baseBranchName: string;
  onNameChange: (value: string) => void;
  onTitleChange: (value: string) => void;
  onBaseBranchNameChange: (value: string) => void;
  onCreate: () => void;
  isCreating: boolean;
  /** Shown under the form. */
  createFailure?: ReactNode;
  onProtectChange: (input: { name: string; isProtected: boolean }) => void;
  /** Shown in the row of the branch whose protection was not changed. */
  protectFailure?: { branchName: string; notice: ReactNode };
  /** Opens the sync confirmation for a branch. */
  onSync: (branchName: string) => void;
  /** The branch whose sync is being confirmed. */
  syncBranch: string | null;
  onCloseSync: () => void;
  onConfirmSync: () => void;
  syncError?: string;
  isSyncing: boolean;
  /** Opens the delete confirmation for a branch. */
  onDelete: (branchName: string) => void;
  /** The branch whose deletion is being confirmed. */
  deleteBranch: string | null;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
  deleteError?: string;
  isDeleting: boolean;
  mergeBranch: ProjectBranch | null;
  mergeStrategy: "use_branch" | "use_base";
  onMergeStrategyChange: (value: "use_branch" | "use_base") => void;
  onOpenMerge: (branch: ProjectBranch) => void;
  onCloseMerge: () => void;
  onConfirmMerge: () => void;
  isMerging: boolean;
  /** Shown above the buttons of the merge dialog. */
  mergeFailure?: ReactNode;
  isMergePreviewLoading: boolean;
  previewCounts: BranchMergeCounts;
  /** Hide on the parent the strings this branch removed. */
  propagateRemovals: boolean;
  onPropagateRemovalsChange: (value: boolean) => void;
}) {
  const intl = useIntl();
  const baseBranchId = useId();
  const activeBranches = branches.filter((branch) => branch.status === "active");

  return (
    <PageShell data-testid="page-project-branches">
      <PageHeader title={intl.formatMessage(messages.title)} />
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.description} />
      </TypographyP>

      {isProviderProject ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.providerUnavailable} />
        </TypographyP>
      ) : isLoading ? (
        <Row spacing="1u" alignY="center" width="auto">
          <Spinner />
        </Row>
      ) : isError ? (
        <TypographyP size="small" tone="subtle">
          {errorMessage ?? intl.formatMessage(messages.loadFailed)}
        </TypographyP>
      ) : (
        <Box display="grid" spacing="3u">
          {canManage ? (
            <Rows spacing="1u">
              <form
                className="grid gap-3 rounded-lg border border-border bg-card p-4 md:grid-cols-[1fr_1fr_12rem_auto] md:items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  onCreate();
                }}
              >
                <label className="grid gap-1.5">
                  <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
                    <FormattedMessage {...messages.nameLabel} />
                  </Text>
                  <Input
                    value={name}
                    onChange={(event) => onNameChange(event.target.value)}
                    required
                    maxLength={128}
                  />
                </label>
                <label className="grid gap-1.5">
                  <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
                    <FormattedMessage {...messages.titleLabel} />
                  </Text>
                  <Input value={title} onChange={(event) => onTitleChange(event.target.value)} />
                </label>
                <Box display="grid" spacing="1u">
                  <label
                    htmlFor={baseBranchId}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    <FormattedMessage {...messages.baseLabel} />
                  </label>
                  <Select
                    value={baseBranchName}
                    onValueChange={(value) => {
                      if (value) {
                        onBaseBranchNameChange(value);
                      }
                    }}
                  >
                    <SelectTrigger id={baseBranchId}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {activeBranches.map((branch) => (
                        <SelectItem key={branch.id} value={branch.name}>
                          {branch.title?.trim() || branch.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Box>
                <Button type="submit" pending={isCreating} disabled={name.trim().length === 0}>
                  <FormattedMessage {...messages.createAction} />
                </Button>
              </form>
              {isCreating ? (
                <OperationProgress
                  label={<FormattedMessage {...messages.creating} />}
                  slowHint={<FormattedMessage {...messages.creatingSlow} />}
                />
              ) : null}
              {createFailure}
            </Rows>
          ) : null}

          {branches.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.empty} />
            </TypographyP>
          ) : (
            <List spacing="1.5u">
              {branches.map((branch) => {
                const deletedMark = deletedMarkAt?.(branch.name);
                return (
                  <ListItem key={branch.id} flash={Boolean(done?.labelAt(branch.name))}>
                    <Box
                      display="flex"
                      alignX="spaceBetween"
                      alignY="center"
                      spacing="1.5u"
                      collapseBelow="medium"
                      borderRadius="medium"
                      border="standard"
                      background="surface"
                      padding="2u"
                    >
                      <Box display="grid" spacing="0.5u">
                        <Row
                          spacing="1u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                          width="auto"
                        >
                          <Text tagName="span" weight="medium" size="inherit">
                            {branch.title?.trim() || branch.name}
                          </Text>
                          {branch.title?.trim() ? (
                            <Text tagName="span" size="small" tone="subtle">
                              {branch.name}
                            </Text>
                          ) : null}
                          {branch.isDefault ? (
                            <Badge variant="outline">
                              <FormattedMessage {...messages.defaultBadge} />
                            </Badge>
                          ) : null}
                          {branch.isProtected ? (
                            <Badge variant="outline">
                              <FormattedMessage {...messages.protectedBadge} />
                            </Badge>
                          ) : null}
                          {branch.status === "merged" ? (
                            <Badge variant="outline">
                              <FormattedMessage {...messages.mergedBadge} />
                            </Badge>
                          ) : (
                            (deletedMark ?? done?.markAt(branch.name))
                          )}
                        </Row>
                        <TypographyP size="xsmall" tone="subtle">
                          <FormattedMessage
                            {...messages.fileCount}
                            values={{ fileCount: branch.fileCount }}
                          />
                          {" · "}
                          <FormattedMessage
                            {...messages.keyCount}
                            values={{ keyCount: branch.keyCount }}
                          />
                        </TypographyP>
                      </Box>
                      {canManage && branch.status === "active" && !deletedMark ? (
                        <Row
                          spacing="1u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                          width="auto"
                        >
                          <label className="flex items-center gap-2 text-sm">
                            <Switch
                              checked={branch.isProtected}
                              onCheckedChange={(isProtected) =>
                                onProtectChange({ name: branch.name, isProtected })
                              }
                            />
                            <FormattedMessage {...messages.protectLabel} />
                          </label>
                          {branch.isDefault ? null : (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onSync(branch.name)}
                                disabled={isSyncing}
                              >
                                <FormattedMessage {...messages.syncAction} />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onOpenMerge(branch)}
                              >
                                <FormattedMessage {...messages.mergeAction} />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onDelete(branch.name)}
                                disabled={isDeleting}
                              >
                                <FormattedMessage {...messages.deleteAction} />
                              </Button>
                            </>
                          )}
                        </Row>
                      ) : null}
                    </Box>
                    {protectFailure?.branchName === branch.name && protectFailure.notice ? (
                      <Box paddingTop="1u">{protectFailure.notice}</Box>
                    ) : null}
                  </ListItem>
                );
              })}
            </List>
          )}
        </Box>
      )}

      <FormDialog
        open={Boolean(mergeBranch)}
        onOpenChange={(open) => !open && onCloseMerge()}
        size="lg"
        title={
          <FormattedMessage {...messages.mergeTitle} values={{ name: mergeBranch?.name ?? "" }} />
        }
        description={<FormattedMessage {...messages.mergeKeepsNewerWork} />}
        showDescription
        failure={mergeFailure}
        warning={
          !isMergePreviewLoading && previewCounts.conflicted > 0 ? (
            <FormattedMessage
              {...(mergeStrategy === "use_branch"
                ? messages.mergeConflictsUseBranch
                : messages.mergeConflictsUseBase)}
              values={{ count: previewCounts.conflicted }}
            />
          ) : null
        }
        submitIcon={<GitMergeIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.confirmMerge} />}
        submitDisabled={isMergePreviewLoading}
        pending={isMerging}
        progress={
          isMerging ? (
            <OperationProgress
              label={<FormattedMessage {...messages.merging} />}
              slowHint={<FormattedMessage {...messages.mergingSlow} />}
            />
          ) : null
        }
        onSubmit={onConfirmMerge}
      >
        <Box>
          <OptionRow label={<FormattedMessage {...messages.mergeChanges} />}>
            <Box paddingStart="1u">
              {isMergePreviewLoading ? (
                <Skeleton shape="control" height={5} width={48} />
              ) : (
                <Row spacing="0.5u" alignY="center" wrap="wrap" width="auto">
                  {MERGE_COUNTS.filter(
                    ({ count }) => count !== "removed" || previewCounts.removed > 0,
                  ).map(({ count, intent, message }) => {
                    const text = <FormattedMessage {...message} values={previewCounts} />;
                    return previewCounts[count] > 0 ? (
                      <Badge key={count} intent={intent} appearance="muted">
                        {text}
                      </Badge>
                    ) : (
                      <Badge key={count} variant="outline">
                        {text}
                      </Badge>
                    );
                  })}
                </Row>
              )}
            </Box>
          </OptionRow>
          <OptionRow label={<FormattedMessage {...messages.mergeStrategyRow} />}>
            <OptionSelect
              label={intl.formatMessage(messages.mergeStrategyLabel)}
              value={mergeStrategy}
              disabled={isMerging}
              onValueChange={onMergeStrategyChange}
              options={[
                {
                  value: "use_base",
                  label: intl.formatMessage(messages.mergeUseBase),
                  icon: <ArrowUpIcon aria-hidden className="size-4" />,
                },
                {
                  value: "use_branch",
                  label: intl.formatMessage(messages.mergeUseBranch),
                  icon: <BranchesIcon aria-hidden className="size-4" />,
                },
              ]}
            />
          </OptionRow>
          {previewCounts.removed > 0 ? (
            <OptionRow label={<FormattedMessage {...messages.mergeRemovedRow} />}>
              <OptionCheckbox
                checked={propagateRemovals}
                disabled={isMerging}
                onCheckedChange={onPropagateRemovalsChange}
              >
                <FormattedMessage {...messages.mergePropagateRemovals} />
              </OptionCheckbox>
            </OptionRow>
          ) : null}
        </Box>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(syncBranch)}
        onOpenChange={(open) => !open && onCloseSync()}
        title={<FormattedMessage {...messages.syncTitle} values={{ name: syncBranch ?? "" }} />}
        description={<FormattedMessage {...messages.syncDescription} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.confirmSync} />}
        pending={isSyncing}
        failure={
          syncError ? (
            <FailureNotice title={intl.formatMessage(messages.syncFailed)} reason={syncError} />
          ) : null
        }
        onConfirm={onConfirmSync}
      >
        {isSyncing ? (
          <OperationProgress
            label={<FormattedMessage {...messages.syncing} values={{ name: syncBranch ?? "" }} />}
            slowHint={<FormattedMessage {...messages.syncingSlow} />}
          />
        ) : null}
      </ConfirmDialog>

      <DeleteDialog
        open={Boolean(deleteBranch)}
        onOpenChange={(open) => !open && onCloseDelete()}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name: deleteBranch ?? "" }} />}
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={<FormattedMessage {...messages.confirmDelete} />}
        pending={isDeleting}
        failure={
          deleteError ? (
            <FailureNotice title={intl.formatMessage(messages.deleteFailed)} reason={deleteError} />
          ) : null
        }
        onConfirm={onConfirmDelete}
      />
    </PageShell>
  );
}
