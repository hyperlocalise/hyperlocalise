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
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  normalizeImportSettings,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";
import { ImportFiltersDialog } from "@/packages/files/changing-files/import-filters-dialog";
import { importFiltersDialogMessages as messages } from "@/packages/files/changing-files/import-filters-dialog.messages";

import {
  useFileSettingsDialog,
  type ProjectFileSettingsDialogProps,
} from "./use-file-settings-dialog";

function importSettingsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
}

export function ProjectFileImportSettingsDialog({
  organizationSlug,
  projectId,
  sourcePath,
  branch,
  ...dialog
}: ProjectFileSettingsDialogProps) {
  const intl = useIntl();
  const loadFailed = intl.formatMessage(messages.loadFailed);
  const saveFailed = intl.formatMessage(messages.saveFailed);
  const param = { organizationSlug, projectId };
  const ofBranch = branch?.trim() ? { branch: branch.trim() } : {};

  const props = useFileSettingsDialog({
    ...dialog,
    loadFailed,
    saveFailed,
    queryKey: ["project-file-import-settings", organizationSlug, projectId, sourcePath, branch],
    refreshes: [
      // The file is read again, so the tree shows it ingesting and polls until it is done.
      ["project-files", organizationSlug, projectId],
      ["project-file-detail", organizationSlug, projectId, sourcePath],
    ],
    load: async () => {
      const response = await importSettingsApi().$get({
        param,
        query: { sourcePath, ...ofBranch },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, loadFailed);
      }
      return normalizeImportSettings((await response.json()).importSettings);
    },
    save: async (importSettings: RepositorySourceFileImportSettings) => {
      const response = await importSettingsApi().$patch({
        param,
        json: { sourcePath, importSettings, ...ofBranch },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, saveFailed);
      }
    },
  });

  const hasSheets = /\.xlsx$/i.test(sourcePath);
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const sheets = useQuery({
    queryKey: ["project-file-sheets", organizationSlug, projectId, sourcePath, branch],
    enabled: dialog.open && hasSheets && !goSvcLoading,
    // A new version of the file can have other sheets.
    staleTime: 0,
    queryFn: ({ signal }) =>
      goSvcClient.project.fileSheets(
        organizationSlug,
        projectId,
        { sourcePath, branch },
        { signal },
      ),
  });

  return (
    <ImportFiltersDialog
      sourcePath={sourcePath}
      sheets={
        hasSheets
          ? {
              names: sheets.data ?? null,
              loadFailure: sheets.isError
                ? {
                    reason: sheets.error.message,
                    retrying: sheets.isFetching,
                    onRetry: () => void sheets.refetch(),
                  }
                : null,
            }
          : null
      }
      {...props}
    />
  );
}
