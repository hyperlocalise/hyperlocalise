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
import { useId, useState, type FormEvent } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Textarea } from "@/components/ui/textarea";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { ProjectSourceLocalePicker } from "../../projects/_components/project-locale-picker";
import { createMemoryDialogMessages as messages } from "./create-memory-dialog.messages";
import { MEMORY_DESCRIPTION_MAX_LENGTH, MEMORY_NAME_MAX_LENGTH } from "./memory-details-dialog";
import { MemoryTargetLocalesField } from "./memory-target-locales-field";

type ProjectOption = { id: string; name: string };

type CreateMemoryDialogProps = {
  organizationSlug: string;
  open: boolean;
  onClose: () => void;
  onCreated: (memoryId: string) => void;
  /** Switches to creating the memory from a file. */
  onImportFile: () => void;
};

/** Creates an empty workspace memory with its languages, and adds it to projects. */
export function CreateMemoryDialog({ open, onClose, ...props }: CreateMemoryDialogProps) {
  const [isCreating, setIsCreating] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isCreating) onClose();
      }}
    >
      <DialogContent size="lg">
        <CreateMemoryForm onClose={onClose} onCreatingChange={setIsCreating} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function CreateMemoryForm({
  organizationSlug,
  onClose,
  onCreated,
  onImportFile,
  onCreatingChange,
}: Omit<CreateMemoryDialogProps, "open"> & { onCreatingChange: (isCreating: boolean) => void }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceLocale, setSourceLocale] = useState("");
  const [targetLocales, setTargetLocales] = useState<string[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const create = useMutation({
    // One request: go-svc saves the memory and its projects together, or neither.
    mutationFn: () =>
      client.memory.create(organizationSlug, {
        name: name.trim(),
        description: description.trim(),
        sourceLocale,
        targetLocales,
        projectIds: projects.map((project) => project.id),
      }),
    onMutate: () => onCreatingChange(true),
    onSettled: () => onCreatingChange(false),
    onSuccess: async ({ memory }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        // The settings of each project list the memories it uses.
        queryClient.invalidateQueries({
          queryKey: ["project-translation-memories", organizationSlug],
        }),
      ]);
      toast.success(intl.formatMessage(messages.created));
      onClose();
      onCreated(memory.id);
    },
  });

  const tooLong = (text: string, max: number) =>
    text.trim().length > max ? intl.formatMessage(messages.tooLong, { max }) : undefined;
  const errors = {
    name: name.trim()
      ? tooLong(name, MEMORY_NAME_MAX_LENGTH)
      : intl.formatMessage(messages.nameRequired),
    description: tooLong(description, MEMORY_DESCRIPTION_MAX_LENGTH),
    sourceLocale: sourceLocale ? undefined : intl.formatMessage(messages.sourceLocaleRequired),
    targetLocales:
      targetLocales.length > 0 ? undefined : intl.formatMessage(messages.targetLocalesRequired),
  };
  const shown: Partial<typeof errors> = submitted ? errors : { description: errors.description };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (create.isPending || Object.values(errors).some(Boolean)) return;
    create.mutate();
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.title} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.description} />
        </DialogDescription>
      </DialogHeader>
      <Box display="grid" spacing="2u">
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.nameLabel} />
          </FieldLabel>
          <Input
            value={name}
            disabled={create.isPending}
            placeholder={intl.formatMessage(messages.namePlaceholder)}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError errors={shown.name ? [{ message: shown.name }] : undefined} />
        </Field>
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.descriptionLabel} />
          </FieldLabel>
          <Textarea
            value={description}
            disabled={create.isPending}
            placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
            onChange={(event) => setDescription(event.target.value)}
          />
          <FieldError errors={shown.description ? [{ message: shown.description }] : undefined} />
        </Field>
        <ProjectSourceLocalePicker
          value={sourceLocale}
          onChange={(locale) => {
            setSourceLocale(locale);
            setTargetLocales(targetLocales.filter((target) => target !== locale));
          }}
          disabled={create.isPending}
          error={shown.sourceLocale}
          description={<FormattedMessage {...messages.sourceLocaleHint} />}
        />
        <MemoryTargetLocalesField
          value={targetLocales}
          onChange={setTargetLocales}
          sourceLocale={sourceLocale}
          disabled={create.isPending}
          error={shown.targetLocales}
        />
        <MemoryProjectsField
          organizationSlug={organizationSlug}
          value={projects}
          disabled={create.isPending}
          onChange={setProjects}
        />
      </Box>
      {create.error ? (
        <Alert intent="destructive" announce="urgent">
          <WarningCircleIcon />
          <AlertDescription>
            {goSvcErrorMessage(create.error, intl.formatMessage(messages.createFailed))}
          </AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="link" disabled={create.isPending} onClick={onImportFile}>
          <FormattedMessage {...messages.importFile} />
        </Button>
        <Button type="button" variant="outline" disabled={create.isPending} onClick={onClose}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button
          type="submit"
          pending={create.isPending}
          pendingLabel={<FormattedMessage {...messages.creating} />}
        >
          <FormattedMessage {...messages.create} />
        </Button>
      </DialogFooter>
    </form>
  );
}

function MemoryProjectsField({
  organizationSlug,
  value,
  onChange,
  disabled,
}: {
  organizationSlug: string;
  value: ProjectOption[];
  onChange: (projects: ProjectOption[]) => void;
  disabled: boolean;
}) {
  const intl = useIntl();
  const inputId = useId();
  const { client, loading } = useGoSvcClient();
  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug],
    queryFn: async () => (await client.project.list(organizationSlug)).projects,
    enabled: !loading,
    select: (projects): ProjectOption[] =>
      projects
        .map(({ id, name }) => ({ id, name }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
  });

  return (
    <Field density="compact">
      <FieldLabel htmlFor={inputId}>
        <FormattedMessage {...messages.projectsLabel} />
      </FieldLabel>
      {projectsQuery.isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.projectsFailed} />}
          onRetry={() => void projectsQuery.refetch()}
          retrying={projectsQuery.isFetching}
        />
      ) : (
        <Combobox
          multiple
          items={projectsQuery.data ?? []}
          value={value}
          disabled={disabled}
          itemToValue={(project) => project.id}
          itemToLabel={(project) => project.name}
          onValueChange={onChange}
        >
          <ComboboxChips maxHeight="small">
            <ComboboxValue>
              {value.map((project) => (
                <ComboboxChip
                  key={project.id}
                  value={project}
                  removeLabel={intl.formatMessage(messages.removeProject, {
                    project: project.name,
                  })}
                >
                  {project.name}
                </ComboboxChip>
              ))}
            </ComboboxValue>
            <ComboboxChipsInput
              id={inputId}
              placeholder={intl.formatMessage(messages.projectsPlaceholder)}
            />
          </ComboboxChips>
          <ComboboxContent>
            <ComboboxEmpty>
              <FormattedMessage {...messages.noProjects} />
            </ComboboxEmpty>
            <ComboboxList<ProjectOption>>
              {(project) => (
                <ComboboxItem key={project.id} value={project}>
                  {project.name}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
      <FieldDescription>
        <FormattedMessage
          {...messages.projectsHint}
          values={{ role: intl.formatMessage(memoryRoleSelectMessages.reference) }}
        />
      </FieldDescription>
    </Field>
  );
}
