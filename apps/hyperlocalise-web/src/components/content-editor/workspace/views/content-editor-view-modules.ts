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
import type { ComponentType } from "react";

import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";

/** A view module default-exports a component that takes no props and reads the stores. */
export type ContentEditorViewModule = { default: ComponentType };

/** Loads what each panel shows. */
export const CONTENT_EDITOR_VIEW_MODULES: Record<
  ContentEditorViewId,
  () => Promise<ContentEditorViewModule>
> = {
  files: () => import("./surfaces/content-editor-files-view"),
  "reference-files": () => import("./tools/content-editor-reference-files-view"),
  strings: () => import("./surfaces/content-editor-strings-view"),
  segment: () => import("./surfaces/content-editor-segment-view"),
  grid: () => import("./surfaces/content-editor-grid-view"),
  multilingual: () => import("./surfaces/content-editor-multilingual-view"),
  "file-preview": () => import("./surfaces/content-editor-file-preview-view"),
  tm: () => import("./tools/content-editor-tm-view"),
  "how-translated": () => import("./tools/content-editor-how-translated-view"),
  key: () => import("./tools/content-editor-key-view"),
  visual: () => import("./tools/content-editor-visual-view"),
  source: () => import("./tools/content-editor-source-view"),
  qa: () => import("./tools/content-editor-qa-view"),
  comments: () => import("./tools/content-editor-comments-view"),
  queries: () => import("./tools/content-editor-queries-view"),
  guideline: () => import("./tools/content-editor-guideline-view"),
  "style-guide": () => import("./tools/content-editor-style-guide-view"),
  glossary: () => import("./tools/content-editor-glossary-view"),
  unicode: () => import("./tools/content-editor-unicode-view"),
  activity: () => import("./tools/content-editor-activity-view"),
};
