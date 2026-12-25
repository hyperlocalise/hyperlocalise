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

import { ISSUE_BULK_ACTION_MAX_ITEMS } from "@/api/routes/issues/issues-bulk.schema";
import { IssueBulkActionBar } from "@/packages/queries/tracking-queries/issue-bulk-action-bar";

import { useAssignableIssueMembersQuery } from "./issue-detail/use-assignable-issue-members";

/** The bar for selected queries, with the people of the project they are in. */
export function WorkspaceIssueBulkActionBar({
  organizationSlug,
  selectedProjectIds,
  ...props
}: Omit<
  ComponentProps<typeof IssueBulkActionBar>,
  "maxSelected" | "canAssign" | "members" | "isLoadingMembers"
> & {
  organizationSlug: string;
  selectedProjectIds: Set<string>;
}) {
  const projectId = selectedProjectIds.size === 1 ? [...selectedProjectIds][0] : undefined;
  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId,
    enabled: Boolean(projectId) && props.selectedCount > 0,
  });

  return (
    <IssueBulkActionBar
      {...props}
      maxSelected={ISSUE_BULK_ACTION_MAX_ITEMS}
      canAssign={Boolean(projectId)}
      members={membersQuery.data?.members ?? []}
      isLoadingMembers={membersQuery.isLoading}
    />
  );
}
