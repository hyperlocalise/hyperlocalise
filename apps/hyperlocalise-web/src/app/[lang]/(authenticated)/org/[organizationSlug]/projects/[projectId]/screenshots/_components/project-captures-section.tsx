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
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { contextCoverageQueryKey } from "@/components/visual-context/context-coverage-card";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  uploadPreviewBundle,
  type PreviewBundleUploadError,
} from "@/lib/visual-context/preview-bundle-upload";
import type {
  ProjectCapture,
  ProjectCaptureListResponse,
} from "@/lib/visual-context/project-captures.types";

import { ProjectCaptureBindingsDialog } from "./project-capture-bindings-dialog";
import {
  ProjectCapturesSectionView,
  type ProjectCaptureUploadRow,
} from "./project-captures-section-view";
import { projectCapturesSectionMessages as messages } from "./project-captures-section.messages";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

const SEARCH_DEBOUNCE_MS = 300;
const UPLOAD_CONCURRENCY = 3;

export const projectCapturesQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-captures", organizationSlug, projectId] as const;

const UPLOAD_ERRORS: Record<PreviewBundleUploadError["code"], ProjectCaptureUploadRow["error"]> = {
  too_large: "errorTooLarge",
  not_a_bundle: "errorNotBundle",
  manifest_invalid: "errorManifestInvalid",
  capture_mismatch: "errorMismatch",
  bundle_invalid: "errorInvalid",
};

let nextUploadId = 0;

export function ProjectCapturesSection({
  organizationSlug,
  projectId,
  branch,
  onSearchKeys,
}: {
  organizationSlug: string;
  projectId: string;
  branch: string;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [uploads, setUploads] = useState<ProjectCaptureUploadRow[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bindingsCapture, setBindingsCapture] = useState<ProjectCapture | null>(null);
  const [pendingNodeId, setPendingNodeId] = useState<string | null>(null);
  const branchQuery = branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {};

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // A new branch lists other captures; close what belonged to the old one.
  useEffect(() => {
    setBindingsCapture(null);
  }, [branch]);

  const listQuery = { ...branchQuery, ...(debouncedSearch ? { q: debouncedSearch } : {}) };
  const capturesQuery = useQuery({
    queryKey: [...projectCapturesQueryKey(organizationSlug, projectId), listQuery],
    // Keep the old list while a search loads, but never another branch's: its cards would
    // act on captures of that branch.
    placeholderData: (previous: ProjectCaptureListResponse | undefined, previousQuery) =>
      (previousQuery?.queryKey[3] as { branch?: string } | undefined)?.branch === listQuery.branch
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
      client.cat.listVisualContextCaptures(organizationSlug, projectId, listQuery, { signal }),
  });
  const captures = capturesQuery.data?.captures ?? [];
  const canManage = capturesQuery.data?.canManage ?? false;

  const revisionId = bindingsCapture?.latest?.id ?? null;
  const bindingsQuery = useQuery({
    queryKey: ["project-capture-bindings", organizationSlug, projectId, revisionId],
    enabled: revisionId !== null,
    queryFn: ({ signal }) =>
      client.cat.visualContextRevisionBindings(organizationSlug, projectId, revisionId ?? "", {
        signal,
      }),
  });

  const invalidate = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: projectCapturesQueryKey(organizationSlug, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: contextCoverageQueryKey(organizationSlug, projectId),
        }),
      ]),
    [queryClient, organizationSlug, projectId],
  );

  const updateRow = (row: ProjectCaptureUploadRow) =>
    setUploads((current) => current.map((item) => (item.id === row.id ? row : item)));

  const onUploadFiles = (files: File[], replace?: ProjectCapture) => {
    const rows = files.map<ProjectCaptureUploadRow>((file) => {
      nextUploadId += 1;
      return { id: `preview-upload-${nextUploadId}`, name: file.name, status: "queued" };
    });
    setUploads((current) => [...current, ...rows]);
    // Ask for the branch's captures of each screen: the list on the page can be filtered
    // or cut short, and a capture it hides would otherwise be added again as a manual one.
    const uploadBranchQuery = branchQuery;
    const findCaptures = async (screenId: string, signal?: AbortSignal) => {
      const body = await client.cat.listVisualContextCaptures(
        organizationSlug,
        projectId,
        { ...uploadBranchQuery, screenId },
        { signal },
      );
      return body.captures;
    };
    void mapWithConcurrency(
      rows.map((row, index) => ({ row, file: files[index]! })),
      UPLOAD_CONCURRENCY,
      async ({ row, file }) => {
        updateRow({ ...row, status: "uploading" });
        try {
          const result = await uploadPreviewBundle({
            client,
            organizationSlug,
            projectId,
            file,
            findCaptures,
            replace,
            ...uploadBranchQuery,
          });
          if (isErr(result)) {
            updateRow({
              ...row,
              status: "failed",
              error: UPLOAD_ERRORS[result.error.code],
              ...(result.error.code === "bundle_invalid"
                ? { problems: result.error.problems }
                : {}),
            });
            return;
          }
          updateRow({ ...row, status: "done", unresolvedCount: result.value.unresolved.length });
        } catch (error) {
          updateRow({
            ...row,
            status: "failed",
            error: "errorGeneric",
            message: goSvcErrorMessage(error, intl.formatMessage(messages.errorGeneric)),
          });
        }
      },
    ).then(() => invalidate());
  };

  const onDelete = async (capture: ProjectCapture) => {
    setIsDeleting(true);
    try {
      await client.cat.deleteVisualContextCapture(organizationSlug, projectId, capture.id);
      toast.success(intl.formatMessage(messages.deleted));
      await invalidate();
      return true;
    } catch (error) {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.deleteFailed)));
      return false;
    } finally {
      setIsDeleting(false);
    }
  };

  // Each reply holds every node of the revision. Saving one binding at a time keeps an
  // older reply from replacing a newer one in the cache.
  const savingBinding = useRef(false);
  const onBind = async (nodeId: string, translationKeyId: string | null) => {
    if (!revisionId || savingBinding.current) return;
    savingBinding.current = true;
    setPendingNodeId(nodeId);
    try {
      const body = await client.cat.setVisualContextNodeBinding(
        organizationSlug,
        projectId,
        revisionId,
        { nodeId, translationKeyId },
      );
      queryClient.setQueryData(
        ["project-capture-bindings", organizationSlug, projectId, revisionId],
        body,
      );
      void invalidate();
    } catch (error) {
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.bindFailed)));
    } finally {
      savingBinding.current = false;
      setPendingNodeId(null);
    }
  };

  return (
    <>
      <ProjectCapturesSectionView
        // A new branch starts the view afresh, dropping the delete and replace targets of
        // the old one.
        key={branch}
        captures={captures}
        truncated={capturesQuery.data?.truncated ?? false}
        canManage={canManage}
        isLoading={capturesQuery.isPending}
        isError={capturesQuery.isError}
        onRetry={() => void capturesQuery.refetch()}
        search={search}
        onSearchChange={setSearch}
        uploads={uploads}
        onUploadFiles={onUploadFiles}
        onClearUploads={() =>
          setUploads((current) =>
            current.filter((row) => row.status === "queued" || row.status === "uploading"),
          )
        }
        onOpenBindings={setBindingsCapture}
        onDelete={onDelete}
        isDeleting={isDeleting}
      />
      <ProjectCaptureBindingsDialog
        open={bindingsCapture !== null}
        onOpenChange={(open) => {
          if (!open) setBindingsCapture(null);
        }}
        name={bindingsCapture?.title?.trim() || bindingsCapture?.screenId || ""}
        branchName={bindingsQuery.data?.revision.branchName ?? branch}
        nodes={bindingsQuery.data?.nodes}
        isLoading={bindingsQuery.isPending}
        isError={bindingsQuery.isError}
        canChange={Boolean(bindingsQuery.data?.canManage) && !bindingsCapture?.inherited}
        inherited={Boolean(bindingsCapture?.inherited)}
        pendingNodeId={pendingNodeId}
        onBind={(nodeId, translationKeyId) => void onBind(nodeId, translationKeyId)}
        onSearchKeys={onSearchKeys}
      />
    </>
  );
}
