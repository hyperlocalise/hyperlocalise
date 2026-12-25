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
import type { ReactNode } from "react";
import { GlobeIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { ProjectsMenu, type ProjectsMenuProject } from "@/components/projects-menu/projects-menu";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import type { GlossaryCreateErrors, GlossaryCreateForm } from "../store/glossaries-page-store";
import { glossariesPageViewMessages as messages } from "./glossaries-page-view.messages";

/** A project that a new glossary can be assigned to. */
export type GlossaryCreateProject = ProjectsMenuProject & { sourceLocale: string };

export function CreateGlossaryDialog({
  open,
  onOpenChange,
  form,
  onFormChange,
  projects,
  errors,
  isCreating,
  failure,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: GlossaryCreateForm;
  onFormChange: (form: GlossaryCreateForm) => void;
  projects: readonly GlossaryCreateProject[];
  errors: GlossaryCreateErrors;
  isCreating: boolean;
  failure?: ReactNode;
  onSubmit: () => void;
}) {
  const intl = useIntl();
  // A glossary is for projects that are written in its source locale.
  const projectsIn = (locale: string) =>
    projects.filter((project) => project.sourceLocale === locale);
  const selectableProjects = projectsIn(form.sourceLocale);

  function changeSourceLocale(sourceLocale: string) {
    const offered = new Set(projectsIn(sourceLocale).map(({ id }) => id));
    onFormChange({
      ...form,
      sourceLocale,
      projectIds: form.projectIds.filter((id) => offered.has(id)),
    });
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.createDialogTitle} />}
      description={<FormattedMessage {...messages.createDialogDescription} />}
      submitLabel={<FormattedMessage {...messages.createGlossary} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      pending={isCreating}
      failure={failure}
      onSubmit={onSubmit}
      properties={
        <>
          <LocaleMenu
            name={intl.formatMessage(messages.sourceLocaleLabel)}
            icon={<GlobeIcon />}
            value={form.sourceLocale}
            locales={COMMON_LOCALES}
            disabled={isCreating}
            onValueChange={changeSourceLocale}
          />
          <ProjectsMenu
            name={intl.formatMessage(messages.projectLabel)}
            placeholder={intl.formatMessage(messages.projectPlaceholder)}
            projects={selectableProjects}
            value={form.projectIds}
            emptyMessage={intl.formatMessage(messages.projectSelectionEmpty)}
            disabled={isCreating}
            onValueChange={(projectIds) => onFormChange({ ...form, projectIds })}
          />
        </>
      }
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={form.name}
        error={errors.name}
        disabled={isCreating}
        onValueChange={(name) => onFormChange({ ...form, name })}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={form.description}
        disabled={isCreating}
        onValueChange={(description) => onFormChange({ ...form, description })}
      />
    </FormDialog>
  );
}
