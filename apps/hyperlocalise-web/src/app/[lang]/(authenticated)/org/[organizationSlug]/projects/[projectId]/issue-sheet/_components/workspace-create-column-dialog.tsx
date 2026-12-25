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

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { uniqueIssueSheetColumnKey } from "@/packages/queries/creating-queries/issue-sheet-csv-import";
import { CreateColumnDialog } from "@/packages/queries/customizing-columns/create-column-dialog";

/** Adds a column to a project of the workspace. Its key is made from the name. */
export function WorkspaceCreateColumnDialog({
  organizationSlug,
  projectId,
  existingKeys,
  onCreated,
  ...props
}: Omit<ComponentProps<typeof CreateColumnDialog>, "onCreate"> & {
  organizationSlug: string;
  projectId: string;
  existingKeys: readonly string[];
  /** The new column shows in the list behind the dialog, before the dialog closes. */
  onCreated: (columnId: string) => Promise<void>;
}) {
  const { client: goSvcClient } = useGoSvcClient();

  return (
    <CreateColumnDialog
      {...props}
      onCreate={async (column) => {
        const created = await goSvcClient.issueSheet.columns
          .create(organizationSlug, projectId, {
            key: uniqueIssueSheetColumnKey(column.label, new Set(), existingKeys),
            ...column,
          })
          .catch((error: unknown) => {
            throw new Error(goSvcErrorMessage(error, ""), { cause: error });
          });
        await onCreated(created.column.id);
      }}
    />
  );
}
