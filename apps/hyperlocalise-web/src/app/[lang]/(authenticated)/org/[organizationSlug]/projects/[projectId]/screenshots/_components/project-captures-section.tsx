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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { contextCoverageQueryKey } from "@/components/visual-context/context-coverage-card";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  uploadPreviewBundle,
  type PreviewBundleUploadError,
} from "@/lib/visual-context/preview-bundle-upload";
import { progressOfBytes } from "@/components/ui/file-progress";
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import type {
  ProjectCaptureListResponse,
  ProjectCaptureUnresolvedKey,
  ProjectCaptureVideoDecisionResponse,
  ProjectCaptureVideoResponse,
} from "@/lib/visual-context/project-captures.types";
import type {
  ProjectCapture,
  ProjectCaptureVideo,
  ProjectCaptureVideoSearch,
} from "@/packages/screenshots/describing-screenshots/capture";
import {
  isVideoCaptureFile,
  uploadVideoCapture,
  type VideoCaptureUploadError,
} from "@/lib/visual-context/video-capture-upload";
import { startVideoScan } from "@/lib/visual-context/video-scan-frames";
import type { VideoScanProgress } from "@/packages/screenshots/describing-screenshots/capture";

import { CaptureBindingsDialog } from "@/packages/screenshots/managing-captures/capture-bindings-dialog";
import { CaptureVideoDialog } from "@/packages/screenshots/timing-video-strings/capture-video-dialog";
import { captureVideoDialogMessages } from "@/packages/screenshots/timing-video-strings/capture-video-dialog.messages";
import { isVideoScanRunning } from "@/packages/screenshots/timing-video-strings/capture-video-suggestions";
import { captureVideoSuggestionsMessages } from "@/packages/screenshots/timing-video-strings/capture-video-suggestions.messages";
import {
  CapturesSection,
  type ProjectCaptureUploadRow,
} from "@/packages/screenshots/managing-captures/captures-section";
import { capturesSectionMessages as messages } from "@/packages/screenshots/managing-captures/captures-section.messages";
import type { ProjectScreenshotKeyOption } from "@/packages/screenshots/matching-strings/match-strings-dialog";

const SEARCH_DEBOUNCE_MS = 300;
const UPLOAD_CONCURRENCY = 3;
const VIDEO_SEARCH_POLL_MS = 3000;

const NO_CAPTURES: ProjectCapture[] = [];
const captureId = (capture: ProjectCapture) => capture.id;

export const projectCapturesQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-captures", organizationSlug, projectId] as const;

const UPLOAD_ERRORS: Record<
  PreviewBundleUploadError["code"] | VideoCaptureUploadError["code"],
  ProjectCaptureUploadRow["error"]
> = {
  too_large: "errorTooLarge",
  not_a_bundle: "errorNotBundle",
  manifest_invalid: "errorManifestInvalid",
  capture_mismatch: "errorMismatch",
  bundle_invalid: "errorInvalid",
  video_too_large: "errorVideoTooLarge",
  video_unreadable: "errorVideoUnreadable",
  video_size_mismatch: "errorVideoSizeMismatch",
  video_invalid: "errorVideoInvalid",
};

let nextUploadId = 0;

export function ProjectCapturesSection({
  organizationSlug,
  projectId,
  branch,
  sourceLocale,
  onSearchKeys,
}: {
  organizationSlug: string;
  projectId: string;
  branch: string;
  /** The language recordings are made in; null while the project loads. */
  sourceLocale: string | null;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
}) {
  const intl = useIntl();
  const bindFailure = useFailureNotice();
  const videoFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [uploads, setUploads] = useState<ProjectCaptureUploadRow[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bindingsCapture, setBindingsCapture] = useState<ProjectCapture | null>(null);
  const [videoCapture, setVideoCapture] = useState<ProjectCapture | null>(null);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [pendingNodeId, setPendingNodeId] = useState<string | null>(null);
  const branchQuery = branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {};

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // A new branch lists other captures; close what belonged to the old one.
  useEffect(() => {
    setBindingsCapture(null);
    setVideoCapture(null);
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
  const captureRows = useRemovedRow(capturesQuery.data?.captures ?? NO_CAPTURES, captureId, branch);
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

  const videoRevisionId = videoCapture?.latest?.id ?? null;
  const videoQuery = useQuery({
    queryKey: ["project-capture-video", organizationSlug, projectId, videoRevisionId],
    enabled: videoRevisionId !== null,
    // The links in the reply expire, and new ones would restart the player: ask again only
    // when the dialog opens or the person does.
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) =>
      client.cat.visualContextVideo(
        organizationSlug,
        projectId,
        videoRevisionId ?? "",
        {},
        { signal },
      ),
  });

  const canChangeVideo = Boolean(videoQuery.data?.canManage) && !videoCapture?.inherited;
  const suggestionsQueryKey = [
    "project-capture-video-suggestions",
    organizationSlug,
    projectId,
    videoRevisionId,
  ];
  const suggestionsQuery = useQuery<ProjectCaptureVideoSearch>({
    queryKey: suggestionsQueryKey,
    enabled: videoRevisionId !== null && canChangeVideo,
    // Another person, or this one before closing the window, may have decided or searched since.
    staleTime: 0,
    refetchInterval: (query) =>
      isVideoScanRunning(query.state.data) ? VIDEO_SEARCH_POLL_MS : false,
    queryFn: ({ signal }) =>
      client.cat.visualContextVideoSuggestions(organizationSlug, projectId, videoRevisionId ?? "", {
        signal,
      }),
  });
  const [videoScanProgress, setVideoScanProgress] = useState<VideoScanProgress | null>(null);
  const videoScan = useRef<AbortController | null>(null);
  // The browser reads the recording, so closing its window stops that.
  useEffect(
    () => () => {
      videoScan.current?.abort();
      videoScan.current = null;
      setVideoScanProgress(null);
    },
    [videoRevisionId],
  );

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
      return {
        id: `preview-upload-${nextUploadId}`,
        name: file.name,
        size: file.size,
        progress: { state: "waiting" },
      };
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
        const onSent: SentBytes = (sent, total) =>
          updateRow({ ...row, progress: progressOfBytes(sent, total) });
        onSent(0, 1);
        try {
          const target = {
            client,
            organizationSlug,
            projectId,
            file,
            onSent,
            ...uploadBranchQuery,
          };
          if (isVideoCaptureFile(file) && !sourceLocale) {
            updateRow({ ...row, progress: { state: "failed" }, error: "errorNoSourceLocale" });
            return;
          }
          const result: Result<
            { revisionId: string; unresolved?: ProjectCaptureUnresolvedKey[] },
            PreviewBundleUploadError | VideoCaptureUploadError
          > = isVideoCaptureFile(file)
            ? await uploadVideoCapture({ ...target, locale: sourceLocale ?? "", replace })
            : await uploadPreviewBundle({ ...target, findCaptures, replace });
          if (isErr(result)) {
            updateRow({
              ...row,
              progress: { state: "failed" },
              error: UPLOAD_ERRORS[result.error.code],
              ...("problems" in result.error ? { problems: result.error.problems } : {}),
            });
            return;
          }
          updateRow({
            ...row,
            progress: { state: "done" },
            unresolvedCount: result.value.unresolved?.length ?? 0,
          });
        } catch (error) {
          updateRow({
            ...row,
            progress: { state: "failed" },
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
      captureRows.remove(capture, intl.formatMessage(doneMarkMessages.deleted));
      await invalidate();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.deleteFailed)), {
        cause: error,
      });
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
    bindFailure.clear();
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
      const title = intl.formatMessage(messages.bindFailed);
      bindFailure.show(title, goSvcErrorMessage(error, title));
    } finally {
      savingBinding.current = false;
      setPendingNodeId(null);
    }
  };

  const videoQueryKey = ["project-capture-video", organizationSlug, projectId, videoRevisionId];
  // One change at a time, so an older reply never replaces a newer list.
  const savingVideo = useRef(false);
  const changeVideo = async (change: () => Promise<void>) => {
    if (savingVideo.current) return;
    savingVideo.current = true;
    videoFailure.clear();
    setIsSavingVideo(true);
    try {
      await change();
      void invalidate();
    } catch (error) {
      const title = intl.formatMessage(captureVideoDialogMessages.changeFailed);
      videoFailure.show(title, goSvcErrorMessage(error, title));
    } finally {
      savingVideo.current = false;
      setIsSavingVideo(false);
    }
  };
  /** Changes the loaded video but keeps its links, so the player does not start again. */
  const updateVideo = (changes: Partial<ProjectCaptureVideo>) =>
    queryClient.setQueryData<ProjectCaptureVideoResponse>(videoQueryKey, (current) =>
      current ? { ...current, video: { ...current.video, ...changes } } : current,
    );

  const onSearchVideo = async () => {
    if (!videoRevisionId || videoScan.current) return;
    const controller = new AbortController();
    videoScan.current = controller;
    videoFailure.clear();
    setVideoScanProgress({ phase: "reading", completed: 0, total: 0 });
    const failedTitle = intl.formatMessage(captureVideoSuggestionsMessages.failed);
    try {
      const result = await startVideoScan({
        client,
        organizationSlug,
        projectId,
        revisionId: videoRevisionId,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) setVideoScanProgress(progress);
        },
      });
      if (controller.signal.aborted) return;
      if (isErr(result)) {
        videoFailure.show(
          failedTitle,
          intl.formatMessage(captureVideoSuggestionsMessages.videoUnreadable),
        );
        return;
      }
      queryClient.setQueryData<ProjectCaptureVideoSearch>(suggestionsQueryKey, (current) =>
        current ? { ...current, scan: result.value } : current,
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      videoFailure.show(failedTitle, goSvcErrorMessage(error, failedTitle));
      void queryClient.invalidateQueries({ queryKey: suggestionsQueryKey });
    } finally {
      if (videoScan.current === controller) {
        videoScan.current = null;
        setVideoScanProgress(null);
      }
    }
  };
  const decideOnSuggestions = (
    decide: (revisionId: string) => Promise<ProjectCaptureVideoDecisionResponse>,
  ) =>
    changeVideo(async () => {
      try {
        const { ranges, suggestions } = await decide(videoRevisionId ?? "");
        // A reply that is still on its way can hold the old list.
        await queryClient.cancelQueries({ queryKey: suggestionsQueryKey });
        updateVideo({ ranges });
        queryClient.setQueryData<ProjectCaptureVideoSearch>(suggestionsQueryKey, (current) =>
          current ? { ...current, suggestions } : current,
        );
      } catch (error) {
        // Someone else may have decided first: show what is left.
        void queryClient.invalidateQueries({ queryKey: suggestionsQueryKey });
        throw error;
      }
    });

  return (
    <>
      <CapturesSection
        // A new branch starts the view afresh, dropping the delete and replace targets of
        // the old one.
        key={branch}
        captures={captureRows.rows}
        deletedMarkAt={captureRows.markAt}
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
            current.filter(
              ({ progress }) => progress.state !== "done" && progress.state !== "failed",
            ),
          )
        }
        onOpenBindings={(capture) => {
          bindFailure.clear();
          setBindingsCapture(capture);
        }}
        onOpenVideo={(capture) => {
          videoFailure.clear();
          setVideoCapture(capture);
        }}
        onDelete={onDelete}
        isDeleting={isDeleting}
      />
      <CaptureBindingsDialog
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
        failure={bindFailure.notice}
        onBind={(nodeId, translationKeyId) => void onBind(nodeId, translationKeyId)}
        onSearchKeys={onSearchKeys}
      />
      <CaptureVideoDialog
        open={videoCapture !== null}
        onOpenChange={(open) => {
          if (!open) setVideoCapture(null);
        }}
        name={videoCapture?.title?.trim() || videoCapture?.screenId || ""}
        video={videoQuery.data?.video}
        isLoading={videoQuery.isPending}
        isError={videoQuery.isError}
        onReload={() => void videoQuery.refetch()}
        canChange={canChangeVideo}
        inherited={Boolean(videoCapture?.inherited)}
        isSaving={isSavingVideo}
        failure={videoFailure.notice}
        suggestions={
          suggestionsQuery.data
            ? {
                search: suggestionsQuery.data,
                progress: videoScanProgress,
                onSearch: () => void onSearchVideo(),
                onStop: () => videoScan.current?.abort(),
                onAccept: (accepted) =>
                  void decideOnSuggestions((revisionId) =>
                    client.cat.acceptVisualContextVideoSuggestions(
                      organizationSlug,
                      projectId,
                      revisionId,
                      { suggestions: accepted },
                    ),
                  ),
                onDismiss: (suggestionId) =>
                  void decideOnSuggestions((revisionId) =>
                    client.cat.dismissVisualContextVideoSuggestion(
                      organizationSlug,
                      projectId,
                      revisionId,
                      suggestionId,
                    ),
                  ),
              }
            : undefined
        }
        onAddRange={(range) =>
          void changeVideo(async () => {
            updateVideo(
              await client.cat.addVisualContextVideoRange(
                organizationSlug,
                projectId,
                videoRevisionId ?? "",
                range,
              ),
            );
          })
        }
        onRemoveRange={(rangeId) =>
          void changeVideo(async () => {
            updateVideo(
              await client.cat.deleteVisualContextVideoRange(
                organizationSlug,
                projectId,
                videoRevisionId ?? "",
                rangeId,
              ),
            );
          })
        }
        onSetCaptions={(sourcePath) =>
          void changeVideo(async () => {
            await client.cat.setVisualContextCaptions(
              organizationSlug,
              projectId,
              videoCapture?.id ?? "",
              { sourcePath },
            );
            const { video } = await client.cat.visualContextVideo(
              organizationSlug,
              projectId,
              videoRevisionId ?? "",
            );
            updateVideo({ captions: video.captions });
          })
        }
        onSearchKeys={onSearchKeys}
      />
    </>
  );
}
