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
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { organizationImages } from "@/lib/files/organization-images";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  CreateIssueDialog,
  type NewIssue,
} from "@/packages/queries/creating-queries/create-issue-dialog";
import { issueSheetCreateIssueDialogMessages as messages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";

import { useAssignableIssueMembersQuery } from "../../../../_components/issue-detail/use-assignable-issue-members";
import { useIssueSheetColumnsQuery } from "../../../../_components/issue-detail/use-issue-sheet-columns-query";
import { useIssueSheetTemplateConfigQuery } from "../../../../_components/issue-detail/use-issue-sheet-template-config-query";
import { useProjectPageQuery } from "../../_components/project-page-shell";

/** Asks a query in a project of the workspace, or in the one someone picks. */
export function WorkspaceCreateIssueDialog({
  organizationSlug,
  onCreated,
  ...props
}: Omit<
  ComponentProps<typeof CreateIssueDialog>,
  "selectedProjectId" | "onSelectProject" | "project" | "images" | "onCreate"
> & {
  organizationSlug: string;
  onCreated: (issue: { id: string }) => Promise<void>;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const { open, projectId, projects, stringLink } = props;
  const [selectedProjectId, setSelectedProjectId] = useState(projectId ?? "");
  const resolvedProjectId = projectId ?? selectedProjectId;
  const enabled = open && Boolean(resolvedProjectId);

  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId: resolvedProjectId || undefined,
    enabled,
  });
  const columnsQuery = useIssueSheetColumnsQuery({
    organizationSlug,
    projectId: resolvedProjectId,
    enabled,
  });
  const templateConfigQuery = useIssueSheetTemplateConfigQuery({
    organizationSlug,
    projectId: resolvedProjectId || undefined,
    enabled,
  });
  const selectedProject = projects?.find((project) => project.id === resolvedProjectId);
  const projectQuery = useProjectPageQuery(organizationSlug, resolvedProjectId, {
    enabled: enabled && (Boolean(projectId) || !selectedProject?.targetLocales?.length),
  });

  const createIssue = async (issue: NewIssue) => {
    try {
      const created = await goSvcClient.issueSheet
        .create(organizationSlug, resolvedProjectId, issue)
        .catch((error: unknown) => {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.requestFailed)), {
            cause: error,
          });
        });
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The lists of queries say it themselves. The content editor has no place for it yet.
      if (stringLink) toast.success(intl.formatMessage(messages.issueAdded));
      await onCreated(created.issue);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.createFailed),
      );
      throw error;
    }
  };

  return (
    <CreateIssueDialog
      {...props}
      selectedProjectId={selectedProjectId}
      onSelectProject={setSelectedProjectId}
      project={{
        members: membersQuery.data?.members ?? [],
        isLoadingMembers: membersQuery.isLoading,
        columns: columnsQuery.data ?? NO_COLUMNS,
        templates: templateConfigQuery.data ?? null,
        areTemplatesMissing: templateConfigQuery.isLoading || templateConfigQuery.isError,
        localesProjectId: projectQuery.data?.id,
        targetLocales: projectQuery.data?.targetLocales,
        isLoadingLocales: projectQuery.isFetching,
      }}
      images={organizationImages({ organizationSlug, projectId: resolvedProjectId || null })}
      onCreate={createIssue}
    />
  );
}

const NO_COLUMNS: ComponentProps<typeof CreateIssueDialog>["project"]["columns"] = [];
