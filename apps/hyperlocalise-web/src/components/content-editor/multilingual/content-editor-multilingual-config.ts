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
import type { ContentEditorAllLanguagesConfig } from "@/packages/content-editor/translating-all-languages/all-languages";
import type { ContentEditorImageGalleryConfig } from "@/packages/content-editor/translating-images/image-gallery";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

/** Every target language of a file: where its translations are read from, and what may change. */
export interface ContentEditorMultilingualConfig
  extends ContentEditorAllLanguagesConfig, ContentEditorImageGalleryConfig {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  identities?: ReadonlyMap<
    string,
    {
      sourcePath?: string | null;
      externalResourceId?: string | null;
      resourceType?: "file" | "key" | null;
    }
  >;
}

/** What to load for one string in one language. */
export function multilingualTargetInput(
  config: ContentEditorMultilingualConfig,
  segment: ContentEditorSegment,
  locale: string,
) {
  const identity = config.identities?.get(segment.id);
  return {
    organizationSlug: config.organizationSlug,
    projectId: config.projectId,
    sourcePath: identity?.sourcePath || segment.sourcePath || config.sourcePath,
    externalResourceId: identity?.externalResourceId ?? config.externalResourceId,
    resourceType: identity?.resourceType ?? config.resourceType,
    targetLocale: locale,
    externalStringId: segment.id,
  };
}

/** Where the drafts keep the unsaved text of one string in one language. */
export function multilingualCellKey(
  config: ContentEditorMultilingualConfig,
  segment: ContentEditorSegment,
  locale: string,
) {
  const { sourcePath } = multilingualTargetInput(config, segment, locale);
  return JSON.stringify([config.projectId, sourcePath, segment.id, locale]);
}
