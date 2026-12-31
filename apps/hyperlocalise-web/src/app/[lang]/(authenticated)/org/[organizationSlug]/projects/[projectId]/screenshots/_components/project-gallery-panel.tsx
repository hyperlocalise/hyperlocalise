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
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";
import type { GalleryItem } from "@/packages/screenshots/describing-screenshots/gallery";
import { firstCaptureToShow } from "@/packages/screenshots/managing-captures/capture-groups";
import { capturesMessages } from "@/packages/screenshots/managing-captures/captures.messages";
import { DeleteCaptureDialog } from "@/packages/screenshots/managing-captures/delete-capture-dialog";
import { ReplaceCaptureDialog } from "@/packages/screenshots/managing-captures/replace-capture-dialog";
import { GalleryPanel } from "@/packages/screenshots/managing-screenshots/gallery-panel";
import {
  htmlStrings,
  screenshotStrings,
  videoStrings,
} from "@/packages/screenshots/managing-screenshots/gallery-strings";
import type { OpenGalleryItem } from "@/packages/screenshots/managing-screenshots/screenshots-page";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";

import type { OpenCaptureDialog } from "./project-capture-dialogs";
import {
  projectCaptureBindingsQueryKey,
  projectCapturesQueryKey,
  projectScreenshotDetailsQueryKey,
  useInvalidateGallery,
} from "./project-gallery-query-keys";

/** Loads what the details of one item show. Give it the item's id as `key`. */
export function ProjectGalleryPanel({
  organizationSlug,
  projectId,
  branch,
  item,
  open,
  canManage,
  onOpenScreenshot,
  onOpenDialog,
  onReplace,
}: {
  organizationSlug: string;
  projectId: string;
  branch: string;
  item: GalleryItem;
  open: OpenGalleryItem;
  canManage: boolean;
  onOpenScreenshot: (screenshotId: string) => void;
  onOpenDialog: (dialog: OpenCaptureDialog) => void;
  onReplace: (capture: ProjectCapture, file: File) => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const invalidateGallery = useInvalidateGallery(organizationSlug, projectId);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [asking, setAsking] = useState<"replace" | "delete" | null>(null);
  const cover = item.type === "capture" ? item.capture.cover : null;
  const screenshotId = item.type === "screenshot" ? item.screenshot.id : null;

  const capturesQuery = useQuery({
    queryKey: [
      ...projectCapturesQueryKey(organizationSlug, projectId),
      { branch, screenId: cover?.screenId },
    ],
    enabled: cover !== null,
    queryFn: ({ signal }) =>
      client.cat.listVisualContextCaptures(
        organizationSlug,
        projectId,
        {
          screenId: cover?.screenId,
          ...(branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {}),
        },
        { signal },
      ),
  });
  // Two Storybooks can have a screen with the same id.
  const captures = (capturesQuery.data?.captures ?? []).filter(
    ({ sourceInstance }) => sourceInstance === cover?.sourceInstance,
  );
  const capture =
    captures.find(({ id }) => id === chosenId) ??
    (cover ? (firstCaptureToShow(captures, cover.id) ?? cover) : null);
  const latest = capture?.latest ?? null;
  const revisionId = latest?.id ?? null;
  const isHtml = latest?.mediaType === "html";
  const isVideo = latest?.mediaType === "video";

  const screenshotQuery = useQuery({
    queryKey: [...projectScreenshotDetailsQueryKey(organizationSlug, projectId), screenshotId],
    enabled: screenshotId !== null,
    queryFn: ({ signal }) =>
      client.cat.visualContextScreenshot(organizationSlug, projectId, screenshotId ?? "", {
        signal,
      }),
  });
  const htmlQuery = useQuery({
    queryKey: projectCaptureBindingsQueryKey(organizationSlug, projectId, revisionId),
    enabled: isHtml,
    queryFn: ({ signal }) =>
      client.cat.visualContextRevisionBindings(organizationSlug, projectId, revisionId ?? "", {
        signal,
      }),
  });
  const videoQuery = useQuery({
    // Not the key of the window that plays it: new links would start the player again.
    queryKey: [
      ...projectCapturesQueryKey(organizationSlug, projectId),
      "video-strings",
      revisionId,
    ],
    enabled: isVideo,
    queryFn: ({ signal }) =>
      client.cat.visualContextVideo(organizationSlug, projectId, revisionId ?? "", {}, { signal }),
  });

  const strings = screenshotId
    ? {
        items: screenshotQuery.data && screenshotStrings(screenshotQuery.data.bindings),
        isError: screenshotQuery.isError,
        onRetry: () => void screenshotQuery.refetch(),
      }
    : isHtml
      ? {
          items: htmlQuery.data && htmlStrings(htmlQuery.data.nodes),
          isError: htmlQuery.isError,
          onRetry: () => void htmlQuery.refetch(),
        }
      : isVideo
        ? {
            items: videoQuery.data && videoStrings(videoQuery.data.video),
            isError: videoQuery.isError,
            onRetry: () => void videoQuery.refetch(),
          }
        : undefined;

  const canChange = canManage && !capture?.inherited;
  const pictureUrl = latest?.thumbnailUrl;
  const onOpenFull = screenshotId
    ? () => onOpenScreenshot(screenshotId)
    : capture && isVideo
      ? () => onOpenDialog({ dialog: "video", capture })
      : pictureUrl
        ? () => window.open(pictureUrl, "_blank", "noopener,noreferrer")
        : undefined;

  const onDelete = async (target: ProjectCapture) => {
    try {
      await client.cat.deleteVisualContextCapture(organizationSlug, projectId, target.id);
      setChosenId(null);
      await invalidateGallery();
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(capturesMessages.deleteFailed)), {
        cause: error,
      });
    }
  };

  return (
    <>
      <GalleryPanel
        {...open}
        item={item}
        captures={captures}
        capture={capture}
        onCaptureChange={({ id }) => setChosenId(id)}
        strings={strings}
        canChange={canChange}
        onOpenFull={onOpenFull}
        onChooseStrings={
          capture && isHtml ? () => onOpenDialog({ dialog: "strings", capture }) : undefined
        }
        onReplace={capture && !screenshotId ? () => setAsking("replace") : undefined}
        menu={open.menu(
          canChange && captures.length > 1 ? (
            <DropdownMenuItem variant="destructive" onClick={() => setAsking("delete")}>
              <FormattedMessage {...messages.panelDeleteOne} />
            </DropdownMenuItem>
          ) : null,
        )}
      />
      {capture && asking === "replace" ? (
        <ReplaceCaptureDialog
          name={capture.title?.trim() || capture.screenId}
          isVideo={item.kind === "video"}
          onReplace={(file) => onReplace(capture, file)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {capture && asking === "delete" ? (
        <DeleteCaptureDialog
          capture={capture}
          onDelete={onDelete}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
