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

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { ProjectBranchRecord } from "@/lib/go-svc/go-svc-project-branch-api";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { projectProviderBranchesQueryKey } from "../../files/_components/project-files-branch-filter";
import { branchesPageMessages as messages } from "@/packages/projects/managing-branches/branches-page.messages";
import type { ProjectBranch } from "@/packages/projects/managing-branches/project-branch";
import { BranchesPage } from "@/packages/projects/managing-branches/branches-page";

function projectBranchesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-branches", organizationSlug, projectId] as const;
}

const NO_BRANCHES: ProjectBranchRecord[] = [];
const branchName = (branch: ProjectBranchRecord) => branch.name;

export function ProjectBranchesPageContent({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const createFailure = useFailureNotice();
  const protectFailure = useFailureNotice();
  const mergeFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const isProviderProject = Boolean(parseProviderProjectId(projectId));
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [baseBranchName, setBaseBranchName] = useState(DEFAULT_PROJECT_BRANCH_NAME);
  const [mergeBranch, setMergeBranch] = useState<ProjectBranch | null>(null);
  const [mergeStrategy, setMergeStrategy] = useState<"use_branch" | "use_base">("use_base");
  const [propagateRemovals, setPropagateRemovals] = useState(false);
  const [syncBranchName, setSyncBranchName] = useState<string | null>(null);
  const [deleteBranchName, setDeleteBranchName] = useState<string | null>(null);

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

  const branchRows = useRemovedRow(branchesQuery.data?.branches ?? NO_BRANCHES, branchName);

  // The branch chosen to copy from may have been deleted or merged since.
  const copyFromBranchName = branchesQuery.data?.branches.some(
    (branch) => branch.name === baseBranchName && branch.status === "active",
  )
    ? baseBranchName
    : DEFAULT_PROJECT_BRANCH_NAME;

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
    mutationFn: () =>
      client.projectBranch.createAndWait(
        organizationSlug,
        projectId,
        { name, title: title.trim() || null, baseBranchName: copyFromBranchName },
        { signal: waiting.current?.signal },
      ),
    onSuccess: async (body) => {
      setName("");
      setTitle("");
      await invalidate();
      done.show(intl.formatMessage(doneMarkMessages.created), body.branch.name);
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

  const updateBranch = useMutation({
    onMutate: protectFailure.clear,
    mutationFn: (input: { name: string; isProtected: boolean }) =>
      client.projectBranch.update(organizationSlug, projectId, input.name, {
        isProtected: input.isProtected,
      }),
    onSuccess: invalidate,
    onError: (error) => {
      const failed = intl.formatMessage(messages.protectFailed);
      protectFailure.show(failed, goSvcErrorMessage(error, failed));
    },
  });

  const syncBranch = useMutation({
    mutationFn: (branchName: string) =>
      client.projectBranch.syncAndWait(
        organizationSlug,
        projectId,
        branchName,
        { strategy: "use_base" },
        { signal: waiting.current?.signal },
      ),
    onSuccess: async (body) => {
      setSyncBranchName(null);
      await invalidate();
      done.show(intl.formatMessage(messages.synced), body.branch.name);
    },
    // The dialog shows a failure. A sync that was left goes on, so the list is read again later.
    onError: () => (waiting.current?.signal.aborted ? invalidate() : undefined),
  });

  const deleteBranch = useMutation({
    mutationFn: async (branchName: string) => {
      await client.projectBranch.delete(organizationSlug, projectId, branchName);
      return branchName;
    },
    onSuccess: async (name) => {
      setDeleteBranchName(null);
      const deleted = branchRows.rows.find((branch) => branch.name === name);
      if (deleted) {
        branchRows.remove(deleted, intl.formatMessage(doneMarkMessages.deleted));
      }
      await invalidate();
    },
  });

  const mergePreviewQuery = useQuery({
    queryKey: [
      "project-branch-merge-preview",
      organizationSlug,
      projectId,
      mergeBranch?.name ?? "",
    ],
    enabled: Boolean(mergeBranch) && !loading,
    queryFn: () =>
      client.projectBranch.previewMerge(organizationSlug, projectId, mergeBranch!.name),
  });

  const mergeBranchMutation = useMutation({
    onMutate: mergeFailure.clear,
    mutationFn: (branchName: string) =>
      client.projectBranch.mergeAndWait(
        organizationSlug,
        projectId,
        branchName,
        { strategy: mergeStrategy, propagateRemovals },
        { signal: waiting.current?.signal },
      ),
    onSuccess: async (_body, mergedName) => {
      setMergeBranch(null);
      await invalidate();
      done.show(intl.formatMessage(messages.mergedBadge), mergedName);
    },
    onError: (error) => {
      if (waiting.current?.signal.aborted) {
        return invalidate();
      }
      const failed = intl.formatMessage(messages.mergeFailed);
      mergeFailure.show(failed, goSvcErrorMessage(error, failed));
    },
  });

  const previewCounts = useMemo(() => {
    const changes = mergePreviewQuery.data?.changes ?? [];
    return {
      added: changes.filter((change) => change.kind === "added").length,
      changed: changes.filter((change) => change.kind === "changed").length,
      conflicted: changes.filter((change) => change.kind === "conflicted").length,
      removed: changes.filter((change) => change.kind === "removed").length,
    };
  }, [mergePreviewQuery.data]);

  return (
    <BranchesPage
      // A project shared with the person may let them read branches but not change them.
      canManage={canManage && branchesQuery.data?.canManage !== false}
      isProviderProject={isProviderProject}
      isLoading={(!isProviderProject && loading) || branchesQuery.isLoading}
      isError={branchesQuery.isError}
      errorMessage={
        branchesQuery.isError
          ? goSvcErrorMessage(branchesQuery.error, intl.formatMessage(messages.loadFailed))
          : undefined
      }
      branches={branchRows.rows}
      deletedMarkAt={branchRows.markAt}
      done={done}
      name={name}
      title={title}
      baseBranchName={copyFromBranchName}
      onNameChange={setName}
      onTitleChange={setTitle}
      onBaseBranchNameChange={setBaseBranchName}
      onCreate={() => createBranch.mutate()}
      isCreating={createBranch.isPending}
      createFailure={createFailure.notice}
      onProtectChange={(input) => updateBranch.mutate(input)}
      protectFailure={
        updateBranch.variables
          ? { branchName: updateBranch.variables.name, notice: protectFailure.notice }
          : undefined
      }
      onSync={setSyncBranchName}
      syncBranch={syncBranchName}
      onCloseSync={() => {
        setSyncBranchName(null);
        syncBranch.reset();
      }}
      syncError={
        syncBranch.isError
          ? goSvcErrorMessage(syncBranch.error, intl.formatMessage(messages.syncFailed))
          : undefined
      }
      onConfirmSync={() => syncBranchName && syncBranch.mutate(syncBranchName)}
      isSyncing={syncBranch.isPending}
      onDelete={setDeleteBranchName}
      deleteBranch={deleteBranchName}
      onCloseDelete={() => {
        setDeleteBranchName(null);
        deleteBranch.reset();
      }}
      deleteError={
        deleteBranch.isError
          ? goSvcErrorMessage(deleteBranch.error, intl.formatMessage(messages.deleteFailed))
          : undefined
      }
      onConfirmDelete={() => deleteBranchName && deleteBranch.mutate(deleteBranchName)}
      isDeleting={deleteBranch.isPending}
      mergeBranch={mergeBranch}
      mergeStrategy={mergeStrategy}
      onMergeStrategyChange={setMergeStrategy}
      onOpenMerge={(branch) => {
        setMergeStrategy("use_base");
        setPropagateRemovals(false);
        mergeFailure.clear();
        setMergeBranch(branch);
      }}
      onCloseMerge={() => {
        // The dialog is where a merge that takes minutes says how it ended.
        if (!mergeBranchMutation.isPending) {
          setMergeBranch(null);
        }
      }}
      onConfirmMerge={() => mergeBranch && mergeBranchMutation.mutate(mergeBranch.name)}
      isMerging={mergeBranchMutation.isPending}
      mergeFailure={mergeFailure.notice}
      isMergePreviewLoading={mergePreviewQuery.isLoading}
      previewCounts={previewCounts}
      propagateRemovals={propagateRemovals}
      onPropagateRemovalsChange={setPropagateRemovals}
    />
  );
}
