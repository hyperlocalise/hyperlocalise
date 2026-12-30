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
import { useIntl, type MessageDescriptor } from "react-intl";

import { useFollowUpload } from "@/components/app-shell/uploads/followed-uploads";
import { progressOfBytes } from "@/components/ui/file-progress";
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { uploadVisualContextScreenshotFile } from "@/lib/translation/upload-native-visual-context";
import {
  uploadPreviewBundle,
  type PreviewBundleUploadError,
} from "@/lib/visual-context/preview-bundle-upload";
import type { ProjectCaptureUnresolvedKey } from "@/lib/visual-context/project-captures.types";
import {
  createUploadRows,
  runProjectScreenshotUploads,
} from "@/lib/visual-context/project-screenshot-uploads";
import {
  isVideoCaptureFile,
  uploadVideoCapture,
  type VideoCaptureUploadError,
} from "@/lib/visual-context/video-capture-upload";
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";
import type { GalleryUpload } from "@/packages/screenshots/describing-screenshots/gallery";
import {
  screenshotUploadProgress,
  type ProjectScreenshotUploadRow,
} from "@/packages/screenshots/describing-screenshots/screenshot";
import { capturesMessages } from "@/packages/screenshots/managing-captures/captures.messages";
import { screenshotsPageMessages as messages } from "@/packages/screenshots/managing-screenshots/screenshots-page.messages";
import {
  matchScopeBody,
  type ProjectScreenshotMatchScope,
} from "@/packages/screenshots/matching-strings/match-strings-dialog";

import { useInvalidateGallery } from "./project-gallery-query-keys";

/** HTML previews and videos that upload at the same time. */
const CAPTURE_CONCURRENCY = 3;

const CAPTURE_PROBLEMS: Record<
  PreviewBundleUploadError["code"] | VideoCaptureUploadError["code"],
  MessageDescriptor
> = {
  too_large: capturesMessages.errorTooLarge,
  not_a_bundle: capturesMessages.errorNotBundle,
  manifest_invalid: capturesMessages.errorManifestInvalid,
  capture_mismatch: capturesMessages.errorMismatch,
  bundle_invalid: capturesMessages.errorInvalid,
  video_too_large: capturesMessages.errorVideoTooLarge,
  video_unreadable: capturesMessages.errorVideoUnreadable,
  video_size_mismatch: capturesMessages.errorVideoSizeMismatch,
  video_invalid: capturesMessages.errorVideoInvalid,
};

let nextUploadId = 0;

function isCaptureFile(file: File) {
  return isVideoCaptureFile(file) || /\.zip$/i.test(file.name);
}

/** Adds images, HTML previews and videos to a branch, and says how far each file is. */
export function useGalleryUploads({
  organizationSlug,
  projectId,
  projectName,
  sourceLocale,
  branch,
  onMatchStarted,
}: {
  organizationSlug: string;
  projectId: string;
  projectName: string | undefined;
  /** The language videos are recorded in; null while the project loads. */
  sourceLocale: string | null;
  branch: string;
  onMatchStarted: (screenshotId: string, match: { processId: string; name: string }) => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const followUpload = useFollowUpload();
  const invalidateGallery = useInvalidateGallery(organizationSlug, projectId);
  const [uploads, setUploads] = useState<GalleryUpload[]>([]);

  const imageUpload = (row: ProjectScreenshotUploadRow): GalleryUpload => ({
    id: row.id,
    name: row.name,
    size: row.size,
    progress: screenshotUploadProgress(row),
    problem:
      row.status !== "failed"
        ? undefined
        : row.failure === "too_large"
          ? intl.formatMessage(messages.uploadTooLarge)
          : row.failure === "invalid_type"
            ? intl.formatMessage(messages.uploadInvalidType)
            : row.message || intl.formatMessage(messages.uploadGenericError),
  });

  /** Uploads one HTML preview or video, and resolves to its row once that is over. */
  const uploadCapture = async (
    row: GalleryUpload,
    file: File,
    replace: ProjectCapture | undefined,
    onSent: SentBytes,
  ): Promise<GalleryUpload> => {
    const branchQuery = branch !== DEFAULT_PROJECT_BRANCH_NAME ? { branch } : {};
    const failed = (problem: string) => ({
      ...row,
      progress: { state: "failed" as const },
      problem,
    });
    if (isVideoCaptureFile(file) && !sourceLocale) {
      return failed(intl.formatMessage(capturesMessages.errorNoSourceLocale));
    }
    const target = { client, organizationSlug, projectId, file, onSent, replace, ...branchQuery };
    try {
      const result: Result<
        { revisionId: string; unresolved?: ProjectCaptureUnresolvedKey[] },
        PreviewBundleUploadError | VideoCaptureUploadError
      > = isVideoCaptureFile(file)
        ? await uploadVideoCapture({ ...target, locale: sourceLocale ?? "" })
        : await uploadPreviewBundle({
            ...target,
            // Ask for the branch's captures of each screen: the gallery can be filtered or cut
            // short, and a capture it hides would otherwise be added again as a manual one.
            findCaptures: async (screenId, signal) => {
              const body = await client.cat.listVisualContextCaptures(
                organizationSlug,
                projectId,
                { ...branchQuery, screenId },
                { signal },
              );
              return body.captures;
            },
          });
      if (isErr(result)) {
        return {
          ...failed(intl.formatMessage(CAPTURE_PROBLEMS[result.error.code])),
          ...("problems" in result.error ? { problems: result.error.problems } : {}),
        };
      }
      return {
        ...row,
        progress: { state: "done" },
        unresolvedCount: result.value.unresolved?.length ?? 0,
      };
    } catch (error) {
      return failed(goSvcErrorMessage(error, intl.formatMessage(capturesMessages.errorGeneric)));
    }
  };

  const onUploadFiles = (
    files: File[],
    options: {
      /** Looks for strings in the images once they are there. */
      matchScope?: ProjectScreenshotMatchScope;
      /** The capture that the one file is a new version of. */
      replace?: ProjectCapture;
    } = {},
  ) => {
    const captureFiles = files.filter((file) => options.replace || isCaptureFile(file));
    const imageFiles = files.filter((file) => !captureFiles.includes(file));
    const imageRows = createUploadRows(imageFiles);
    const captures = captureFiles.map((file) => {
      nextUploadId += 1;
      const row: GalleryUpload = {
        id: `capture-upload-${nextUploadId}`,
        name: file.name,
        size: file.size,
        progress: { state: "waiting" },
      };
      return { row, file };
    });
    const added = [...imageRows.map(imageUpload), ...captures.map(({ row }) => row)];
    setUploads((current) => [...current, ...added]);
    const follower = followUpload(
      {
        page: "screenshots",
        href: `/org/${organizationSlug}/projects/${projectId}/screenshots?${new URLSearchParams({ branch })}`,
        projectName,
      },
      // Files that were refused right away are on this page already.
      added
        .filter(({ progress }) => progress.state !== "failed")
        .map(({ id, name, size }) => ({ key: id, name, size })),
    );
    const update = (row: GalleryUpload) => {
      setUploads((current) => current.map((item) => (item.id === row.id ? row : item)));
      follower.update(row.id, row.progress, row.problem);
    };
    const match = options.matchScope ? matchScopeBody(options.matchScope) : undefined;
    void Promise.all([
      runProjectScreenshotUploads({
        rows: imageRows,
        files: imageFiles,
        onRowChange: (row) => update(imageUpload(row)),
        errorMessage: (error) =>
          goSvcErrorMessage(error, intl.formatMessage(messages.uploadGenericError)),
        upload: async (file, onSent) => {
          const { screenshot, process } = await uploadVisualContextScreenshotFile({
            client,
            organizationSlug,
            projectId,
            file,
            match,
            branch,
            onSent,
          });
          if (process) {
            onMatchStarted(screenshot.id, {
              processId: process.id,
              name: screenshot.name ?? file.name,
            });
          }
          return { screenshotId: screenshot.id, processId: process?.id };
        },
      }),
      mapWithConcurrency(captures, CAPTURE_CONCURRENCY, async ({ row, file }) => {
        const onSent: SentBytes = (sent, total) =>
          update({ ...row, progress: progressOfBytes(sent, total) });
        onSent(0, 1);
        update(await uploadCapture(row, file, options.replace, onSent));
      }),
    ]).then(() => {
      follower.end();
      return invalidateGallery();
    });
  };

  return {
    uploads,
    onUploadFiles,
    onClearUploads: () =>
      setUploads((current) =>
        current.filter(({ progress }) => progress.state !== "done" && progress.state !== "failed"),
      ),
  };
}
