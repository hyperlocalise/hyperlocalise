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
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  MANUAL_CAPTURE_SOURCE_INSTANCE,
  putSignedUpload,
  refusedUploadProblems,
  sha256Hex,
} from "@/lib/visual-context/preview-bundle-upload";
import type {
  ProjectCapture,
  ProjectCaptureProblem,
} from "@/packages/screenshots/describing-screenshots/capture";

/**
 * Upload of a recorded walkthrough (MP4). The browser reads its length and size and makes the
 * poster, because go-svc cannot decode video; go-svc checks the file itself at finalize.
 */

/** go-svc's limit for a video (`visualContextAssetMaxVideoBytes`). */
export const VIDEO_CAPTURE_MAX_BYTES = 200 * 1024 * 1024;

// go-svc accepts a poster of at most 1 MB; base64 is a third larger.
const POSTER_MAX_BASE64_LENGTH = Math.floor((1024 * 1024 * 4) / 3) - 4;
const POSTER_MAX_SIDE = 1280;
const POSTER_QUALITY = 0.8;
const POSTER_AT_SECONDS = 1;
const VIDEO_READ_TIMEOUT_MS = 20_000;
const SCREEN_ID_NAME_LENGTH = 80;
const SCREEN_ID_HASH_LENGTH = 8;

export type VideoFileInfo = {
  durationMs: number;
  width: number;
  height: number;
  /** A base64 JPEG frame, when the browser could make one. */
  poster?: string;
};

export type VideoCaptureUploadError =
  | { code: "video_too_large" }
  | { code: "video_unreadable" }
  | { code: "video_size_mismatch" }
  | { code: "video_invalid"; problems: ProjectCaptureProblem[] };

export function isVideoCaptureFile(file: File) {
  return file.type === "video/mp4" || /\.mp4$/i.test(file.name);
}

/** True once `event` fires; false when the video fails or takes too long. */
export function waitForVideo(video: HTMLVideoElement, event: string): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = (loaded: boolean) => {
      clearTimeout(timer);
      video.removeEventListener(event, onLoaded);
      video.removeEventListener("error", onError);
      resolve(loaded);
    };
    const onLoaded = () => settle(true);
    const onError = () => settle(false);
    const timer = setTimeout(onError, VIDEO_READ_TIMEOUT_MS);
    video.addEventListener(event, onLoaded);
    video.addEventListener("error", onError);
  });
}

async function videoPoster(video: HTMLVideoElement): Promise<string | undefined> {
  const seeked = waitForVideo(video, "seeked");
  // The first frame is often blank.
  video.currentTime = Math.min(POSTER_AT_SECONDS, video.duration / 2);
  if (!(await seeked)) return undefined;
  const scale = Math.min(1, POSTER_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const [header, data] = canvas.toDataURL("image/jpeg", POSTER_QUALITY).split(",");
  if (!header?.startsWith("data:image/jpeg") || !data) return undefined;
  return data.length <= POSTER_MAX_BASE64_LENGTH ? data : undefined;
}

export async function readVideoFile(
  file: File,
): Promise<Result<VideoFileInfo, { code: "video_unreadable" }>> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = waitForVideo(video, "loadeddata");
    video.src = url;
    if (!(await loaded)) return err({ code: "video_unreadable" });
    const durationMs = Math.round(video.duration * 1000);
    const { videoWidth: width, videoHeight: height } = video;
    if (!Number.isFinite(durationMs) || durationMs <= 0 || width <= 0 || height <= 0) {
      return err({ code: "video_unreadable" });
    }
    const poster = await videoPoster(video).catch(() => undefined);
    return ok({ durationMs, width, height, ...(poster ? { poster } : {}) });
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** The video's file name without its extension. */
function videoTitle(file: File) {
  return file.name.replace(/\.[^.]+$/, "").trim() || file.name;
}

/** The name keeps the ID readable; the content keeps two recordings of one name apart. */
export function videoScreenId(file: File, sha256: string) {
  const name = videoTitle(file)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .slice(0, SCREEN_ID_NAME_LENGTH)
    .replace(/^-+|-+$/g, "");
  return [name || "video", sha256.slice(0, SCREEN_ID_HASH_LENGTH)].join("-");
}

/**
 * Uploads one recording to the branch as a new capture. With `replace` it becomes that
 * capture's next revision, which must have the same picture size.
 */
export async function uploadVideoCapture(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  file: File;
  /** The language the recording was made in. */
  locale: string;
  replace?: ProjectCapture;
  /** Version branch. Omitted is main. */
  branch?: string;
  signal?: AbortSignal;
  /** Called as the bytes leave the browser. */
  onSent?: SentBytes;
  readVideo?: typeof readVideoFile;
}): Promise<Result<{ captureId: string; revisionId: string }, VideoCaptureUploadError>> {
  const { client, file, replace, signal } = input;
  if (file.size > VIDEO_CAPTURE_MAX_BYTES) return err({ code: "video_too_large" });
  const read = await (input.readVideo ?? readVideoFile)(file);
  if (isErr(read)) return read;
  const { durationMs, width, height, poster } = read.value;
  if (
    replace &&
    ((replace.latest !== null && replace.latest.mediaType !== "video") ||
      replace.viewport.width !== width ||
      replace.viewport.height !== height)
  ) {
    return err({ code: "video_size_mismatch" });
  }
  const contentSha256 = await sha256Hex(file);
  const identity = replace
    ? {
        source: replace.source,
        sourceInstance: replace.sourceInstance,
        screenId: replace.screenId,
        locale: replace.locale,
        variant: replace.variant,
      }
    : {
        source: "upload" as const,
        sourceInstance: MANUAL_CAPTURE_SOURCE_INSTANCE,
        screenId: videoScreenId(file, contentSha256),
        locale: input.locale,
        title: videoTitle(file),
      };
  const registered = await client.cat.registerVisualContextRevision(
    input.organizationSlug,
    input.projectId,
    {
      ...identity,
      viewport: { width, height },
      asset: {
        mediaType: "video",
        contentType: "video/mp4",
        contentSha256,
        byteSize: file.size,
        durationMs,
      },
      occurrences: [],
    },
    input.branch ? { branch: input.branch } : {},
    { signal },
  );
  const uploaded = { captureId: registered.capture.id, revisionId: registered.revision.id };
  // The same bytes were uploaded before and are already live.
  if (registered.revision.status === "ready") return ok(uploaded);
  if (registered.upload) await putSignedUpload(registered.upload, file, input);
  try {
    await client.cat.finalizeVisualContextRevision(
      input.organizationSlug,
      input.projectId,
      registered.revision.id,
      { signal },
      poster ? { poster } : {},
    );
    return ok(uploaded);
  } catch (error) {
    const problems = refusedUploadProblems(error, "visual_context_video_invalid");
    if (problems) return err({ code: "video_invalid", problems });
    throw error;
  }
}
