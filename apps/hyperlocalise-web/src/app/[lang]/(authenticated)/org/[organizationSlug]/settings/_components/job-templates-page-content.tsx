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

import { useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeader } from "@/components/ui/page-header";
import { useId, useMemo, useState } from "react";
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  EyeIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { LoadError } from "@/components/ui/load-error";
import { useJobTemplateAssigneeOptions } from "@/components/job-templates/job-template-assignment-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  JobTemplateBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";
import {
  allJobTemplatesQueryKey,
  jobTemplatesQueryKey,
} from "@/lib/projects/job-templates/job-templates-query-key";
import { List, ListItem } from "@/components/ui/list";

import { JobTemplateDialog } from "./job-template-dialog";
import { createJobTemplatePreset, jobTemplateFormFromRecord } from "./job-template-form";
import { jobTemplatesPageContentMessages as messages } from "./job-templates-page-content.messages";
import { SettingsPageBody } from "./settings-page-chrome";

type DialogState =
  | { mode: "create" }
  | { mode: "edit" | "view"; template: JobTemplateRecord; conflict?: boolean }
  | null;

const NO_TEMPLATES: JobTemplateRecord[] = [];
const templateKey = (template: JobTemplateRecord) => template.id;

export function JobTemplatesPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const archiveFailure = useFailureNotice();
  const saveFailure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const showArchivedId = useId();
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);

  const done = useDoneMark();

  const templatesQuery = useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug, { archived: showArchived }),
    queryFn: async () => {
      try {
        return (await client.jobTemplate.list(organizationSlug, { includeArchived: showArchived }))
          .jobTemplates;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  const assigneeOptions = useJobTemplateAssigneeOptions(organizationSlug, dialog !== null);

  const removed = useRemovedRow(templatesQuery.data ?? NO_TEMPLATES, templateKey);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: allJobTemplatesQueryKey(organizationSlug) });

  async function loadTemplate(templateId: string): Promise<JobTemplateRecord | null> {
    try {
      return (await client.jobTemplate.get(organizationSlug, templateId)).jobTemplate;
    } catch {
      return null;
    }
  }

  const saveTemplate = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: async ({
      body,
      template,
    }: {
      body: JobTemplateBody;
      template?: JobTemplateRecord;
    }) => {
      const saved = template
        ? await client.jobTemplate.update(organizationSlug, template.id, {
            ...body,
            expectedRevision: template.revision,
          })
        : await client.jobTemplate.create(organizationSlug, body);
      return saved.jobTemplate;
    },
    onSuccess: async (saved, { template }) => {
      setDialog(null);
      await invalidate();
      done.show(
        intl.formatMessage(template ? doneMarkMessages.saved : doneMarkMessages.added),
        saved.id,
      );
    },
    onError: async (error, { template }) => {
      const code = error instanceof GoSvcClientError ? error.code : null;
      if (code === "job_template_revision_conflict" && template) {
        // Load what the other person saved, and let the editor start again from it.
        void invalidate();
        const latest = await loadTemplate(template.id);
        if (latest) {
          setDialog({ mode: "edit", template: latest, conflict: true });
          return;
        }
      }
      // The dialog says so under the name.
      if (code === "job_template_name_taken") return;
      const title = intl.formatMessage(messages.saveFailed);
      saveFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const setArchived = useMutation({
    onMutate: archiveFailure.clear,
    mutationFn: async ({
      template,
      archived,
    }: {
      template: JobTemplateRecord;
      archived: boolean;
    }) => {
      try {
        if (archived) {
          await client.jobTemplate.archive(organizationSlug, template.id);
        } else {
          await client.jobTemplate.restore(organizationSlug, template.id);
        }
      } catch (error) {
        const fallback = intl.formatMessage(
          archived ? messages.archiveFailed : messages.restoreFailed,
        );
        throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
      }
      return archived;
    },
    onSuccess: async (archived, { template }) => {
      if (archived) {
        // It stays in its place with Undo, also when the list hides archived templates.
        removed.remove(
          { ...template, archivedAt: new Date().toISOString() },
          intl.formatMessage(doneMarkMessages.archived),
          { canUndo: true },
        );
        await invalidate();
        return;
      }
      await invalidate();
      removed.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), template.id);
    },
    onError: (error, { archived }) =>
      archiveFailure.show(
        intl.formatMessage(archived ? messages.archiveFailed : messages.restoreFailed),
        error,
      ),
  });

  const nameTaken =
    saveTemplate.error instanceof GoSvcClientError &&
    saveTemplate.error.code === "job_template_name_taken";

  function openDialog(next: DialogState) {
    saveTemplate.reset();
    saveFailure.clear();
    setDialog(next);
  }

  const initialValues = useMemo(
    () =>
      dialog && dialog.mode !== "create"
        ? jobTemplateFormFromRecord(dialog.template)
        : createJobTemplatePreset("blank"),
    [dialog],
  );
  const templates = removed.rows;

  return (
    <SettingsPageBody data-testid="page-job-templates">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.pageTitle} />}
        description={<FormattedMessage {...messages.pageDescription} />}
        actions={
          <Box display="flex" flexSize="fixed" alignY="center" spacing="2u">
            <Row spacing="1u" alignY="center" width="auto">
              <Switch
                id={showArchivedId}
                checked={showArchived}
                onCheckedChange={(checked) => {
                  removed.clear();
                  setShowArchived(checked);
                }}
              />
              <Label htmlFor={showArchivedId} weight="regular">
                <FormattedMessage {...messages.showArchived} />
              </Label>
            </Row>
            {canManage ? (
              <Button type="button" onClick={() => openDialog({ mode: "create" })}>
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addButton} />
              </Button>
            ) : null}
          </Box>
        }
      />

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
          {templates.map((template) => {
            const isArchived = Boolean(template.archivedAt);
            const archivedMark = removed.markAt(template.id);
            return (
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
                      <Row
                        spacing="1u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                        minWidth="0"
                      >
                        <Text lineClamp={1} weight="medium" size="inherit">
                          {template.name}
                        </Text>
                        {archivedMark ?? done.markAt(template.id)}
                        {isArchived && !archivedMark ? (
                          <Badge variant="outline">
                            <FormattedMessage {...messages.archivedBadge} />
                          </Badge>
                        ) : null}
                      </Row>
                      {template.description ? (
                        <Text size="small" tone="subtle">
                          {template.description}
                        </Text>
                      ) : null}
                      <Row
                        tagName="ol"
                        aria-label={intl.formatMessage(messages.stepsSummaryLabel)}
                        spacing="1u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                        textSize="small"
                      >
                        {template.head === "ai_translate" ? (
                          <Box tagName="li">
                            <Badge variant="secondary">
                              <FormattedMessage {...messages.aiHeadBadge} />
                            </Badge>
                          </Box>
                        ) : null}
                        {template.steps.map((step, index) => (
                          <Row tagName="li" key={step.id} spacing="1u" alignY="center" width="auto">
                            {index > 0 || template.head === "ai_translate" ? (
                              <Text tagName="span" aria-hidden tone="subtle" size="inherit">
                                →
                              </Text>
                            ) : null}
                            <Text tagName="span" size="inherit">
                              {step.title ||
                                intl.formatMessage(
                                  step.step === "proofread"
                                    ? messages.stepProofread
                                    : step.step === "translate"
                                      ? messages.stepTranslate
                                      : messages.stepPostEdit,
                                )}
                            </Text>
                          </Row>
                        ))}
                      </Row>
                      <Text size="xsmall" tone="subtle">
                        {intl.formatMessage(messages.revision, { revision: template.revision })}
                      </Text>
                    </Box>
                    <Box display="flex" flexSize="fixed" spacing="1u">
                      {canManage && !isArchived ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog({ mode: "edit", template })}
                        >
                          <PencilSimpleIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.edit} />
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog({ mode: "view", template })}
                        >
                          <EyeIcon data-icon="inline-start" />
                          <FormattedMessage {...messages.view} />
                        </Button>
                      )}
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={setArchived.isPending}
                          onClick={() => setArchived.mutate({ template, archived: !isArchived })}
                        >
                          {isArchived ? (
                            <ArrowCounterClockwiseIcon data-icon="inline-start" />
                          ) : (
                            <ArchiveIcon data-icon="inline-start" />
                          )}
                          <FormattedMessage
                            {...(archivedMark
                              ? doneMarkMessages.undo
                              : isArchived
                                ? messages.restore
                                : messages.archive)}
                          />
                        </Button>
                      ) : null}
                    </Box>
                  </Row>
                  {setArchived.variables?.template.id === template.id && archiveFailure.notice ? (
                    <Box paddingTop="1.5u">{archiveFailure.notice}</Box>
                  ) : null}
                </Box>
              </ListItem>
            );
          })}
        </List>
      )}

      <JobTemplateDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        initialValues={initialValues}
        assigneeOptions={assigneeOptions}
        isSaving={saveTemplate.isPending}
        conflict={dialog?.mode === "edit" && Boolean(dialog.conflict)}
        takenName={nameTaken ? saveTemplate.variables?.body.name : null}
        failure={saveFailure.notice}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onSubmit={(body) =>
          saveTemplate.mutate({
            body,
            template: dialog?.mode === "edit" ? dialog.template : undefined,
          })
        }
      />
    </SettingsPageBody>
  );
}
