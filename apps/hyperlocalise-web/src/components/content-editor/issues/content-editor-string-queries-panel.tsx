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
import { useRouter } from "next/navigation";
import { FormattedMessage } from "react-intl";

import { WorkspaceIssueGroupedList } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/workspace-issue-grouped-list";
import { buildIssueDetailHref } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-utils";
import {
  ContentEditorNoQueries,
  ContentEditorQueriesPanel,
} from "@/packages/content-editor/linking-queries/queries-panel";
import { contentEditorEditorIssuesSectionMessages as messages } from "@/packages/content-editor/linking-queries/queries-panel.messages";

import { useContentEditorStringQueries } from "./use-content-editor-string-queries";

/** The list of the open string's queries, in the Queries panel. */
export function ContentEditorStringQueriesPanel({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
  sourceText,
  onCreate,
}: {
  organizationSlug: string;
  projectId: string;
  translationKeyId: string | null;
  targetLocale: string | null;
  sourceText?: string;
  /** Left out for people who can't create queries. */
  onCreate?: () => void;
}) {
  const router = useRouter();
  const queries = useContentEditorStringQueries({
    organizationSlug,
    projectId,
    translationKeyId,
    targetLocale,
    isListed: true,
  });

  return (
    <ContentEditorQueriesPanel available={Boolean(translationKeyId)} onCreate={onCreate}>
      <WorkspaceIssueGroupedList
        layout="stacked"
        organizationSlug={organizationSlug}
        issues={queries.issues}
        showProject={false}
        isLoading={queries.isLoading}
        isError={queries.isError}
        onIssueActivate={(issue) => {
          router.push(buildIssueDetailHref({ organizationSlug, projectId, issueId: issue.id }));
        }}
        empty={<ContentEditorNoQueries sourceText={sourceText} />}
        error={<FormattedMessage {...messages.loadError} />}
      />
    </ContentEditorQueriesPanel>
  );
}
