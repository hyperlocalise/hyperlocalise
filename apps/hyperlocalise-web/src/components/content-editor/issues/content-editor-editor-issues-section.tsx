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
import { useEffect, useEffectEvent } from "react";
import { useIntl } from "react-intl";

import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { issueSheetCreateIssueDialogMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";

import { useContentEditorStringQueries } from "./use-content-editor-string-queries";

/**
 * Counts the open string's queries for the badge on the Queries panel, and holds the New query
 * dialog, which opens with or without that panel.
 */
export function ContentEditorEditorIssuesSection({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
  stringLink,
  canCreate,
  onOpenIssueCountChange,
  createOpen = false,
  onCreateOpenChange,
  onQueryCreated,
}: {
  organizationSlug: string;
  projectId: string;
  translationKeyId: string | null;
  targetLocale: string | null;
  stringLink: NewIssueStringLink | null;
  canCreate: boolean;
  onOpenIssueCountChange?: (openIssueCount: number) => void;
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
  onQueryCreated?: () => void;
}) {
  const intl = useIntl();
  const results = useContentEditorResults();
  const { openCount, data, refresh } = useContentEditorStringQueries({
    organizationSlug,
    projectId,
    translationKeyId,
    targetLocale,
  });
  const reportOpenIssueCount = useEffectEvent((count: number) => {
    onOpenIssueCountChange?.(count);
  });

  useEffect(() => {
    // Each string's own answer counts, also when it has as many as the string before it.
    if (data) {
      reportOpenIssueCount(openCount);
    }
  }, [data, openCount]);

  if (!canCreate || !stringLink) {
    return null;
  }

  return (
    <WorkspaceCreateIssueDialog
      open={createOpen}
      onOpenChange={(next) => onCreateOpenChange?.(next)}
      organizationSlug={organizationSlug}
      projectId={projectId}
      stringLink={stringLink}
      // CAT's fixed default, independent of the project's configured default template. Still
      // swappable or removable in the dialog before creating.
      initialTemplateKey="tpl_context_request"
      onCreated={async () => {
        onQueryCreated?.();
        results.showOnString(stringLink.segmentId, {
          title: intl.formatMessage(issueSheetCreateIssueDialogMessages.issueAdded),
        });
        await refresh();
      }}
    />
  );
}
