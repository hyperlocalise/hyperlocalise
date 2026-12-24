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
import { createContext, use } from "react";

import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

/** Reads a string's saved versions and keeps other translations of it. Native projects only. */
export type ContentEditorTranslationVersions = {
  client: Pick<GoSvcClient, "cat">;
  organizationSlug: string;
  projectId: string;
  /** The open file, for a string that does not say which file it is from. */
  sourcePath: string;
  branch?: string | null;
  /** This person may change translations in the open language. */
  canEdit: boolean;
};

/** Null where strings have no versions here, such as in a connected TMS. */
export const ContentEditorTranslationVersionsContext =
  createContext<ContentEditorTranslationVersions | null>(null);

export type TranslationVersionsSegment = Pick<
  ContentEditorSegment,
  "id" | "targetLocale" | "sourcePath" | "contentKind"
>;

/** The versions of a text string, or null where there are none to show. */
export function useContentEditorTranslationVersions(
  segment: Pick<ContentEditorSegment, "contentKind"> | undefined,
) {
  const versions = use(ContentEditorTranslationVersionsContext);
  const isText = segment && (segment.contentKind === undefined || segment.contentKind === "text");
  return isText ? versions : null;
}
