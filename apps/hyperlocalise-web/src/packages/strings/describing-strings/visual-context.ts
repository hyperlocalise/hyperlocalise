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
/** Matches go-svc's signed upload limit for native visual-context screenshots. */
export const VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES = 10 * 1024 * 1024;

export type ContentEditorVisualContextMarker = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ContentEditorVisualContextScreenshot = {
  id: string;
  name: string | null;
  imageUrl: string;
  width: number | null;
  height: number | null;
  markers: ContentEditorVisualContextMarker[];
  /** Set when the Figma plugin synced this screenshot from a frame. */
  figmaUrl?: string | null;
};

export type ContentEditorVisualContextOccurrence = {
  kind: "image_region" | "html_node" | "video_range";
  region?: ContentEditorVisualContextMarker;
  /** The bundle node that shows the string (`html_node`). */
  nodeId?: string;
  startMs?: number;
  endMs?: number;
};

/**
 * A versioned capture that shows the string: its latest ready revision and where the
 * string appears in it. Native projects only.
 */
export type ContentEditorVisualContextAsset = {
  captureId: string;
  revisionId: string;
  revision: number;
  mediaType: "image" | "html" | "video";
  source: string;
  /** Stable screen ID; a Storybook story ID. */
  screenId: string;
  title: string | null;
  locale: string;
  viewport: { width: number; height: number };
  variant: string;
  imageUrl: string | null;
  /** Shown when the asset cannot render. */
  fallbackImageUrl: string | null;
  durationMs: number | null;
  /**
   * Set on a video whose captions are the string's file. The string then plays as an editable
   * caption; `occurrences` is text recorded in the asset, and can be empty.
   */
  captionSourcePath?: string | null;
  occurrences: ContentEditorVisualContextOccurrence[];
};

export type ContentEditorVisualContext = {
  screenshots: ContentEditorVisualContextScreenshot[];
  /** Set by go-svc when the string has versioned captures. */
  assets?: ContentEditorVisualContextAsset[];
};

export function pixelRectToPercentMarkers(input: {
  width: number | null | undefined;
  height: number | null | undefined;
  left: number;
  top: number;
  widthPx: number;
  heightPx: number;
}): ContentEditorVisualContextMarker | null {
  if (!input.width || !input.height || input.width <= 0 || input.height <= 0) {
    return null;
  }

  if (input.widthPx <= 0 || input.heightPx <= 0) {
    return null;
  }

  return {
    left: (input.left / input.width) * 100,
    top: (input.top / input.height) * 100,
    width: (input.widthPx / input.width) * 100,
    height: (input.heightPx / input.height) * 100,
  };
}
