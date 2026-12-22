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
import type { IntlShape } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { dedupeLiveFilesBySourcePath } from "@/lib/providers/jobs/tms-provider-live-file-dedupe";

import { formatFileSize } from "@/components/ui/format-file-size";
import { projectFilesSharedMessages } from "./project-files-shared.messages";

export function formatBytes(bytes: number | null, intl: IntlShape) {
  if (bytes === null) {
    return intl.formatMessage(projectFilesSharedMessages.unknownSize);
  }
  return formatFileSize(intl, bytes);
}

export function dedupeProjectFilesBySourcePath(files: ProjectFileRecord[]): ProjectFileRecord[] {
  return dedupeLiveFilesBySourcePath(files);
}
