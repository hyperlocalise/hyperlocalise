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
import { GlobeIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { NameSummary } from "@/components/ui/name-summary";
import { PropertyMenu } from "@/components/ui/property-menu";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/choosing-project-icons/project-icon-tile";

import type { GlossaryCreateErrors, GlossaryCreateForm } from "../store/glossaries-page-store";
import { glossariesPageViewMessages as messages } from "./glossaries-page-view.messages";

function projectIconTile({ id, icon }: GlossaryCreateProject) {
  return <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />;
}

/** A project that a new glossary can be assigned to. */
export type GlossaryCreateProject = {
  id: string;
  name: string;
  sourceLocale: string;
  /** Without one, the project has the icon that its ID gives it. */
  icon?: ProjectIcon | null;
};

export function CreateGlossaryDialog({
  open,
  onOpenChange,
  form,
  onFormChange,
  projects,
  errors,
  isCreating,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: GlossaryCreateForm;
  onFormChange: (form: GlossaryCreateForm) => void;
  projects: readonly GlossaryCreateProject[];
  errors: GlossaryCreateErrors;
  isCreating: boolean;
  onSubmit: () => void;
}) {
  const intl = useIntl();
  // A glossary is for projects that are written in its source locale.
  const projectsIn = (locale: string) =>
    projects.filter((project) => project.sourceLocale === locale);
  const selectableProjects = projectsIn(form.sourceLocale);
  const chosenProjects = selectableProjects.filter(({ id }) => form.projectIds.includes(id));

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
          <PropertyMenu
            multiple
            name={intl.formatMessage(messages.projectLabel)}
            icon={
              chosenProjects.length > 0 ? projectIconTile(chosenProjects[0]!) : <ProjectsIcon />
            }
            empty={chosenProjects.length === 0}
            value={
              chosenProjects.length > 0 ? (
                <NameSummary names={chosenProjects.map(({ name }) => name)} />
              ) : (
                intl.formatMessage(messages.projectPlaceholder)
              )
            }
            searchPlaceholder={intl.formatMessage(messages.projectSearchPlaceholder)}
            emptyMessage={intl.formatMessage(messages.projectSelectionEmpty)}
            disabled={isCreating}
            groups={[
              {
                id: "projects",
                options: selectableProjects.map((project) => {
                  const { id, name } = project;
                  const checked = form.projectIds.includes(id);
                  return {
                    value: id,
                    label: name,
                    icon: projectIconTile(project),
                    checked,
                    onSelect: () =>
                      onFormChange({
                        ...form,
                        projectIds: checked
                          ? form.projectIds.filter((projectId) => projectId !== id)
                          : [...form.projectIds, id],
                      }),
                  };
                }),
              },
            ]}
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
