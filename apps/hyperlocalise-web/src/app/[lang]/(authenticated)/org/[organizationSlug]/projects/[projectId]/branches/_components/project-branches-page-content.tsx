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
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { ProjectBranchRecord } from "@/lib/go-svc/go-svc-project-branch-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { projectProviderBranchesQueryKey } from "../../files/_components/project-files-branch-filter";
import { projectBranchesPageContentMessages as messages } from "./project-branches-page-content.messages";
import { ProjectBranchesPageContentView } from "./project-branches-page-content-view";

function projectBranchesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-branches", organizationSlug, projectId] as const;
}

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
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const isProviderProject = Boolean(parseProviderProjectId(projectId));
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [baseBranchName, setBaseBranchName] = useState(DEFAULT_PROJECT_BRANCH_NAME);
  const [mergeBranch, setMergeBranch] = useState<ProjectBranchRecord | null>(null);
  const [mergeStrategy, setMergeStrategy] = useState<"use_branch" | "use_base">("use_base");
  const [propagateRemovals, setPropagateRemovals] = useState(false);
  const [syncBranchName, setSyncBranchName] = useState<string | null>(null);
  const [deleteBranchName, setDeleteBranchName] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: projectBranchesQueryKey(organizationSlug, projectId),
    enabled: !isProviderProject && !loading,
    queryFn: () => client.projectBranch.list(organizationSlug, projectId),
  });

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
    mutationFn: () =>
      client.projectBranch.create(organizationSlug, projectId, {
        name,
        title: title.trim() || null,
        baseBranchName: copyFromBranchName,
      }),
    onSuccess: async (body) => {
      setName("");
      setTitle("");
      await invalidate();
      toast.success(intl.formatMessage(messages.createSuccess, { name: body.branch.name }));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)));
    },
  });

  const updateBranch = useMutation({
    mutationFn: (input: { name: string; isProtected: boolean }) =>
      client.projectBranch.update(organizationSlug, projectId, input.name, {
        isProtected: input.isProtected,
      }),
    onSuccess: invalidate,
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)));
    },
  });

  const syncBranch = useMutation({
    mutationFn: (branchName: string) =>
      client.projectBranch.sync(organizationSlug, projectId, branchName, {
        strategy: "use_base",
      }),
    onSuccess: async (body) => {
      setSyncBranchName(null);
      await invalidate();
      toast.success(intl.formatMessage(messages.syncSuccess, { name: body.branch.name }));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)));
    },
  });

  const deleteBranch = useMutation({
    mutationFn: async (branchName: string) => {
      await client.projectBranch.delete(organizationSlug, projectId, branchName);
      return branchName;
    },
    onSuccess: async (branchName) => {
      setDeleteBranchName(null);
      await invalidate();
      toast.success(intl.formatMessage(messages.deleteSuccess, { name: branchName }));
    },
    onError: (error) => {
      // The refusals (protected, or has child branches) need a change on the page first.
      setDeleteBranchName(null);
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)));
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
    mutationFn: async () => {
      if (!mergeBranch) {
        throw new Error(intl.formatMessage(messages.loadFailed));
      }
      return client.projectBranch.merge(organizationSlug, projectId, mergeBranch.name, {
        strategy: mergeStrategy,
        propagateRemovals,
      });
    },
    onSuccess: async () => {
      const mergedName = mergeBranch?.name ?? "";
      setMergeBranch(null);
      await invalidate();
      toast.success(intl.formatMessage(messages.mergeSuccess, { name: mergedName }));
    },
    onError: (error) => {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)));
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
    <ProjectBranchesPageContentView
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
      branches={branchesQuery.data?.branches ?? []}
      name={name}
      title={title}
      baseBranchName={copyFromBranchName}
      onNameChange={setName}
      onTitleChange={setTitle}
      onBaseBranchNameChange={setBaseBranchName}
      onCreate={() => createBranch.mutate()}
      isCreating={createBranch.isPending}
      onProtectChange={(input) => updateBranch.mutate(input)}
      onSync={setSyncBranchName}
      syncBranch={syncBranchName}
      onCloseSync={() => setSyncBranchName(null)}
      onConfirmSync={() => syncBranchName && syncBranch.mutate(syncBranchName)}
      isSyncing={syncBranch.isPending}
      onDelete={setDeleteBranchName}
      deleteBranch={deleteBranchName}
      onCloseDelete={() => setDeleteBranchName(null)}
      onConfirmDelete={() => deleteBranchName && deleteBranch.mutate(deleteBranchName)}
      isDeleting={deleteBranch.isPending}
      mergeBranch={mergeBranch}
      mergeStrategy={mergeStrategy}
      onMergeStrategyChange={setMergeStrategy}
      onOpenMerge={(branch) => {
        setMergeStrategy("use_base");
        setPropagateRemovals(false);
        setMergeBranch(branch);
      }}
      onCloseMerge={() => setMergeBranch(null)}
      onConfirmMerge={() => mergeBranchMutation.mutate()}
      isMerging={mergeBranchMutation.isPending}
      isMergePreviewLoading={mergePreviewQuery.isLoading}
      previewCounts={previewCounts}
      propagateRemovals={propagateRemovals}
      onPropagateRemovalsChange={setPropagateRemovals}
    />
  );
}
