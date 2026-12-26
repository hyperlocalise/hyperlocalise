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
import { QueryTemplatesPanel } from "@/packages/projects/setting-up-queries/query-templates-panel";

import { useAssignableIssueMembersQuery } from "../../../../_components/issue-detail/use-assignable-issue-members";
import {
  issueSheetTemplateConfigQueryKey,
  useIssueSheetTemplateConfigQuery,
  type IssueSheetTemplateConfig,
} from "../../../../_components/issue-detail/use-issue-sheet-template-config-query";

/** Loads and saves the query templates of a project of the workspace. */
export function ProjectIssueTemplatesPanel({
  organizationSlug,
  projectId,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const configQuery = useIssueSheetTemplateConfigQuery({ organizationSlug, projectId });
  const membersQuery = useAssignableIssueMembersQuery({ organizationSlug, projectId });

  return (
    <QueryTemplatesPanel
      config={configQuery.data}
      isLoading={configQuery.isLoading}
      isError={configQuery.isError}
      members={membersQuery.data?.members ?? []}
      areMembersLoading={membersQuery.isLoading}
      onRetry={() => void configQuery.refetch()}
      onSave={async (input) => {
        const body = (await withGoSvcErrorReason(
          goSvcClient.issueSheet.templateConfig.update(organizationSlug, projectId, input),
        )) as { templateConfig: IssueSheetTemplateConfig };
        queryClient.setQueryData(
          issueSheetTemplateConfigQueryKey(organizationSlug, projectId),
          body.templateConfig,
        );
      }}
      onDirtyChange={onDirtyChange}
    />
  );
}
