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
import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";

export function videoAssetFixture(
  overrides: Partial<ContentEditorVisualContextAsset> = {},
): ContentEditorVisualContextAsset {
  return {
    captureId: "capture-1",
    revisionId: "revision-1",
    revision: 1,
    mediaType: "video",
    source: "upload",
    screenId: "tour",
    title: "Product tour",
    locale: "en",
    viewport: { width: 640, height: 360 },
    variant: "default",
    imageUrl: null,
    fallbackImageUrl: null,
    durationMs: 4000,
    captionSourcePath: "tour.srt",
    occurrences: [],
    ...overrides,
  };
}
