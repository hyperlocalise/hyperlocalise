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
"use client";

import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeader } from "@/components/ui/page-header";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useState } from "react";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import type { ProjectTemplateRecord } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useJobTemplateOptions } from "@/lib/projects/job-templates/use-job-template-options";
import { projectTemplatesQueryKey } from "@/lib/projects/project-templates/project-templates-query-key";
import { List, ListItem } from "@/components/ui/list";

import { defaultJobTemplateSelectMessages } from "@/packages/projects/editing-projects/default-job-template-select.messages";
import { ProjectTemplateDialog } from "./project-template-dialog";
import {
  createEmptyProjectTemplateForm,
  projectTemplateFormFromRecord,
  toProjectTemplateBody,
  type ProjectTemplateFormValues,
} from "./project-template-form";
import { projectTemplatesPageContentMessages as messages } from "./project-templates-page-content.messages";
import { SettingsPageBody } from "./settings-page-chrome";

const RESOURCE_PAGE_SIZE = 100;
const EMPTY_FORM = createEmptyProjectTemplateForm();

/** The form values are fixed when the dialog opens, so a refetch never replaces what was typed. */
type DialogState =
  | { mode: "create"; initialValues: ProjectTemplateFormValues }
  | { mode: "edit"; template: ProjectTemplateRecord; initialValues: ProjectTemplateFormValues }
  | null;

const NO_TEMPLATES: ProjectTemplateRecord[] = [];
const templateKey = (template: ProjectTemplateRecord) => template.id;

export function ProjectTemplatesPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<ProjectTemplateRecord | null>(null);

  const templatesQuery = useQuery({
    queryKey: projectTemplatesQueryKey(organizationSlug),
    queryFn: async () => {
      try {
        return (await client.projectTemplate.list(organizationSlug)).projectTemplates;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  // Pickers for the editor; only managers open it.
  const resourcesQuery = useQuery({
    queryKey: ["project-template-resources", organizationSlug],
    enabled: canManage,
    queryFn: async () => {
      const [teams, memories, glossaries] = await Promise.all([
        client.team.list(organizationSlug),
        client.memory.list(organizationSlug, { limit: RESOURCE_PAGE_SIZE }),
        client.glossary.list(organizationSlug, { limit: RESOURCE_PAGE_SIZE }),
      ]);
      return {
        // A vendor team holds no projects, so a template cannot name one.
        teams: teams.teams
          .filter((team) => !team.isVendor)
          .map((team) => ({ id: team.id, name: team.name })),
        memories: memories.memories.map((memory) => ({
          id: memory.id,
          name: memory.name,
          canWrite: memory.source === "native" && memory.status === "active",
        })),
        glossaries: glossaries.glossaries.map((glossary) => ({
          id: glossary.id,
          name: glossary.name,
          sourceLocale: glossary.sourceLocale,
        })),
      };
    },
  });

  const jobTemplatesQuery = useJobTemplateOptions(organizationSlug, {
    enabled: canManage,
    errorMessage: intl.formatMessage(defaultJobTemplateSelectMessages.loadFailed),
  });

  const done = useDoneMark();
  const removed = useRemovedRow(templatesQuery.data ?? NO_TEMPLATES, templateKey);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: projectTemplatesQueryKey(organizationSlug) });

  const saveFailure = useFailureNotice();
  const saveTemplate = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: async ({
      values,
      templateId,
    }: {
      values: ProjectTemplateFormValues;
      templateId?: string;
    }) => {
      try {
        const body = toProjectTemplateBody(values);
        return templateId
          ? await client.projectTemplate.update(organizationSlug, templateId, body)
          : await client.projectTemplate.create(organizationSlug, body);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async ({ projectTemplate }, { templateId }) => {
      setDialog(null);
      await invalidate();
      done.show(
        intl.formatMessage(templateId ? doneMarkMessages.saved : doneMarkMessages.added),
        projectTemplate.id,
      );
    },
    onError: (error) => saveFailure.show(intl.formatMessage(messages.saveFailed), error.message),
  });

  const deleteTemplate = useMutation({
    mutationFn: async (templateId: string) => {
      try {
        await client.projectTemplate.delete(organizationSlug, templateId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.deleteFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (_data, templateId) => {
      const template = templatesQuery.data?.find(({ id }) => id === templateId);
      if (template) {
        removed.remove(template, intl.formatMessage(doneMarkMessages.removed));
      }
      setDeleting(null);
      await invalidate();
    },
  });

  // Roles for a template saved before roles depend on which memories can take writes, so the
  // editor opens only once the memories have loaded.
  const resources = resourcesQuery.data;
  const openCreate = () => {
    saveFailure.clear();
    setDialog({ mode: "create", initialValues: createEmptyProjectTemplateForm() });
  };
  const openEdit = (template: ProjectTemplateRecord) => {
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
    (resourcesQuery.data?.memories ?? []).map((memory) => [memory.id, memory.name]),
  );
  const glossaryNames = new Map(
    (resourcesQuery.data?.glossaries ?? []).map((glossary) => [glossary.id, glossary.name]),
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

      {canManage && resourcesQuery.isError ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.resourcesLoadFailed} />
        </Text>
      ) : null}

      {templatesQuery.isPending ? (
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : templatesQuery.isError ? (
        <LoadError
          title={templatesQuery.error.message}
          onRetry={() => void templatesQuery.refetch()}
        />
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
                      {intl.formatMessage(messages.locales, {
                        source: template.sourceLocale,
                        targets: intl.formatList(template.targetLocales, { type: "conjunction" }),
                      })}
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
                      {template.glossaryIds.map((id) => (
                        <Badge key={id} variant="outline">
                          {intl.formatMessage(messages.glossaryBadge, {
                            name:
                              glossaryNames.get(id) ?? intl.formatMessage(messages.unnamedResource),
                          })}
                        </Badge>
                      ))}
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
        teams={resourcesQuery.data?.teams ?? []}
        memories={resourcesQuery.data?.memories ?? []}
        glossaries={resourcesQuery.data?.glossaries ?? []}
        jobTemplates={jobTemplatesQuery.data ?? []}
        isSaving={saveTemplate.isPending}
        failure={saveFailure.notice}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
          }
        }}
        onSubmit={(values) =>
          saveTemplate.mutate({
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
            deleteTemplate.reset();
          }
        }}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name: deleting?.name }} />}
        description={<FormattedMessage {...messages.deleteDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={deleteTemplate.isPending}
        failure={
          deleteTemplate.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={deleteTemplate.error.message}
            />
          ) : null
        }
        onConfirm={() => {
          if (deleting) {
            deleteTemplate.mutate(deleting.id);
          }
        }}
      />
    </SettingsPageBody>
  );
}
