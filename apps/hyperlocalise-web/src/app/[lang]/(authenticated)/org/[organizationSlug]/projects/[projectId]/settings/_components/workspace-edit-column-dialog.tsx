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
import { canDeleteIssueSheetColumn } from "@/lib/projects/issue-sheet/issue-sheet-column-guards";
import { EditColumnDialog } from "@/packages/queries/customizing-columns/edit-column-dialog";

/** Changes a column in a project of the workspace. */
export function WorkspaceEditColumnDialog({
  organizationSlug,
  projectId,
  onSaved,
  ...props
}: Omit<ComponentProps<typeof EditColumnDialog>, "custom" | "onSave"> & {
  organizationSlug: string;
  projectId: string;
  onSaved: () => Promise<void>;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const { column } = props;

  return (
    <EditColumnDialog
      {...props}
      custom={canDeleteIssueSheetColumn(column)}
      onSave={async (changes) => {
        await goSvcClient.issueSheet.columns
          .update(organizationSlug, projectId, column.id, changes)
          .catch((error: unknown) => {
            throw new Error(goSvcErrorMessage(error, ""), { cause: error });
          });
        await onSaved();
      }}
    />
  );
}
