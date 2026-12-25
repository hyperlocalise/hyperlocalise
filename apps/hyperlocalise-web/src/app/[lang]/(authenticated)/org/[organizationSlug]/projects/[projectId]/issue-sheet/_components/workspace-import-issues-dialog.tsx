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
import type { ComponentProps } from "react";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ImportIssuesDialog } from "@/packages/queries/creating-queries/import-issues-dialog";

/** Imports queries into a project of the workspace. */
export function WorkspaceImportIssuesDialog({
  organizationSlug,
  projectId,
  ...props
}: Omit<ComponentProps<typeof ImportIssuesDialog>, "onImport"> & {
  organizationSlug: string;
  projectId: string;
}) {
  const { client: goSvcClient } = useGoSvcClient();

  return (
    <ImportIssuesDialog
      {...props}
      onImport={async (file) => {
        try {
          const result = await goSvcClient.issueSheet.importCsv(organizationSlug, projectId, {
            ...file,
            options: { skipInvalidRows: true },
          });
          return result.import;
        } catch (error) {
          const hasReason = error instanceof GoSvcClientError && error.status !== null;
          throw new Error(hasReason ? error.message : "", { cause: error });
        }
      }}
    />
  );
}
