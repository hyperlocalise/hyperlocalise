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

import type { ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadGoogleDriveBrowsePages } from "@/lib/google-drive/browse-pages";
import { googleDriveFolderManagementMessages as messages } from "@/packages/integrations/connecting-google-drive/google-drive-folder-management.messages";
import { GoogleDriveFolderTree } from "@/packages/integrations/connecting-google-drive/google-drive-folder-tree";

/** Loads the drives, and a folder when it is opened. */
export function WorkspaceGoogleDriveFolderTree({
  organizationSlug,
  showTranslations = false,
  ...tree
}: Pick<
  ComponentProps<typeof GoogleDriveFolderTree>,
  "disabled" | "selectedDriveIds" | "lockedDriveIds" | "connectedItems" | "onToggle"
> & {
  organizationSlug: string;
  /** Lists the translations that we saved there too. */
  showTranslations?: boolean;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const reason = (error: unknown) =>
    new Error(goSvcErrorMessage(error, intl.formatMessage(messages.browseFailed)), {
      cause: error,
    });
  const drivesQuery = useQuery({
    queryKey: ["google-drive-drives", organizationSlug],
    enabled: tree.connectedItems === undefined && !loading,
    queryFn: ({ signal }) => client.googleDrive.listDrives(organizationSlug, { signal }),
  });

  return (
    <GoogleDriveFolderTree
      {...tree}
      drives={drivesQuery.data}
      isLoading={drivesQuery.isPending}
      loadError={drivesQuery.error ? reason(drivesQuery.error) : null}
      onLoadFolder={async (folder) => {
        try {
          const items = await loadGoogleDriveBrowsePages({
            fetchPage: (pageToken) =>
              client.googleDrive.listChildren(organizationSlug, {
                folderId: folder.id,
                driveId: folder.driveId ?? undefined,
                includeFiles: true,
                showTranslations,
                depth: folder.depth + 1,
                pageToken,
              }),
          });
          return items.map(({ id, name, mimeType, isFolder, classification }) => ({
            id,
            name,
            mimeType,
            isFolder,
            selectable: isFolder || classification.status === "supported",
          }));
        } catch (error) {
          throw reason(error);
        }
      }}
    />
  );
}
