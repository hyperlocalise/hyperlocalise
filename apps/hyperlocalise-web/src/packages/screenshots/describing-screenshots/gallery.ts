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
import type { FileProgress } from "@/components/ui/file-progress";

import type {
  ProjectCapture,
  ProjectCaptureMediaType,
  ProjectCaptureProblem,
  ProjectCaptureSource,
  ProjectCaptureViewport,
} from "./capture";
import type {
  ProjectScreenshot,
  ProjectScreenshotFilter,
  ProjectScreenshotSort,
  ProjectScreenshotSource,
} from "./screenshot";

/** What people see in the gallery: an image, a web page or a video. */
export type GalleryKind = ProjectCaptureMediaType;

export const GALLERY_KINDS = ["image", "html", "video"] as const satisfies readonly GalleryKind[];

/** One screen, with every size, theme and language it was captured at. */
export type GalleryCapture = {
  /** The capture whose picture stands for the screen. */
  cover: ProjectCapture;
  captureCount: number;
  viewports: ProjectCaptureViewport[];
  variants: string[];
  locales: string[];
  /** Different strings, in all captures of the screen. */
  stringsCount: number;
  /** Strings found in its videos that wait for someone to accept or dismiss them. */
  toReviewCount: number;
  /** Places in the HTML that need a string. */
  unresolvedCount: number;
  /** Captures whose last upload was refused. */
  refusedCount: number;
};

export type GalleryItem =
  | { type: "screenshot"; kind: "image"; screenshot: ProjectScreenshot }
  | { type: "capture"; kind: GalleryKind; capture: GalleryCapture };

export type GalleryCounts = Record<"all" | GalleryKind, number>;

/** The work left in the whole gallery, whatever the search and filters. */
export type GalleryAttention = {
  toReviewCount: number;
  toReviewItems: number;
  unresolvedCount: number;
  refusedCount: number;
};

export type GallerySource = ProjectScreenshotSource | ProjectCaptureSource;

export const GALLERY_SOURCES = [
  "upload",
  "figma",
  "storybook",
  "extension",
  "api",
  "capture",
] as const satisfies readonly GallerySource[];

export type GalleryQuery = {
  search: string;
  kind: GalleryKind | "all";
  sort: ProjectScreenshotSort;
  filter: ProjectScreenshotFilter | "all";
  source: GallerySource | "all";
  sourcePath: string | null;
};

export const DEFAULT_GALLERY_QUERY: GalleryQuery = {
  search: "",
  kind: "all",
  sort: "newest",
  filter: "all",
  source: "all",
  sourcePath: null,
};

export function galleryItemId(item: GalleryItem) {
  return item.type === "screenshot" ? item.screenshot.id : item.capture.cover.id;
}

/** The name people gave it, or the one its file or screen has. */
export function galleryItemName(item: GalleryItem) {
  if (item.type === "screenshot") {
    return item.screenshot.name?.trim() || item.screenshot.filename;
  }
  const { cover } = item.capture;
  return cover.title?.trim() || cover.screenId;
}

/** A name with an extension, so that the kind gets its colored tile. */
export const GALLERY_KIND_FILES: Record<GalleryKind, string> = {
  image: "image.png",
  html: "page.html",
  video: "video.mp4",
};

/** What an item says about its strings. */
export function galleryItemWork(item: GalleryItem) {
  if (item.type === "screenshot") {
    const { manualBindingsCount, autoBindingsCount } = item.screenshot;
    return {
      strings: manualBindingsCount + autoBindingsCount,
      toReview: autoBindingsCount,
      unresolved: 0,
      refused: 0,
    };
  }
  const { stringsCount, toReviewCount, unresolvedCount, refusedCount } = item.capture;
  return {
    strings: stringsCount,
    toReview: toReviewCount,
    unresolved: unresolvedCount,
    refused: refusedCount,
  };
}

/**
 * Whether people may change it here. A branch also lists main's captures, which only change on
 * main.
 */
export function canChangeGalleryItem(item: GalleryItem, canManage: boolean) {
  return canManage && (item.type === "screenshot" || !item.capture.cover.inherited);
}

/** One file on its way into the gallery, whatever its kind. */
export type GalleryUpload = {
  id: string;
  name: string;
  /** In bytes. */
  size: number;
  progress: FileProgress;
  /** Why it was not added, in the reader's language. */
  problem?: string;
  /** What is wrong inside an HTML preview. */
  problems?: ProjectCaptureProblem[];
  /** Places in an added HTML preview that need a string. */
  unresolvedCount?: number;
};

/** One string of the item whose details are open. */
export type GalleryString = {
  id: string;
  /** The source text. Empty when no string is chosen for the place yet. */
  text: string;
  key: string;
  /** When it is on screen in a video. */
  time?: string;
  /** `choose`: the place needs a string. `review`: matching found it and nobody checked it. */
  state: "linked" | "review" | "choose";
  /** Strings to choose from, for `choose`. */
  candidateCount?: number;
};
