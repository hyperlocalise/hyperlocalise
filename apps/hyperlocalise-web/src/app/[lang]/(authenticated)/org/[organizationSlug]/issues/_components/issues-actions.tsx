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
import { useOpenCreateFromUrl } from "@/hooks/use-open-create-from-url";
import { useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { IssueSheetImportFormat } from "@/lib/projects/issue-sheet/issue-sheet-import-format";
import { Row } from "@/components/ui/layout/row";

import { IssueSheetCreateIssueDialog } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-create-issue-dialog";
import { IssueSheetImportMenu } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-import-menu";
import { issuesActionsMessages } from "./issues-actions.messages";
import { IssuesProjectImportDialog } from "./issues-project-import-dialog";

export function IssuesActions({
  organizationSlug,
  onIssuesChanged,
  onIssueCreated,
  createdLabel = null,
}: {
  organizationSlug: string;
  onIssuesChanged: () => Promise<void>;
  onIssueCreated: (issue: { id: string }) => Promise<void>;
  /** The `labelAt()` of `useDoneMark`, for a query just created. */
  createdLabel?: string | null;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<IssueSheetImportFormat>("csv");
  const { client: goSvcClient } = useGoSvcClient();

  const projectsQuery = useQuery({
    queryKey: ["projects", organizationSlug],
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.list(organizationSlug);
        return body.projects.map((project) => ({
          id: project.id,
          name: project.name,
          icon: project.icon,
          targetLocales: project.targetLocales ?? [],
        }));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Couldn't load projects"), { cause: error });
      }
    },
  });

  const projects = projectsQuery.data ?? [];
  useOpenCreateFromUrl(() => setCreateOpen(true), { ready: !projectsQuery.isLoading });

  return (
    <>
      <Row spacing="1u" alignY="center" width="auto">
        <IssueSheetImportMenu
          variant="quiet"
          size="compact"
          disabled={projectsQuery.isLoading}
          onSelectFormat={(nextFormat) => {
            setImportFormat(nextFormat);
            setImportOpen(true);
          }}
        />
        <Button
          type="button"
          size="compact"
          done={createdLabel}
          onClick={() => setCreateOpen(true)}
          disabled={projectsQuery.isLoading}
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...issuesActionsMessages.issue} />
        </Button>
      </Row>

      <IssueSheetCreateIssueDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        organizationSlug={organizationSlug}
        projects={projects}
        onCreated={onIssueCreated}
      />
      <IssuesProjectImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        organizationSlug={organizationSlug}
        projects={projects}
        onImported={onIssuesChanged}
        format={importFormat}
      />
    </>
  );
}
