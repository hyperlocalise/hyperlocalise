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
import { useQuery } from "@tanstack/react-query";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { dedupeSourcePaths } from "@/lib/visual-workflows/editor/source-path-picks";

/** The picker and the match count read at most this many of a project's files. */
export const SOURCE_UPLOAD_FILE_LIMIT = 1_000;

/** Lists a project's source file paths for the Source upload picker and match count. */
export type SourceUploadProjectFiles = {
  organizationSlug: string;
  load: (projectId: string, signal?: AbortSignal) => Promise<string[]>;
};

/** Source uploads only happen in native projects, whose files go-svc lists. */
export function goSvcSourceUploadProjectFiles(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
): SourceUploadProjectFiles {
  return {
    organizationSlug,
    load: async (projectId, signal) => {
      const body = await goSvcClient.project.files(
        organizationSlug,
        projectId,
        { limit: SOURCE_UPLOAD_FILE_LIMIT },
        { signal },
      );
      return dedupeSourcePaths(body.files.map((file) => file.sourcePath));
    },
  };
}

export function useSourceUploadProjectPaths(
  source: SourceUploadProjectFiles | undefined,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: ["source-upload-trigger-files", source?.organizationSlug, projectId],
    queryFn: ({ signal }) => source!.load(projectId!, signal),
    enabled: Boolean(source && projectId),
    staleTime: 60_000,
  });
}
