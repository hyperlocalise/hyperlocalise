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
import { mediaTime } from "@/lib/primitives/media/media-time";
import type {
  ProjectCaptureNode,
  ProjectCaptureVideo,
} from "@/packages/screenshots/describing-screenshots/capture";
import type { GalleryString } from "@/packages/screenshots/describing-screenshots/gallery";
import type { ProjectScreenshotBinding } from "@/packages/screenshots/describing-screenshots/screenshot";

/** Strings that need someone come first; the others keep their order. */
function workFirst(strings: GalleryString[]) {
  return [
    ...strings.filter(({ state }) => state !== "linked"),
    ...strings.filter(({ state }) => state === "linked"),
  ];
}

export function screenshotStrings(bindings: readonly ProjectScreenshotBinding[]): GalleryString[] {
  return workFirst(
    bindings.map(({ id, key, sourceText, source }) => ({
      id,
      key,
      text: sourceText,
      state: source === "auto" ? "review" : "linked",
    })),
  );
}

/** The places of an HTML preview, each with its string or the need for one. */
export function htmlStrings(nodes: readonly ProjectCaptureNode[]): GalleryString[] {
  return workFirst(
    nodes.map(({ nodeId, key, binding, candidates }) =>
      binding
        ? { id: nodeId, key: binding.key, text: binding.sourceText, state: "linked" }
        : { id: nodeId, key, text: "", state: "choose", candidateCount: candidates.length },
    ),
  );
}

/** The strings people timed and the captions, in the order they come on screen. */
export function videoStrings({ ranges, captions }: ProjectCaptureVideo): GalleryString[] {
  return [
    ...ranges.map(({ id, key, sourceText, startMs }) => ({ id, key, sourceText, startMs })),
    ...(captions?.cues ?? []).map(({ key, sourceText, startMs }) => ({
      id: `cue:${key}`,
      key,
      sourceText,
      startMs,
    })),
  ]
    .toSorted((a, b) => a.startMs - b.startMs)
    .map(({ id, key, sourceText, startMs }) => ({
      id,
      key,
      text: sourceText,
      time: mediaTime(startMs / 1000),
      state: "linked",
    }));
}
