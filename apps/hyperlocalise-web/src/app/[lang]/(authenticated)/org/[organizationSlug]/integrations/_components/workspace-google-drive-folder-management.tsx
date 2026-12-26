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
"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GoogleDriveFolderManagement } from "@/packages/integrations/connecting-google-drive/google-drive-folder-management";
import { googleDriveFolderManagementMessages as messages } from "@/packages/integrations/connecting-google-drive/google-drive-folder-management.messages";

import { WorkspaceGoogleDriveFolderTree } from "./workspace-google-drive-folder-tree";

export function WorkspaceGoogleDriveFolderManagement({
  organizationSlug,
  disabled = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const queryKey = ["google-drive-folders", organizationSlug];
  const foldersQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: ({ signal }) => client.googleDrive.listFolders(organizationSlug, { signal }),
  });

  return (
    <GoogleDriveFolderManagement
      folders={foldersQuery.data ?? []}
      isLoading={foldersQuery.isPending}
      isError={foldersQuery.isError}
      disabled={disabled}
      renderTree={(tree) => (
        <WorkspaceGoogleDriveFolderTree organizationSlug={organizationSlug} {...tree} />
      )}
      onAddFolder={async (folder) => {
        await client.googleDrive.addFolder(organizationSlug, folder);
      }}
      onFoldersAdded={() => void queryClient.invalidateQueries({ queryKey })}
      onRemoveFolder={async (id) => {
        try {
          await client.googleDrive.deleteFolder(organizationSlug, id);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.removeFailed)), {
            cause: error,
          });
        }
        await queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
