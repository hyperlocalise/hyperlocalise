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
import type {
  GalleryAttention,
  GalleryCounts,
  GalleryItem,
  GalleryKind,
  GallerySource,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type {
  ProjectScreenshotFilter,
  ProjectScreenshotSort,
} from "@/packages/screenshots/describing-screenshots/screenshot";

/** go-svc `GET .../visual-context/library`. */
export type ProjectGalleryListQuery = {
  q?: string;
  kind?: GalleryKind;
  sort?: ProjectScreenshotSort;
  filter?: ProjectScreenshotFilter;
  source?: GallerySource;
  /** Items with a string from this source file. */
  sourcePath?: string;
  /** Version branch: its own items first, then main's. Defaults to main. */
  branch?: string;
  limit?: number;
  offset?: number;
};

export type ProjectGalleryListResponse = {
  items: GalleryItem[];
  /** Items that match the query. */
  total: number;
  /** Items on the branch without any search or filter. */
  libraryTotal: number;
  /** Items of each kind that match the rest of the query. */
  counts: GalleryCounts;
  attention: GalleryAttention;
  /** Whether the caller may upload, rename, match and delete (the editor's upload permission). */
  canManage: boolean;
};
