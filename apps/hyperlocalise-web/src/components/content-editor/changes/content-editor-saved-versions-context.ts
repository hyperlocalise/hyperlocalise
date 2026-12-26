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

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

/** Where a string's saved versions are read from. Native projects only. */
export type ContentEditorSavedVersions = {
  client: Pick<GoSvcClient, "cat">;
  organizationSlug: string;
  projectId: string;
  /** The open file, for a string that does not say which file it is from. */
  sourcePath: string;
  branch?: string | null;
};

/** Null where strings have no versions here, such as in a connected TMS. */
export const ContentEditorSavedVersionsContext = createContext<ContentEditorSavedVersions | null>(
  null,
);

/** The versions of a text string, or null where there are none to show. */
export function useContentEditorSavedVersions(
  segment: Pick<ContentEditorSegment, "contentKind"> | undefined,
) {
  const versions = use(ContentEditorSavedVersionsContext);
  const isText = segment && (segment.contentKind === undefined || segment.contentKind === "text");
  return isText ? versions : null;
}
