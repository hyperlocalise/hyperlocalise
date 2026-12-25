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
import { useIntl } from "react-intl";

import { readApiResponseError } from "@/lib/api-error";
import {
  SegmentationDialog,
  type FileSegmentation,
} from "@/packages/files/changing-files/segmentation-dialog";
import { segmentationDialogMessages as messages } from "@/packages/files/changing-files/segmentation-dialog.messages";

import {
  useFileSettingsDialog,
  type ProjectFileSettingsDialogProps,
} from "./use-file-settings-dialog";

export function ProjectFileSegmentationDialog({
  organizationSlug,
  projectId,
  sourcePath,
  branch,
  ...dialog
}: ProjectFileSettingsDialogProps) {
  const intl = useIntl();
  const loadFailed = intl.formatMessage(messages.loadFailed);
  const saveFailed = intl.formatMessage(messages.saveFailed);
  const url = `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/segmentation`;
  const ofBranch: Record<string, string> = branch?.trim() ? { branch: branch.trim() } : {};

  const props = useFileSettingsDialog({
    ...dialog,
    loadFailed,
    saveFailed,
    queryKey: ["project-file-segmentation", organizationSlug, projectId, sourcePath, branch],
    refreshes: [
      ["project-files", organizationSlug, projectId],
      ["project-file-detail", organizationSlug, projectId, sourcePath],
    ],
    load: async () => {
      const response = await fetch(`${url}?${new URLSearchParams({ sourcePath, ...ofBranch })}`);
      if (!response.ok) {
        throw await readApiResponseError(response, loadFailed);
      }
      const body = (await response.json()) as {
        segmentation: FileSegmentation & { supportsSegmentation: boolean };
      };
      return body.segmentation;
    },
    save: async (segmentation: FileSegmentation) => {
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourcePath, segmentation, ...ofBranch }),
      });
      if (!response.ok) {
        throw await readApiResponseError(response, saveFailed);
      }
    },
  });

  return <SegmentationDialog {...props} />;
}
