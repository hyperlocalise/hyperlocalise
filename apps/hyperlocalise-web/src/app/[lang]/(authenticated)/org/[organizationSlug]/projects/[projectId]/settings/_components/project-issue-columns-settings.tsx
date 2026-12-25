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
import { useQueryClient } from "@tanstack/react-query";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { QueryColumnsPanel } from "@/packages/projects/setting-up-queries/query-columns-panel";

import {
  issueSheetColumnsQueryKey,
  useIssueSheetColumnsQuery,
} from "../../../../_components/issue-detail/use-issue-sheet-columns-query";
import { WorkspaceCreateColumnDialog } from "../../issue-sheet/_components/workspace-create-column-dialog";

/** Loads and saves the query columns of a project of the workspace. */
export function ProjectIssueColumnsSettings({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const columnsQuery = useIssueSheetColumnsQuery({ organizationSlug, projectId });
  const columnsApi = goSvcClient.issueSheet.columns;

  async function reload() {
    await queryClient.invalidateQueries({
      queryKey: issueSheetColumnsQueryKey(organizationSlug, projectId),
    });
    await queryClient.invalidateQueries({
      queryKey: ["issue-sheet", organizationSlug, projectId],
    });
  }

  return (
    <QueryColumnsPanel
      columns={columnsQuery.data}
      isLoading={columnsQuery.isLoading}
      isError={columnsQuery.isError}
      renderCreateDialog={(props) => (
        <WorkspaceCreateColumnDialog
          organizationSlug={organizationSlug}
          projectId={projectId}
          {...props}
        />
      )}
      onRetry={() => void columnsQuery.refetch()}
      onReload={reload}
      onChangeColumn={(columnId, change) =>
        withGoSvcErrorReason(columnsApi.update(organizationSlug, projectId, columnId, change))
      }
      onReorderColumns={(columnIds) =>
        withGoSvcErrorReason(columnsApi.reorder(organizationSlug, projectId, columnIds))
      }
      onDeleteColumn={(columnId) =>
        withGoSvcErrorReason(columnsApi.delete(organizationSlug, projectId, columnId))
      }
    />
  );
}
