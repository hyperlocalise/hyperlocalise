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
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { IssueSheetImportFormat } from "@/packages/queries/creating-queries/issue-sheet-import-format";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { WorkspaceImportIssuesDialog } from "../../projects/[projectId]/issue-sheet/_components/workspace-import-issues-dialog";
import { issuesProjectImportDialogMessages as messages } from "./issues-project-import-dialog.messages";

type ImportProject = { id: string; name: string; icon?: ProjectIcon | null };

const projectIconTile = ({ id, icon }: ImportProject) => (
  <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />
);

/** Imports queries from outside a project, so it asks for the project first. */
export function IssuesProjectImportDialog({
  open,
  onOpenChange,
  organizationSlug,
  projects,
  onImported,
  format,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projects: readonly ImportProject[];
  onImported: () => Promise<void>;
  format?: IssueSheetImportFormat;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const project = projects.length === 1 ? projects[0] : projects.find(({ id }) => id === pickedId);
  const projectId = project?.id ?? "";
  const label = intl.formatMessage(messages.projectPlaceholder);

  const columnsQuery = useQuery({
    queryKey: ["issue-sheet", organizationSlug, projectId, "import-columns"],
    enabled: open && Boolean(projectId),
    queryFn: async () => {
      try {
        return await goSvcClient.issueSheet.columns.list(organizationSlug, projectId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Request failed"), { cause: error });
      }
    },
  });

  return (
    <WorkspaceImportIssuesDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPickedId(null);
        onOpenChange(next);
      }}
      organizationSlug={organizationSlug}
      projectId={projectId}
      columns={columnsQuery.data?.columns ?? []}
      onImported={onImported}
      format={format}
      fileDisabled={!projectId || !columnsQuery.isSuccess}
      projectPicker={
        <OptionRow
          label={label}
          help={projects.length === 0 ? <FormattedMessage {...messages.emptyProjects} /> : null}
          error={columnsQuery.isError ? intl.formatMessage(messages.columnsFailed) : null}
        >
          <PropertyMenu
            name={label}
            value={project?.name ?? intl.formatMessage(messages.chooseProject)}
            icon={project ? projectIconTile(project) : <ProjectsIcon />}
            empty={!project}
            showCaret
            disabled={projects.length === 0}
            searchPlaceholder={intl.formatMessage(messages.searchProject)}
            groups={[
              {
                id: "projects",
                options: projects.map((option) => ({
                  value: option.id,
                  label: option.name,
                  icon: projectIconTile(option),
                  checked: option.id === projectId,
                  onSelect: () => setPickedId(option.id),
                })),
              },
            ]}
          />
        </OptionRow>
      }
    />
  );
}
