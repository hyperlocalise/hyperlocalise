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
import { useState } from "react";
import { GlobeIcon, PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { ProjectsMenu } from "@/components/projects-menu/projects-menu";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { PropertyPill } from "@/components/ui/property-menu";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { createMemoryDialogMessages as messages } from "./create-memory-dialog.messages";
import { MEMORY_DESCRIPTION_MAX_LENGTH, MEMORY_NAME_MAX_LENGTH } from "./memory-details-dialog";

type CreateMemoryDialogProps = {
  organizationSlug: string;
  open: boolean;
  onClose: () => void;
  onCreated: (memoryId: string) => void;
  /** Switches to creating the memory from a file. */
  onImportFile: () => void;
};

/** Creates an empty workspace memory with its languages, and adds it to projects. */
export function CreateMemoryDialog(props: CreateMemoryDialogProps) {
  // Each time it opens it starts empty, and keeps what was typed while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <CreateMemoryForm key={opened.count} {...props} />;
}

function CreateMemoryForm({
  organizationSlug,
  open,
  onClose,
  onCreated,
  onImportFile,
}: CreateMemoryDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceLocale, setSourceLocale] = useState("");
  const [targetLocales, setTargetLocales] = useState<string[]>([]);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const projectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug],
    queryFn: async () => (await client.project.list(organizationSlug)).projects,
    enabled: open && !loading,
    select: (projects) =>
      projects
        .map(({ id, name, icon }) => ({ id, name, icon }))
        .toSorted((left, right) => left.name.localeCompare(right.name)),
  });

  const create = useMutation({
    // One request: go-svc saves the memory and its projects together, or neither.
    mutationFn: () =>
      client.memory.create(organizationSlug, {
        name: name.trim(),
        description: description.trim(),
        sourceLocale,
        targetLocales,
        projectIds,
      }),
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

  function submit() {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    create.mutate();
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !create.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.create} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      pending={create.isPending}
      onSubmit={submit}
      errors={[shown.sourceLocale, shown.targetLocales]}
      failure={
        create.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.createFailed)}
            reason={goSvcErrorMessage(create.error, intl.formatMessage(messages.createFailed))}
          />
        ) : null
      }
      note={
        projectIds.length > 0 ? (
          <FormattedMessage
            {...messages.projectsHint}
            values={{ role: intl.formatMessage(memoryRoleSelectMessages.reference) }}
          />
        ) : sourceLocale ? (
          <FormattedMessage {...messages.sourceLocaleHint} />
        ) : null
      }
      properties={
        <>
          <LocaleMenu
            name={intl.formatMessage(messages.sourceLocaleLabel)}
            placeholder={intl.formatMessage(messages.sourceLocalePlaceholder)}
            icon={<GlobeIcon />}
            value={sourceLocale || null}
            locales={COMMON_LOCALES}
            disabled={create.isPending}
            onValueChange={(locale) => {
              setSourceLocale(locale);
              setTargetLocales(targetLocales.filter((target) => target !== locale));
            }}
          />
          <LocalesMenu
            name={intl.formatMessage(messages.targetLocalesLabel)}
            placeholder={intl.formatMessage(messages.targetLocalesPlaceholder)}
            value={targetLocales}
            sourceLocale={sourceLocale}
            disabled={create.isPending}
            onValueChange={setTargetLocales}
          />
          <ProjectsMenu
            name={intl.formatMessage(messages.projectsLabel)}
            placeholder={intl.formatMessage(messages.projectsPlaceholder)}
            projects={projectsQuery.data ?? []}
            value={projectIds}
            loading={projectsQuery.isPending}
            onRetry={projectsQuery.isError ? () => void projectsQuery.refetch() : undefined}
            disabled={create.isPending}
            onValueChange={setProjectIds}
          />
          <PropertyPill
            empty
            icon={<UploadSimpleIcon />}
            disabled={create.isPending}
            onClick={onImportFile}
          >
            <FormattedMessage {...messages.importFile} />
          </PropertyPill>
        </>
      }
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={name}
        error={shown.name}
        disabled={create.isPending}
        onValueChange={setName}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={description}
        error={shown.description}
        disabled={create.isPending}
        onValueChange={setDescription}
      />
    </FormDialog>
  );
}
