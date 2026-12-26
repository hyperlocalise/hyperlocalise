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
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { ProjectsMenu, type ProjectsMenuProject } from "@/components/projects-menu/projects-menu";
import { memoryRoleSelectMessages } from "@/packages/projects/using-translation-memories/memory-role-select.messages";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { PropertyPill } from "@/components/ui/property-menu";
import { useAction } from "@/hooks/use-action";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import {
  MEMORY_DESCRIPTION_MAX_LENGTH,
  MEMORY_NAME_MAX_LENGTH,
} from "@/packages/memories/editing-memories/memory-details";

import { createMemoryDialogMessages as messages } from "./create-memory-dialog.messages";

/** What a new memory starts with. */
export type NewMemory = {
  name: string;
  description: string;
  sourceLocale: string;
  targetLocales: string[];
  projectIds: string[];
};

type CreateMemoryDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The projects that can use it. */
  projects: readonly ProjectsMenuProject[];
  projectsLoading: boolean;
  /** Loads the projects again. Left out unless loading them failed. */
  onRetryProjects?: () => void;
  /** Closes the dialog once the memory is there. Rejects when it is not, with the reason. */
  onCreate: (memory: NewMemory) => Promise<void>;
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
  open,
  onClose,
  projects,
  projectsLoading,
  onRetryProjects,
  onCreate,
  onImportFile,
}: CreateMemoryDialogProps) {
  const intl = useIntl();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceLocale, setSourceLocale] = useState("");
  const [targetLocales, setTargetLocales] = useState<string[]>([]);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const create = useAction({
    onStart: () => setFailureReason(null),
    run: onCreate,
    onFail: (_, error) => setFailureReason(error instanceof Error ? error.message : ""),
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
    create.start({
      name: name.trim(),
      description: description.trim(),
      sourceLocale,
      targetLocales,
      projectIds,
    });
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
        failureReason !== null ? (
          <FailureNotice title={intl.formatMessage(messages.createFailed)} reason={failureReason} />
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
            projects={projects}
            value={projectIds}
            loading={projectsLoading}
            onRetry={onRetryProjects}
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
