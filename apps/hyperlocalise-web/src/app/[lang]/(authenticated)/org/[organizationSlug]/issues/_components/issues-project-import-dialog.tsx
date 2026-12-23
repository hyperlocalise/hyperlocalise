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
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { IssueSheetImportFormat } from "@/lib/projects/issue-sheet/issue-sheet-import-format";

import { IssueSheetImportDialog } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-import-dialog";
import { issuesProjectImportDialogMessages } from "./issues-project-import-dialog.messages";
import { ArrowRightIcon } from "@phosphor-icons/react";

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
  projects: { id: string; name: string }[];
  onImported: () => Promise<void>;
  format?: IssueSheetImportFormat;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setSelectedProjectId("");
      setImportOpen(false);
      return;
    }
    if (projects.length === 1) {
      setSelectedProjectId(projects[0].id);
    }
  }, [open, projects]);

  const issueSheetQuery = useQuery({
    queryKey: ["issue-sheet", organizationSlug, selectedProjectId, "import-columns"],
    enabled: Boolean(selectedProjectId),
    queryFn: async () => {
      try {
        return await goSvcClient.issueSheet.columns.list(organizationSlug, selectedProjectId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Request failed"), { cause: error });
      }
    },
  });

  function closePicker() {
    onOpenChange(false);
    setSelectedProjectId("");
    setImportOpen(false);
  }

  function startImport() {
    if (!selectedProjectId) {
      return;
    }
    setImportOpen(true);
  }

  const projectItems = projects.map((project) => ({ value: project.id, label: project.name }));

  return (
    <>
      <Dialog open={open && !importOpen} onOpenChange={(next) => !next && closePicker()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...issuesProjectImportDialogMessages.title} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...issuesProjectImportDialogMessages.description} />
            </DialogDescription>
          </DialogHeader>
          {projects.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...issuesProjectImportDialogMessages.emptyProjects} />
            </Text>
          ) : (
            <Select
              value={selectedProjectId || null}
              items={projectItems}
              onValueChange={(value) => setSelectedProjectId(value ?? "")}
            >
              <SelectTrigger
                aria-label={intl.formatMessage(
                  issuesProjectImportDialogMessages.projectPlaceholder,
                )}
                width="full"
              >
                <SelectValue
                  placeholder={intl.formatMessage(
                    issuesProjectImportDialogMessages.projectPlaceholder,
                  )}
                />
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id} label={project.name}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closePicker}>
              <FormattedMessage {...issuesProjectImportDialogMessages.cancel} />
            </Button>
            <Button type="button" onClick={startImport} disabled={!selectedProjectId}>
              <FormattedMessage {...issuesProjectImportDialogMessages.continue} />
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedProjectId ? (
        <IssueSheetImportDialog
          open={importOpen}
          onOpenChange={(next) => {
            if (!next) {
              closePicker();
              return;
            }
            setImportOpen(true);
          }}
          organizationSlug={organizationSlug}
          projectId={selectedProjectId}
          columns={issueSheetQuery.data?.columns ?? []}
          onImported={onImported}
          format={format}
        />
      ) : null}
    </>
  );
}
