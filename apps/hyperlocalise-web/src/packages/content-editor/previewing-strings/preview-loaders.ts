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
import type { Result } from "@/lib/primitives/result/results";
import type {
  HtmlPreviewBundle,
  HtmlPreviewBundleError,
} from "@/lib/visual-context/html-preview-bundle";
import type { ProjectCaptureVideo } from "@/packages/screenshots/describing-screenshots/capture";

/** Why an HTML preview could not be loaded. */
export type ContentEditorVisualContextPreviewError =
  | HtmlPreviewBundleError
  | { code: "unavailable" }
  | { code: "load_failed" };

export type ContentEditorVisualContextPreviewLoader = (
  revisionId: string,
) => Promise<Result<HtmlPreviewBundle, ContentEditorVisualContextPreviewError>>;

/** Loads a video capture with its caption cues in a language. */
export type ContentEditorVisualContextVideoLoader = (
  revisionId: string,
  targetLocale: string,
) => Promise<Result<ProjectCaptureVideo, { code: "unavailable" } | { code: "load_failed" }>>;
