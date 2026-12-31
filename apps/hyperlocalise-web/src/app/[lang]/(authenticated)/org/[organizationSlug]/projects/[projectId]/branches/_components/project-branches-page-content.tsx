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
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { useCopy } from "@/components/ui/use-copy";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { ProjectBranchRecord } from "@/lib/go-svc/go-svc-project-branch-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type { BranchActions } from "@/packages/projects/managing-branches/branch-menu-items";
import {
  DeleteBranchDialog,
  SyncBranchDialog,
} from "@/packages/projects/managing-branches/branch-questions";
import { BranchTitleDialog } from "@/packages/projects/managing-branches/branch-title-dialog";
import { BranchesPage } from "@/packages/projects/managing-branches/branches-page";
import { branchesPageMessages as messages } from "@/packages/projects/managing-branches/branches-page.messages";
import {
  MergeBranchDialog,
  type BranchMerge,
} from "@/packages/projects/managing-branches/merge-branch-dialog";
import {
  NewBranchDialog,
  type NewBranch,
} from "@/packages/projects/managing-branches/new-branch-dialog";
import {
  EMPTY_BRANCH_FILTERS,
  parentBranch,
  type BranchFilters,
  type ProjectBranch,
} from "@/packages/projects/managing-branches/project-branch";

import { projectProviderBranchesQueryKey } from "../../files/_components/project-files-branch-filter";

function projectBranchesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-branches", organizationSlug, projectId] as const;
}

const NO_BRANCHES: ProjectBranchRecord[] = [];
const branchId = ({ id }: { id: string }) => id;

type BranchDialog = "new" | "title" | "sync" | "merge" | "delete";

export function ProjectBranchesPageContent({
  organizationSlug,
  projectId,
  canManage: mayManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const { copy } = useCopy();
  const createFailure = useFailureNotice();
  const protectFailure = useFailureNotice();
  const titleFailure = useFailureNotice();
  const mergeFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const isProviderProject = Boolean(parseProviderProjectId(projectId));
  const [filters, setFilters] = useState<BranchFilters>(EMPTY_BRANCH_FILTERS);
  useKeptFilters("branches", filters, setFilters);

  // The branch stays while its dialog closes, so that its name doesn't go before the dialog does.
  const [dialog, setDialog] = useState<{ name: BranchDialog; branch: ProjectBranch | null }>();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const isOpen = (name: BranchDialog) => isDialogOpen && dialog?.name === name;
  const closeDialog = () => setIsDialogOpen(false);
  function openDialog(name: BranchDialog, branch: ProjectBranch | null) {
    setDialog({ name, branch });
    setIsDialogOpen(true);
  }

  // Leaving the page stops asking how a create, sync or merge is doing. go-svc still finishes it.
  const waiting = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    waiting.current = controller;
    return () => controller.abort();
  }, []);

  const branchesQuery = useQuery({
    queryKey: projectBranchesQueryKey(organizationSlug, projectId),
    enabled: !isProviderProject && !loading,
    queryFn: () => client.projectBranch.list(organizationSlug, projectId),
  });
  // Only for the names and pictures in the list, so the page doesn't wait for it.
  const membersQuery = useQuery({
    queryKey: ["workspace-members", organizationSlug],
    enabled: !isProviderProject && !loading,
    queryFn: () => client.member.list(organizationSlug),
  });
  const members = membersQuery.data?.members;

  const records = useRemovedRow(branchesQuery.data?.branches ?? NO_BRANCHES, branchId);
  const branches = useMemo(() => {
    const people = new Map(
      members?.map(({ userId, displayName, email, avatarUrl }) => [
        userId,
        { id: userId, name: displayName.trim() || email, avatarUrl },
      ]),
    );
    return records.rows.map((record): ProjectBranch => ({
      ...record,
      createdBy: people.get(record.createdByUserId ?? "") ?? null,
    }));
  }, [members, records.rows]);
  const parent = (dialog?.branch && parentBranch(dialog.branch, branches)) ?? null;
  const loadingRows = useLoadingRows(
    `branches:${projectId}`,
    branchesQuery.isSuccess ? branches.length : null,
  );

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: projectBranchesQueryKey(organizationSlug, projectId),
      }),
      // The branch pickers of the Files page and the overview.
      queryClient.invalidateQueries({
        queryKey: projectProviderBranchesQueryKey(organizationSlug, projectId),
      }),
    ]);

  const createBranch = useMutation({
    onMutate: createFailure.clear,
    mutationFn: (branch: NewBranch) =>
      client.projectBranch.createAndWait(organizationSlug, projectId, branch, {
        signal: waiting.current?.signal,
      }),
    onSuccess: async (body) => {
      await invalidate();
      closeDialog();
      // Filters could hide the new branch.
      setFilters(EMPTY_BRANCH_FILTERS);
      done.show(intl.formatMessage(doneMarkMessages.created), body.branch.id);
    },
    onError: (error) => {
      if (waiting.current?.signal.aborted) {
        // Nothing failed. The list is read again when the person comes back.
        return invalidate();
      }
      const failed = intl.formatMessage(messages.createFailed);
      createFailure.show(failed, goSvcErrorMessage(error, failed));
    },
  });

  const protectBranch = useMutation({
    // The padlock shows at once, and goes again if the server says no.
    onMutate: async ({ branch, isProtected }) => {
      protectFailure.clear();
      const queryKey = projectBranchesQueryKey(organizationSlug, projectId);
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<typeof branchesQuery.data>(
        queryKey,
        (list) =>
          list && {
            ...list,
            branches: list.branches.map((record) =>
              record.id === branch.id ? { ...record, isProtected } : record,
            ),
          },
      );
    },
    mutationFn: ({ branch, isProtected }: { branch: ProjectBranch; isProtected: boolean }) =>
      client.projectBranch.update(organizationSlug, projectId, branch.name, { isProtected }),
    onSuccess: async (_body, { branch }) => {
      await invalidate();
      done.show(intl.formatMessage(doneMarkMessages.saved), branch.id);
    },
    onError: (error) => {
      const failed = intl.formatMessage(messages.protectFailed);
      protectFailure.show(failed, goSvcErrorMessage(error, failed));
      return invalidate();
    },
  });

  const saveTitle = useMutation({
    onMutate: titleFailure.clear,
    mutationFn: ({ branch, title }: { branch: ProjectBranch; title: string | null }) =>
      client.projectBranch.update(organizationSlug, projectId, branch.name, { title }),
    onSuccess: async (_body, { branch }) => {
      await invalidate();
      closeDialog();
      done.show(intl.formatMessage(doneMarkMessages.saved), branch.id);
    },
    onError: (error) => {
      const failed = intl.formatMessage(messages.titleFailed);
      titleFailure.show(failed, goSvcErrorMessage(error, failed));
    },
  });

  const syncBranch = useMutation({
    mutationFn: (branch: ProjectBranch) =>
      client.projectBranch.syncAndWait(
        organizationSlug,
        projectId,
        branch.name,
        { strategy: "use_base" },
        { signal: waiting.current?.signal },
      ),
    onSuccess: async (_body, branch) => {
      await invalidate();
      closeDialog();
      done.show(intl.formatMessage(messages.synced), branch.id);
    },
    // The dialog shows a failure. A sync that was left goes on, so the list is read again later.
    onError: () => (waiting.current?.signal.aborted ? invalidate() : undefined),
  });

  const deleteBranch = useMutation({
    mutationFn: (branch: ProjectBranch) =>
      client.projectBranch.delete(organizationSlug, projectId, branch.name),
    onSuccess: async (_body, branch) => {
      closeDialog();
      const deleted = records.rows.find(({ id }) => id === branch.id);
      if (deleted) {
        records.remove(deleted, intl.formatMessage(doneMarkMessages.deleted));
      }
      await invalidate();
    },
  });

  const branchToMerge = dialog?.name === "merge" ? dialog.branch : null;
  const mergePreviewQuery = useQuery({
    queryKey: [
      "project-branch-merge-preview",
      organizationSlug,
      projectId,
      branchToMerge?.name ?? "",
    ],
    enabled: isOpen("merge") && !loading,
    // The counts of an earlier look may be old, and people decide by them.
    gcTime: 0,
    queryFn: () =>
      client.projectBranch.previewMerge(organizationSlug, projectId, branchToMerge!.name),
  });

  const mergeBranch = useMutation({
    onMutate: mergeFailure.clear,
    mutationFn: ({ branch, merge }: { branch: ProjectBranch; merge: BranchMerge }) =>
      client.projectBranch.mergeAndWait(organizationSlug, projectId, branch.name, merge, {
        signal: waiting.current?.signal,
      }),
    onSuccess: async (_body, { branch }) => {
      await invalidate();
      closeDialog();
      done.show(intl.formatMessage(messages.mergedBadge), branch.id);
    },
    onError: (error) => {
      if (waiting.current?.signal.aborted) {
        return invalidate();
      }
      const failed = intl.formatMessage(messages.mergeFailed);
      mergeFailure.show(failed, goSvcErrorMessage(error, failed));
    },
  });

  const mergeCounts = useMemo(() => {
    if (!mergePreviewQuery.data) return null;
    const counts = { added: 0, changed: 0, conflicted: 0, removed: 0 };
    for (const { kind } of mergePreviewQuery.data.changes) counts[kind] += 1;
    return counts;
  }, [mergePreviewQuery.data]);

  const actions: BranchActions = {
    onNew: (from) => {
      createFailure.clear();
      openDialog("new", from ?? null);
    },
    onSync: (branch) => {
      syncBranch.reset();
      openDialog("sync", branch);
    },
    onMerge: (branch) => {
      mergeFailure.clear();
      openDialog("merge", branch);
    },
    onEditTitle: (branch) => {
      titleFailure.clear();
      openDialog("title", branch);
    },
    onProtectChange: (branch, isProtected) => protectBranch.mutate({ branch, isProtected }),
    onDelete: (branch) => {
      deleteBranch.reset();
      openDialog("delete", branch);
    },
  };
  // A project shared with the person may let them read branches but not change them.
  const canManage = mayManage && branchesQuery.data?.canManage !== false;
  const chosen = dialog?.branch ?? null;
  const basePath = `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/files`;

  return (
    <BranchesPage
      isProviderProject={isProviderProject}
      isLoading={loading || branchesQuery.isPending}
      loadError={
        branchesQuery.isError
          ? {
              description: goSvcErrorMessage(
                branchesQuery.error,
                intl.formatMessage(messages.loadFailed),
              ),
              onRetry: () => void branchesQuery.refetch(),
              retrying: branchesQuery.isFetching,
            }
          : undefined
      }
      loadingRows={loadingRows}
      branches={branches}
      filters={filters}
      onFiltersChange={setFilters}
      filesLink={(branch) => (
        <OrgNavLink
          href={
            branch.isDefault
              ? basePath
              : `${basePath}?${new URLSearchParams({ branch: branch.name })}`
          }
        />
      )}
      actions={canManage ? actions : null}
      onCopyName={async (branch) => {
        if (await copy(branch.name)) done.show(intl.formatMessage(messages.copied), branch.id);
      }}
      markAt={(id) => records.markAt(id) ?? done.markAt(id)}
      isRemoved={(id) => records.markAt(id) !== null}
      isNew={(id) => done.labelAt(id) === intl.formatMessage(doneMarkMessages.created)}
      rowFailure={({ id }) =>
        protectBranch.variables?.branch.id === id ? protectFailure.notice : null
      }
    >
      <NewBranchDialog
        open={isOpen("new")}
        onOpenChange={setIsDialogOpen}
        branches={branches}
        from={chosen ?? undefined}
        pending={createBranch.isPending}
        failure={createFailure.notice}
        onCreate={(branch) => createBranch.mutate(branch)}
      />
      <BranchTitleDialog
        open={isOpen("title")}
        onOpenChange={setIsDialogOpen}
        branch={chosen}
        pending={saveTitle.isPending}
        failure={titleFailure.notice}
        onSave={(title) => chosen && saveTitle.mutate({ branch: chosen, title })}
      />
      <SyncBranchDialog
        open={isOpen("sync")}
        onOpenChange={setIsDialogOpen}
        branch={chosen}
        parent={parent}
        pending={syncBranch.isPending}
        error={
          syncBranch.isError
            ? goSvcErrorMessage(syncBranch.error, intl.formatMessage(messages.syncFailed))
            : undefined
        }
        onConfirm={() => chosen && syncBranch.mutate(chosen)}
      />
      <MergeBranchDialog
        open={isOpen("merge")}
        onOpenChange={setIsDialogOpen}
        branch={chosen}
        parent={parent}
        counts={mergeCounts}
        countsError={
          mergePreviewQuery.isError
            ? {
                reason: goSvcErrorMessage(
                  mergePreviewQuery.error,
                  intl.formatMessage(messages.previewFailed),
                ),
                onRetry: () => void mergePreviewQuery.refetch(),
              }
            : undefined
        }
        pending={mergeBranch.isPending}
        failure={mergeFailure.notice}
        onMerge={(merge) => chosen && mergeBranch.mutate({ branch: chosen, merge })}
      />
      <DeleteBranchDialog
        open={isOpen("delete")}
        onOpenChange={setIsDialogOpen}
        branch={chosen}
        pending={deleteBranch.isPending}
        error={
          deleteBranch.isError
            ? goSvcErrorMessage(deleteBranch.error, intl.formatMessage(messages.deleteFailed))
            : undefined
        }
        onConfirm={() => chosen && deleteBranch.mutate(chosen)}
      />
    </BranchesPage>
  );
}
