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
import { useState, type ComponentProps } from "react";

import type { SourcePaths } from "@/packages/workflows/choosing-source-files/source-paths";
import { SourceUploadFields } from "@/packages/workflows/choosing-source-files/source-upload-fields";

import {
  useSourceUploadProjectPaths,
  type SourceUploadProjectFiles,
} from "./source-upload-project-files";

function toSourcePaths(query: ReturnType<typeof useSourceUploadProjectPaths>): SourcePaths {
  return { paths: query.data, failed: query.isError, onRetry: () => void query.refetch() };
}

/** Loads the files that a Source upload trigger's filter lets through, and those in the picker. */
export function WorkspaceSourceUploadFields({
  projectFiles,
  ...fields
}: Omit<ComponentProps<typeof SourceUploadFields>, "browsing"> & {
  /** Lists a project's files; without it there is no picker and no match count. */
  projectFiles?: SourceUploadProjectFiles;
}) {
  const [pickerProjectId, setPickerProjectId] = useState<string>();
  const hasFilter = (fields.config.pathPatterns ?? []).length > 0;
  const files = useSourceUploadProjectPaths(
    hasFilter ? projectFiles : undefined,
    fields.config.projectId,
  );
  const pickerFiles = useSourceUploadProjectPaths(projectFiles, pickerProjectId);

  return (
    <SourceUploadFields
      {...fields}
      browsing={
        projectFiles
          ? {
              files: toSourcePaths(files),
              pickerProjectId,
              onPickerProjectChange: setPickerProjectId,
              pickerFiles: toSourcePaths(pickerFiles),
            }
          : undefined
      }
    />
  );
}
