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
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { LanguageRoute } from "@/components/ui/language";
import { useState } from "react";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import {
  ProjectTemplateDialog,
  type JobTemplateChoice,
  type ProjectTemplateResourceOption,
} from "./project-template-dialog";
import {
  createEmptyProjectTemplateForm,
  projectTemplateFormFromRecord,
  type ProjectTemplate,
  type ProjectTemplateFormValues,
  type ProjectTemplateGlossaryOption,
} from "./project-template-form";
import { projectTemplatesPageContentMessages as messages } from "./project-templates.messages";

/** What a template can give to new projects. */
export type ProjectTemplateResources = {
  teams: ProjectTemplateResourceOption[];
  memories: ProjectTemplateResourceOption[];
  glossaries: ProjectTemplateGlossaryOption[];
};

const EMPTY_FORM = createEmptyProjectTemplateForm();

/** The form values are fixed when the dialog opens, so a refetch never replaces what was typed. */
type DialogState =
  | { mode: "create"; initialValues: ProjectTemplateFormValues }
  | { mode: "edit"; template: ProjectTemplate; initialValues: ProjectTemplateFormValues }
  | null;

const NO_TEMPLATES: ProjectTemplate[] = [];
const templateKey = (template: ProjectTemplate) => template.id;

const errorReason = (error: unknown) => (error instanceof Error ? error.message : undefined);

/** The project templates of a workspace: the settings that new projects start with. */
export function ProjectTemplatesPageView({
  templates: loaded,
  isPending,
  loadError,
  canManage,
  resources,
  resourcesFailed,
  jobTemplates,
  onRetry,
  onReload,
  onSave,
  onDelete,
}: {
  templates: readonly ProjectTemplate[] | undefined;
  isPending: boolean;
  /** Why the list did not load, or null. */
  loadError: string | null;
  canManage: boolean;
  /** Undefined while they load: the editor waits for them. */
  resources: ProjectTemplateResources | undefined;
  resourcesFailed: boolean;
  jobTemplates: readonly JobTemplateChoice[];
  onRetry: () => void;
  /** Loads the list again after a change. */
  onReload: () => Promise<void>;
  /** Adds a template, or changes one. An error says the reason in its message. */
  onSave: (input: {
    values: ProjectTemplateFormValues;
    templateId?: string;
  }) => Promise<{ id: string }>;
  onDelete: (templateId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<ProjectTemplate | null>(null);
  const done = useDoneMark();
  const removed = useRemovedRow(loaded ?? NO_TEMPLATES, templateKey);
  const saveFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();

  const saveTemplate = useAction({
    onStart: saveFailure.clear,
    run: onSave,
    onDone: async (
      { id },
      { templateId }: { values: ProjectTemplateFormValues; templateId?: string },
    ) => {
      setDialog(null);
      await onReload();
      done.show(
        intl.formatMessage(templateId ? doneMarkMessages.saved : doneMarkMessages.added),
        id,
      );
    },
    onFail: (_input, error) =>
      saveFailure.show(intl.formatMessage(messages.saveFailed), errorReason(error)),
  });

  const deleteTemplate = useAction({
    onStart: deleteFailure.clear,
    run: (template: ProjectTemplate) => onDelete(template.id),
    onDone: async (_result, template) => {
      removed.remove(template, intl.formatMessage(doneMarkMessages.removed));
      setDeleting(null);
      await onReload();
    },
    onFail: (_template, error) =>
      deleteFailure.show(intl.formatMessage(messages.deleteFailed), errorReason(error)),
  });

  // Roles for a template saved before roles depend on which memories can take writes, so the
  // editor opens only once the memories have loaded.
  const openCreate = () => {
    saveFailure.clear();
    setDialog({ mode: "create", initialValues: createEmptyProjectTemplateForm() });
  };
  const openEdit = (template: ProjectTemplate) => {
    saveFailure.clear();
    const writable = new Set(
      (resources?.memories ?? []).filter((memory) => memory.canWrite).map((memory) => memory.id),
    );
    setDialog({
      mode: "edit",
      template,
      initialValues: projectTemplateFormFromRecord(template, (id) => writable.has(id)),
    });
  };
  const memoryNames = new Map(
    (resources?.memories ?? []).map((memory) => [memory.id, memory.name]),
  );
  const glossariesById = new Map(
    (resources?.glossaries ?? []).map((glossary) => [glossary.id, glossary]),
  );
  const templates = removed.rows;

  return (
    <SettingsPageBody data-testid="page-project-templates">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        description={<FormattedMessage {...messages.pageDescription} />}
        actions={
          canManage ? (
            <Button type="button" disabled={!resources} onClick={openCreate}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addButton} />
            </Button>
          ) : null
        }
      />

      {canManage && resourcesFailed ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.resourcesLoadFailed} />
        </Text>
      ) : null}

      {isPending ? (
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : loadError !== null ? (
        <LoadError title={loadError} onRetry={onRetry} />
      ) : templates.length === 0 ? (
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyScene scene="memory" />
            <EmptyDescription>
              <FormattedMessage {...(canManage ? messages.emptyManager : messages.emptyMember)} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <List spacing="1.5u">
          {templates.map((template) => (
            <ListItem key={template.id}>
              <Box borderRadius="panel" border="standard" padding="2u">
                <Row
                  spacing="2u"
                  alignX="spaceBetween"
                  alignY="start"
                  wrap="wrap"
                  constrainChildren={false}
                >
                  <Box display="grid" minWidth="0" flexSize="grow" spacing="1u">
                    <Box minWidth="0">
                      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                        <Text lineClamp={1} weight="medium" size="inherit">
                          {template.name}
                        </Text>
                        {removed.markAt(template.id) ?? done.markAt(template.id)}
                      </Row>
                      {template.description ? (
                        <Text size="small" tone="subtle">
                          {template.description}
                        </Text>
                      ) : null}
                    </Box>
                    <Text size="small">
                      <LanguageRoute
                        source={template.sourceLocale}
                        targets={template.targetLocales}
                      />
                    </Text>
                    <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                      {template.memoryIds.map((id) => (
                        <Badge key={id} variant="secondary">
                          {intl.formatMessage(messages.memoryBadge, {
                            name:
                              memoryNames.get(id) ?? intl.formatMessage(messages.unnamedResource),
                          })}
                        </Badge>
                      ))}
                      {template.glossaryIds.map((id) => {
                        const glossary = glossariesById.get(id);
                        return (
                          <Badge key={id} variant="outline">
                            {glossary ? (
                              <ProjectIconTile
                                icon={resolveProjectIcon(glossary.icon, id)}
                                size="2xs"
                              />
                            ) : null}
                            {intl.formatMessage(messages.glossaryBadge, {
                              name: glossary?.name ?? intl.formatMessage(messages.unnamedResource),
                            })}
                          </Badge>
                        );
                      })}
                    </Row>
                  </Box>
                  {canManage && !removed.markAt(template.id) ? (
                    <Box display="flex" flexSize="fixed" spacing="1u">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!resources}
                        onClick={() => openEdit(template)}
                      >
                        <PencilSimpleIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.edit} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={intl.formatMessage(messages.deleteLabel, {
                          name: template.name,
                        })}
                        onClick={() => setDeleting(template)}
                      >
                        <TrashIcon />
                      </Button>
                    </Box>
                  ) : null}
                </Row>
              </Box>
            </ListItem>
          ))}
        </List>
      )}

      <ProjectTemplateDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        initialValues={dialog?.initialValues ?? EMPTY_FORM}
        teams={resources?.teams ?? []}
        memories={resources?.memories ?? []}
        glossaries={resources?.glossaries ?? []}
        jobTemplates={jobTemplates}
        isSaving={saveTemplate.isPending}
        failure={saveFailure.notice}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
          }
        }}
        onSubmit={(values) =>
          saveTemplate.start({
            values,
            templateId: dialog?.mode === "edit" ? dialog.template.id : undefined,
          })
        }
      />

      <DeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null);
            deleteFailure.clear();
          }
        }}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name: deleting?.name }} />}
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={deleteTemplate.isPending}
        failure={deleteFailure.notice}
        onConfirm={() => {
          if (deleting) {
            deleteTemplate.start(deleting);
          }
        }}
      />
    </SettingsPageBody>
  );
}
