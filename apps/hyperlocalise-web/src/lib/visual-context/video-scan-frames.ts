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
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { putSignedUpload } from "@/lib/visual-context/preview-bundle-upload";
import type { ProjectCaptureVideoScan } from "@/lib/visual-context/project-captures.types";
import { waitForVideo } from "@/lib/visual-context/video-capture-upload";

/**
 * Picks the frames of a recording that are searched for the project's strings. The browser does
 * this, like the poster, because no service can decode video.
 */

/** Limits of go-svc (`visualContextScanMaxFrames` and `visualContextScanMaxFrameBytes`). */
export const SCAN_MAX_FRAMES = 60;
const SCAN_MAX_FRAME_BYTES = 1024 * 1024;

const SAMPLE_EVERY_MS = 500;
/** Longer recordings are looked at less often, so reading one takes a bounded time. */
const MAX_SAMPLES = 240;

/** Small text must stay readable for text detection. */
const FRAME_MAX_SIDE = 1600;
const FRAME_QUALITIES = [0.8, 0.5];

/** Frames are compared at this size, large enough for one changed word to show. */
const COMPARE_MAX_SIDE = 640;
/** Smaller differences are noise from video compression. */
const COMPARE_MIN_DIFFERENCE = 24;
const COMPARE_MIN_CHANGED_RATIO = 0.0002;

/** A picture that stays on screen from `startMs` to `endMs`. */
export type VideoScanFrame = { startMs: number; endMs: number; image: Blob };

type FrameTimes = { startMs: number; endMs: number };

/** The moments of a recording to look at. */
export function videoSampleTimes(durationMs: number): number[] {
  const step = Math.max(SAMPLE_EVERY_MS, Math.ceil(durationMs / MAX_SAMPLES));
  return Array.from({ length: Math.ceil(durationMs / step) }, (_, index) => index * step);
}

/** Whether two pictures of one size, as brightness per pixel, show something different. */
export function videoPictureChanged(before: Uint8ClampedArray, after: Uint8ClampedArray): boolean {
  const limit = before.length * COMPARE_MIN_CHANGED_RATIO;
  let changed = 0;
  for (let index = 0; index < before.length; index += 1) {
    if (Math.abs(before[index]! - after[index]!) > COMPARE_MIN_DIFFERENCE) {
      changed += 1;
      if (changed > limit) return true;
    }
  }
  return false;
}

/**
 * Keeps at most `limit` frames, spread over the recording: of each group of neighbours, the one
 * that stays longest. The others leave a gap, because nobody looked at what they show.
 */
export function limitVideoFrames<T extends FrameTimes>(frames: T[], limit: number): T[] {
  if (frames.length <= limit) return frames;
  const shown = (frame: T) => frame.endMs - frame.startMs;
  return Array.from({ length: limit }, (_, index) =>
    frames
      .slice(
        Math.floor((index * frames.length) / limit),
        Math.floor(((index + 1) * frames.length) / limit),
      )
      .reduce((longest, frame) => (shown(frame) > shown(longest) ? frame : longest)),
  );
}

function canvasFor(video: HTMLVideoElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  return canvas;
}

function brightness(context: CanvasRenderingContext2D, video: HTMLVideoElement) {
  const { width, height } = context.canvas;
  context.drawImage(video, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const values = new Uint8ClampedArray(width * height);
  for (let index = 0; index < values.length; index += 1) {
    const at = index * 4;
    values[index] = data[at]! * 0.299 + data[at + 1]! * 0.587 + data[at + 2]! * 0.114;
  }
  return values;
}

async function frameImage(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const quality of FRAME_QUALITIES) {
    const image = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (image?.type !== "image/jpeg") return null;
    if (image.size <= SCAN_MAX_FRAME_BYTES) return image;
  }
  return null;
}

/**
 * Reads the distinct pictures of a recording and when each is on screen. The link must allow
 * this page to read the video's pixels.
 */
export async function readVideoFrames(input: {
  videoUrl: string;
  durationMs: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}): Promise<Result<VideoScanFrame[], { code: "video_unreadable" }>> {
  const { durationMs, signal, onProgress } = input;
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const loaded = waitForVideo(video, "loadeddata");
    video.src = input.videoUrl;
    if (!(await loaded) || video.videoWidth <= 0 || video.videoHeight <= 0) {
      signal?.throwIfAborted();
      return err({ code: "video_unreadable" });
    }
    const full = canvasFor(video, FRAME_MAX_SIDE);
    const fullContext = full.getContext("2d");
    const compareContext = canvasFor(video, COMPARE_MAX_SIDE).getContext("2d", {
      willReadFrequently: true,
    });
    if (!fullContext || !compareContext) return err({ code: "video_unreadable" });

    const times = videoSampleTimes(durationMs);
    const frames: (FrameTimes & { image: Blob | null })[] = [];
    let shown: Uint8ClampedArray | null = null;
    for (const [index, startMs] of times.entries()) {
      signal?.throwIfAborted();
      const seeked = waitForVideo(video, "seeked");
      video.currentTime = startMs / 1000;
      if (!(await seeked)) {
        signal?.throwIfAborted();
        return err({ code: "video_unreadable" });
      }
      const endMs = times[index + 1] ?? durationMs;
      const picture = brightness(compareContext, video);
      const last = frames.at(-1);
      if (last && shown && !videoPictureChanged(shown, picture)) {
        last.endMs = endMs;
      } else {
        fullContext.drawImage(video, 0, 0, full.width, full.height);
        frames.push({ startMs, endMs, image: await frameImage(full) });
        shown = picture;
      }
      onProgress?.(index + 1, times.length);
    }
    const readable = frames.filter((frame): frame is VideoScanFrame => frame.image !== null);
    return readable.length > 0
      ? ok(limitVideoFrames(readable, SCAN_MAX_FRAMES))
      : err({ code: "video_unreadable" });
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export type VideoScanProgress =
  | { phase: "reading"; completed: number; total: number }
  | { phase: "uploading" };

/** Reads a recording's frames, uploads them and queues the search for strings in them. */
export async function startVideoScan(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  revisionId: string;
  signal?: AbortSignal;
  onProgress?: (progress: VideoScanProgress) => void;
  readFrames?: typeof readVideoFrames;
}): Promise<Result<ProjectCaptureVideoScan, { code: "video_unreadable" }>> {
  const { organizationSlug, projectId, revisionId, signal, onProgress } = input;
  const { cat } = input.client;
  // The player loaded its link without asking to read pixels, and the browser can answer from
  // that copy. A new link is loaded afresh.
  const { video } = await cat.visualContextVideo(
    organizationSlug,
    projectId,
    revisionId,
    {},
    { signal },
  );
  const frames = await (input.readFrames ?? readVideoFrames)({
    videoUrl: video.videoUrl,
    durationMs: video.durationMs,
    signal,
    onProgress: (completed, total) => onProgress?.({ phase: "reading", completed, total }),
  });
  if (isErr(frames)) return frames;
  onProgress?.({ phase: "uploading" });
  const { scan, upload } = await cat.createVisualContextVideoScan(
    organizationSlug,
    projectId,
    revisionId,
    {
      frames: frames.value.map(({ startMs, endMs, image }) => ({
        startMs,
        endMs,
        byteSize: image.size,
      })),
    },
    { signal },
  );
  // One object holds every frame, in the order and with the sizes sent above.
  await putSignedUpload(upload, new Blob(frames.value.map(({ image }) => image)), signal);
  const started = await cat.startVisualContextVideoScan(
    organizationSlug,
    projectId,
    revisionId,
    scan.id,
    { signal },
  );
  return ok(started.scan);
}
