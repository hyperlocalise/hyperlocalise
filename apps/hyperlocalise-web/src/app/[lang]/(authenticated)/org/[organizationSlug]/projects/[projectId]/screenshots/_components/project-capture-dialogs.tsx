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
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isErr } from "@/lib/primitives/result/results";
import type {
  ProjectCaptureVideoDecisionResponse,
  ProjectCaptureVideoResponse,
} from "@/lib/visual-context/project-captures.types";
import { startVideoScan } from "@/lib/visual-context/video-scan-frames";
import type {
  ProjectCapture,
  ProjectCaptureVideo,
  ProjectCaptureVideoSearch,
  VideoScanProgress,
} from "@/packages/screenshots/describing-screenshots/capture";
import { CaptureBindingsDialog } from "@/packages/screenshots/managing-captures/capture-bindings-dialog";
import { capturesMessages } from "@/packages/screenshots/managing-captures/captures.messages";
import type { ProjectScreenshotKeyOption } from "@/packages/screenshots/matching-strings/match-strings-dialog";
import { CaptureVideoDialog } from "@/packages/screenshots/timing-video-strings/capture-video-dialog";
import { captureVideoDialogMessages } from "@/packages/screenshots/timing-video-strings/capture-video-dialog.messages";
import { isVideoScanRunning } from "@/packages/screenshots/timing-video-strings/capture-video-suggestions";
import { captureVideoSuggestionsMessages } from "@/packages/screenshots/timing-video-strings/capture-video-suggestions.messages";

import { projectCaptureBindingsQueryKey, useInvalidateGallery } from "./project-gallery-query-keys";

const VIDEO_SEARCH_POLL_MS = 3000;

/** The window over the page for one capture, if any. */
export type OpenCaptureDialog = { dialog: "strings" | "video"; capture: ProjectCapture } | null;

/** Where the places of an HTML preview get their strings, and where a video plays and is timed. */
export function ProjectCaptureDialogs({
  organizationSlug,
  projectId,
  branch,
  open,
  onClose,
  onSearchKeys,
}: {
  organizationSlug: string;
  projectId: string;
  branch: string;
  open: OpenCaptureDialog;
  onClose: () => void;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
}) {
  const intl = useIntl();
  const bindFailure = useFailureNotice();
  const videoFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const invalidateGallery = useInvalidateGallery(organizationSlug, projectId);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [pendingNodeId, setPendingNodeId] = useState<string | null>(null);
  const bindingsCapture = open?.dialog === "strings" ? open.capture : null;
  const videoCapture = open?.dialog === "video" ? open.capture : null;
  const { clear: clearBindFailure } = bindFailure;
  const { clear: clearVideoFailure } = videoFailure;
  useEffect(() => {
    clearBindFailure();
    clearVideoFailure();
  }, [open, clearBindFailure, clearVideoFailure]);

  const revisionId = bindingsCapture?.latest?.id ?? null;
  const bindingsQuery = useQuery({
    queryKey: projectCaptureBindingsQueryKey(organizationSlug, projectId, revisionId),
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
        projectCaptureBindingsQueryKey(organizationSlug, projectId, revisionId),
        body,
      );
      void invalidateGallery();
    } catch (error) {
      const title = intl.formatMessage(capturesMessages.bindFailed);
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
      void invalidateGallery();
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
      <CaptureBindingsDialog
        open={bindingsCapture !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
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
          if (!open) onClose();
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
