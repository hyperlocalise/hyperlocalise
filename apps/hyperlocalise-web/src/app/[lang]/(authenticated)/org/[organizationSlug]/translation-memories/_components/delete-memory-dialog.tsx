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
import { memo, useState } from "react";
import { TrashIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import type { MemoryToDelete } from "../store/translation-memories-page-store";
import { deleteMemoryDialogMessages as messages } from "./delete-memory-dialog.messages";
import { buildMemoryDialogHref } from "./memory-page-dialog-url";

type DeleteMemoryDialogProps = {
  organizationSlug: string;
  /** The memory to delete, or null while the dialog is closed. */
  memory: MemoryToDelete | null;
  onClose: () => void;
  onDeleted?: () => void;
};

/**
 * Shows what deleting a workspace memory affects, and deletes it once its name is typed. The
 * library and the memory's page share it.
 */
export function DeleteMemoryDialog({ memory, onClose, ...props }: DeleteMemoryDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  return (
    <AlertDialog
      open={memory !== null}
      onOpenChange={(open) => {
        if (!open && !isDeleting) onClose();
      }}
    >
      <AlertDialogContent>
        <DeleteMemoryDialogBody
          memory={memory}
          onClose={onClose}
          onDeletingChange={setIsDeleting}
          {...props}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

type BodyProps = DeleteMemoryDialogProps & { onDeletingChange: (isDeleting: boolean) => void };

/** Keeps the last memory on show while the dialog fades out, after the caller has cleared it. */
const DeleteMemoryDialogBody = memo(
  function DeleteMemoryDialogBody({ memory, ...props }: BodyProps) {
    return memory ? <DeleteMemoryForm key={memory.id} memory={memory} {...props} /> : null;
  },
  (_, next) => next.memory === null,
);

function DeleteMemoryForm({
  organizationSlug,
  memory,
  onClose,
  onDeleted,
  onDeletingChange,
}: BodyProps & { memory: MemoryToDelete }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading: isClientLoading } = useGoSvcClient();
  const [typedName, setTypedName] = useState("");

  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug, memory.id],
    queryFn: async () => (await client.memory.projects.list(organizationSlug, memory.id)).projects,
    enabled: !isClientLoading,
    // An older list would leave out a project that started using the memory since.
    staleTime: 0,
  });
  const deleteMemory = useMutation({
    mutationFn: () => client.memory.delete(organizationSlug, memory.id),
    onMutate: () => onDeletingChange(true),
    onSettled: () => onDeletingChange(false),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        // The settings of each project list the memories it uses.
        queryClient.invalidateQueries({
          queryKey: ["project-translation-memories", organizationSlug],
        }),
      ]);
      toast.success(intl.formatMessage(messages.deleted));
      onClose();
      onDeleted?.();
    },
  });

  // Nobody confirms a deletion before they have seen which projects it affects.
  const confirmed = projectsQuery.isSuccess && typedName.trim() === memory.name.trim();
  const submit = () => {
    if (confirmed && !deleteMemory.isPending) deleteMemory.mutate();
  };

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          <FormattedMessage {...messages.title} values={{ memoryName: memory.name }} />
        </AlertDialogTitle>
        <AlertDialogDescription>
          <FormattedMessage {...messages.description} values={{ count: memory.entryCount }} />
        </AlertDialogDescription>
      </AlertDialogHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Box display="grid" spacing="2u">
          {projectsQuery.data ? (
            <AffectedProjects projects={projectsQuery.data} />
          ) : projectsQuery.isError ? (
            <LoadError
              size="compact"
              title={<FormattedMessage {...messages.projectsFailed} />}
              onRetry={() => void projectsQuery.refetch()}
              retrying={projectsQuery.isFetching}
            />
          ) : (
            <Skeleton
              height={24}
              role="status"
              aria-label={intl.formatMessage(messages.projectsLoading)}
            />
          )}
          <Row spacing="1u" alignX="spaceBetween" alignY="center">
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.exportHint} />
            </TypographyP>
            <Button
              variant="link"
              size="sm"
              disabled={deleteMemory.isPending}
              render={
                <OrgNavLink href={buildMemoryDialogHref(organizationSlug, memory.id, "export")} />
              }
              onClick={onClose}
            >
              <FormattedMessage {...messages.exportFirst} />
            </Button>
          </Row>
          <Field density="compact">
            <FieldLabel>
              <FormattedMessage
                {...messages.confirmNameLabel}
                values={{ memoryName: memory.name }}
              />
            </FieldLabel>
            <Input
              autoComplete="off"
              spellCheck={false}
              value={typedName}
              disabled={deleteMemory.isPending}
              onChange={(event) => setTypedName(event.target.value)}
            />
          </Field>
        </Box>
      </form>
      {deleteMemory.error ? (
        <Alert intent="destructive" announce="urgent">
          <WarningCircleIcon />
          <AlertDescription>
            {goSvcErrorMessage(deleteMemory.error, intl.formatMessage(messages.deleteFailed))}
          </AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={deleteMemory.isPending}>
          <FormattedMessage {...messages.cancel} />
        </AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          disabled={!confirmed}
          pending={deleteMemory.isPending}
          pendingLabel={<FormattedMessage {...messages.deleting} />}
          onClick={submit}
        >
          <TrashIcon data-icon="inline-start" />
          <FormattedMessage {...messages.confirm} />
        </Button>
      </AlertDialogFooter>
    </>
  );
}

function AffectedProjects({
  projects,
}: {
  projects: readonly { projectId: string; projectName: string }[];
}) {
  return (
    <Box
      display="grid"
      spacing="1u"
      border="standard"
      borderRadius="medium"
      paddingX="1.5u"
      paddingY="1.5u"
    >
      {projects.length === 0 ? (
        <TypographyP size="small">
          <FormattedMessage {...messages.noProjects} />
        </TypographyP>
      ) : (
        <>
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...messages.affectedProjects} values={{ count: projects.length }} />
          </TypographyP>
          <ScrollArea maxHeight="xsmall" overscroll="contain">
            <List direction="row" spacing="0.5u">
              {projects.map((project) => (
                <Box tagName="li" key={project.projectId}>
                  <Badge intent="neutral" appearance="muted">
                    {project.projectName}
                  </Badge>
                </Box>
              ))}
            </List>
          </ScrollArea>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.translationsStay} />
          </TypographyP>
        </>
      )}
    </Box>
  );
}
