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
import { useState, type ComponentProps } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { IssueRelationshipRows } from "@/packages/queries/answering-queries/issue-relationship-rows";

import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueDetailHref } from "./issue-detail-utils";
import { useIssueRelationshipMutations } from "./use-issue-relationship-mutations";
import { useIssueRelationshipSearch } from "./use-issue-relationship-search";

/** The queries this one is linked to, which it links and unlinks in the workspace. */
export function WorkspaceIssueRelationshipRows({
  organizationSlug,
  projectId,
  issueId,
  ...props
}: Omit<
  ComponentProps<typeof IssueRelationshipRows>,
  "renderIssueLink" | "search" | "onAdd" | "onRemove"
> & {
  organizationSlug: string;
  projectId: string;
  issueId: string;
}) {
  const scope = useIssueDetailLinkScope();
  const { createRelationship, deleteRelationship } = useIssueRelationshipMutations({
    organizationSlug,
    projectId,
    issueId,
  });
  const [searchText, setSearchText] = useState<string | null>(null);
  const searchQuery = useIssueRelationshipSearch({
    organizationSlug,
    excludeIssueId: issueId,
    query: searchText ?? "",
    enabled: searchText !== null,
  });

  return (
    <IssueRelationshipRows
      {...props}
      renderIssueLink={({ issue, ...link }) => (
        <OrgNavLink
          href={buildIssueDetailHref({
            organizationSlug,
            projectId: issue.projectId,
            issueId: issue.issueId,
            scope,
          })}
          {...link}
        />
      )}
      search={{
        onSearch: setSearchText,
        results: searchQuery.data ?? [],
        isSearching: searchQuery.isFetching,
      }}
      onAdd={(input) => createRelationship.mutateAsync(input)}
      onRemove={(relationshipId) => deleteRelationship.mutateAsync(relationshipId)}
    />
  );
}
