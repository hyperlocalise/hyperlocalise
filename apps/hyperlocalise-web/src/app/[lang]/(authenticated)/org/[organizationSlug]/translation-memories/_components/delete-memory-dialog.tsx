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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { AffectedProjects } from "@/components/projects-menu/affected-projects";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import type { MemoryToDelete } from "../store/translation-memories-page-store";
import { deleteMemoryDialogMessages as messages } from "./delete-memory-dialog.messages";
import { buildMemoryDialogHref } from "./memory-page-dialog-url";

/**
 * Shows what deleting a workspace memory affects, and deletes it once its name is typed. The
 * library and the memory's page share it.
 */
export function DeleteMemoryDialog({
  organizationSlug,
  memory,
  onClose,
  onDeleted,
}: {
  organizationSlug: string;
  /** The memory to delete, or null while the dialog is closed. */
  memory: MemoryToDelete | null;
  onClose: () => void;
  /** Runs before the lists are read again, so a list can still say it on the row. */
  onDeleted: (memoryId: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading: isClientLoading } = useGoSvcClient();
  const memoryId = memory?.id ?? "";

  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug, memoryId],
    queryFn: async () => (await client.memory.projects.list(organizationSlug, memoryId)).projects,
    enabled: !isClientLoading && memory !== null,
    // An older list would leave out a project that started using the memory since.
    staleTime: 0,
  });
  const deleteMemory = useMutation({
    mutationFn: (id: string) => client.memory.delete(organizationSlug, id),
    onSuccess: async (_, id) => {
      onDeleted(id);
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        // The settings of each project list the memories it uses.
        queryClient.invalidateQueries({
          queryKey: ["project-translation-memories", organizationSlug],
        }),
      ]);
    },
  });

  const close = () => {
    onClose();
    deleteMemory.reset();
  };

  return (
    <DeleteDialog
      open={memory !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={<FormattedMessage {...messages.title} values={{ memoryName: memory?.name ?? "" }} />}
      description={
        <FormattedMessage {...messages.description} values={{ count: memory?.entryCount ?? 0 }} />
      }
      typeName={memory?.name ?? ""}
      confirmLabel={<FormattedMessage {...messages.confirm} />}
      // Nobody confirms a deletion before they have seen which projects it affects.
      confirmDisabled={!projectsQuery.isSuccess}
      pending={deleteMemory.isPending}
      failure={
        deleteMemory.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.deleteFailed)}
            reason={goSvcErrorMessage(deleteMemory.error, "")}
          />
        ) : null
      }
      onConfirm={() => {
        if (memory) deleteMemory.mutate(memory.id);
      }}
    >
      <AffectedProjects
        query={projectsQuery}
        title={(count) => <FormattedMessage {...messages.affectedProjects} values={{ count }} />}
        none={<FormattedMessage {...messages.noProjects} />}
        note={<FormattedMessage {...messages.translationsStay} />}
      />
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.exportHint} />
        </TypographyP>
        <Button
          variant="link"
          size="sm"
          disabled={deleteMemory.isPending}
          render={<OrgNavLink href={buildMemoryDialogHref(organizationSlug, memoryId, "export")} />}
          onClick={close}
        >
          <FormattedMessage {...messages.exportFirst} />
        </Button>
      </Row>
    </DeleteDialog>
  );
}
