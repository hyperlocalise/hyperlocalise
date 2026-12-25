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
import { GitMergeIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectBranchRecord } from "@/lib/go-svc/go-svc-project-branch-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text, TypographyP } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";

import { ProjectPageShell, ProjectSectionHeader } from "../../_components/project-page-shell";
import { projectBranchesPageContentMessages as messages } from "./project-branches-page-content.messages";

export type ProjectBranchMergePreviewCounts = {
  added: number;
  changed: number;
  conflicted: number;
  removed: number;
};

export function ProjectBranchesPageContentView({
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
  branches: ProjectBranchRecord[];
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
  mergeBranch: ProjectBranchRecord | null;
  mergeStrategy: "use_branch" | "use_base";
  onMergeStrategyChange: (value: "use_branch" | "use_base") => void;
  onOpenMerge: (branch: ProjectBranchRecord) => void;
  onCloseMerge: () => void;
  onConfirmMerge: () => void;
  isMerging: boolean;
  /** Shown above the buttons of the merge dialog. */
  mergeFailure?: ReactNode;
  isMergePreviewLoading: boolean;
  previewCounts: ProjectBranchMergePreviewCounts;
  /** Hide on the parent the strings this branch removed. */
  propagateRemovals: boolean;
  onPropagateRemovalsChange: (value: boolean) => void;
}) {
  const intl = useIntl();
  const baseBranchId = useId();
  const activeBranches = branches.filter((branch) => branch.status === "active");

  return (
    <ProjectPageShell data-testid="page-project-branches">
      <ProjectSectionHeader section={intl.formatMessage(messages.title)} />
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

      <Dialog open={Boolean(mergeBranch)} onOpenChange={(open) => !open && onCloseMerge()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage
                {...messages.mergeTitle}
                values={{ name: mergeBranch?.name ?? "" }}
              />
            </DialogTitle>
          </DialogHeader>
          {isMergePreviewLoading ? (
            <Spinner />
          ) : (
            <TypographyP size="small">
              <FormattedMessage {...messages.mergeAdded} values={previewCounts} />
              {" · "}
              <FormattedMessage {...messages.mergeChanged} values={previewCounts} />
              {" · "}
              <FormattedMessage {...messages.mergeConflicted} values={previewCounts} />
              {previewCounts.removed > 0 ? (
                <>
                  {" · "}
                  <FormattedMessage {...messages.mergeRemoved} values={previewCounts} />
                </>
              ) : null}
            </TypographyP>
          )}
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.mergeKeepsNewerWork} />
          </TypographyP>
          {previewCounts.removed > 0 ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={propagateRemovals} onCheckedChange={onPropagateRemovalsChange} />
              <FormattedMessage {...messages.mergePropagateRemovals} />
            </label>
          ) : null}
          <Select
            value={mergeStrategy}
            onValueChange={(value) => {
              if (value === "use_branch" || value === "use_base") {
                onMergeStrategyChange(value);
              }
            }}
          >
            <SelectTrigger aria-label={intl.formatMessage(messages.mergeStrategyLabel)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="use_base">
                <FormattedMessage {...messages.mergeUseBase} />
              </SelectItem>
              <SelectItem value="use_branch">
                <FormattedMessage {...messages.mergeUseBranch} />
              </SelectItem>
            </SelectContent>
          </Select>
          {mergeFailure}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCloseMerge}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="button"
              onClick={onConfirmMerge}
              disabled={isMerging || isMergePreviewLoading}
            >
              <GitMergeIcon data-icon="inline-start" />
              <FormattedMessage {...messages.confirmMerge} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(syncBranch)}
        onOpenChange={(open) => !open && onCloseSync()}
        title={<FormattedMessage {...messages.syncTitle} values={{ name: syncBranch ?? "" }} />}
        description={<FormattedMessage {...messages.syncDescription} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.confirmSync} />}
        pending={isSyncing}
        error={syncError}
        onConfirm={onConfirmSync}
      />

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
    </ProjectPageShell>
  );
}
