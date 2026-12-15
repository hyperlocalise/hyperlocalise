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
import { toast } from "sonner";

import { useJobTemplateAssigneeOptions } from "@/components/job-templates/job-template-assignment-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type {
  JobTemplateBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";
import {
  allJobTemplatesQueryKey,
  jobTemplatesQueryKey,
} from "@/lib/projects/job-templates/job-templates-query-key";

import { JobTemplateDialog } from "./job-template-dialog";
import { createJobTemplatePreset, jobTemplateFormFromRecord } from "./job-template-form";
import { jobTemplatesPageContentMessages as messages } from "./job-templates-page-content.messages";
import { SettingsPageBody, SettingsPageHeader } from "./settings-page-chrome";

type DialogState =
  | { mode: "create" }
  | { mode: "edit" | "view"; template: JobTemplateRecord; conflict?: boolean }
  | null;

const jobTemplatesApi = apiClient.api.orgs[":organizationSlug"]["job-templates"];

export function JobTemplatesPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const showArchivedId = useId();
  const [showArchived, setShowArchived] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);

  const templatesQuery = useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug, { archived: showArchived }),
    queryFn: async () => {
      const response = await jobTemplatesApi.$get({
        param: { organizationSlug },
        query: showArchived ? { includeArchived: "true" } : {},
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.loadFailed));
      }
      return (await response.json()).jobTemplates as JobTemplateRecord[];
    },
  });

  const assigneeOptionsQuery = useJobTemplateAssigneeOptions(organizationSlug, dialog !== null);
  const assigneeOptions = assigneeOptionsQuery.data ?? { people: [], teams: [] };

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: allJobTemplatesQueryKey(organizationSlug) });

  async function loadTemplate(templateId: string): Promise<JobTemplateRecord | null> {
    const response = await jobTemplatesApi[":templateId"].$get({
      param: { organizationSlug, templateId },
    });
    if (response.status !== 200) return null;
    return (await response.json()).jobTemplate as JobTemplateRecord;
  }

  const saveTemplate = useMutation({
    mutationFn: async ({
      body,
      template,
    }: {
      body: JobTemplateBody;
      template?: JobTemplateRecord;
    }) => {
      const fallback = intl.formatMessage(messages.saveFailed);
      if (!template) {
        const response = await jobTemplatesApi.$post({ param: { organizationSlug }, json: body });
        if (response.status !== 201) throw await readApiResponseError(response, fallback);
        return (await response.json()).jobTemplate as JobTemplateRecord;
      }
      const response = await jobTemplatesApi[":templateId"].$patch({
        param: { organizationSlug, templateId: template.id },
        json: { ...body, expectedRevision: template.revision },
      });
      if (response.status !== 200) throw await readApiResponseError(response, fallback);
      return (await response.json()).jobTemplate as JobTemplateRecord;
    },
    onSuccess: () => {
      void invalidate();
      setDialog(null);
      toast.success(intl.formatMessage(messages.saved));
    },
    onError: async (error, { template }) => {
      const code = error instanceof ApiResponseError ? error.code : null;
      if (code === "job_template_revision_conflict" && template) {
        // Load what the other person saved, and let the editor start again from it.
        void invalidate();
        const latest = await loadTemplate(template.id);
        if (latest) {
          setDialog({ mode: "edit", template: latest, conflict: true });
          return;
        }
      }
      toast.error(
        code === "job_template_name_taken"
          ? intl.formatMessage(messages.nameTaken)
          : error instanceof Error
            ? error.message
            : intl.formatMessage(messages.saveFailed),
      );
    },
  });

  const setArchived = useMutation({
    mutationFn: async ({
      template,
      archived,
    }: {
      template: JobTemplateRecord;
      archived: boolean;
    }) => {
      const fallback = intl.formatMessage(
        archived ? messages.archiveFailed : messages.restoreFailed,
      );
      const route = archived
        ? jobTemplatesApi[":templateId"].archive
        : jobTemplatesApi[":templateId"].restore;
      const response = await route.$post({ param: { organizationSlug, templateId: template.id } });
      if (response.status !== 200) throw await readApiResponseError(response, fallback);
      return archived;
    },
    onSuccess: (archived) => {
      void invalidate();
      toast.success(intl.formatMessage(archived ? messages.archived : messages.restored));
    },
    onError: (error) => toast.error(error.message),
  });

  const initialValues = useMemo(
    () =>
      dialog && dialog.mode !== "create"
        ? jobTemplateFormFromRecord(dialog.template)
        : createJobTemplatePreset("blank"),
    [dialog],
  );
  const templates = templatesQuery.data ?? [];

  return (
    <SettingsPageBody>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <SettingsPageHeader title={intl.formatMessage(messages.pageTitle)} />
          <TypographyP className="mt-1 max-w-2xl" size="small" tone="subtle">
            <FormattedMessage {...messages.pageDescription} />
          </TypographyP>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              id={showArchivedId}
              checked={showArchived}
              onCheckedChange={(checked) => setShowArchived(checked)}
            />
            <Label htmlFor={showArchivedId} className="text-sm font-normal">
              <FormattedMessage {...messages.showArchived} />
            </Label>
          </div>
          {canManage ? (
            <Button type="button" onClick={() => setDialog({ mode: "create" })}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addButton} />
            </Button>
          ) : null}
        </div>
      </div>

      {templatesQuery.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : templatesQuery.isError ? (
        <TypographyP size="small" tone="subtle">
          {templatesQuery.error.message}
        </TypographyP>
      ) : templates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...(canManage ? messages.emptyManager : messages.emptyMember)} />
          </TypographyP>
        </div>
      ) : (
        <ul className="grid gap-3">
          {templates.map((template) => {
            const isArchived = Boolean(template.archivedAt);
            return (
              <li
                key={template.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border p-4"
              >
                <div className="grid min-w-0 flex-1 gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <p className="truncate font-medium">{template.name}</p>
                    {isArchived ? (
                      <Badge variant="outline">
                        <FormattedMessage {...messages.archivedBadge} />
                      </Badge>
                    ) : null}
                  </div>
                  {template.description ? (
                    <p className="text-sm text-muted-foreground">{template.description}</p>
                  ) : null}
                  <ol
                    aria-label={intl.formatMessage(messages.stepsSummaryLabel)}
                    className="flex flex-wrap items-center gap-1.5 text-sm"
                  >
                    {template.head === "ai_translate" ? (
                      <li>
                        <Badge variant="secondary">
                          <FormattedMessage {...messages.aiHeadBadge} />
                        </Badge>
                      </li>
                    ) : null}
                    {template.steps.map((step, index) => (
                      <li key={step.id} className="flex items-center gap-1.5">
                        {index > 0 || template.head === "ai_translate" ? (
                          <span aria-hidden className="text-muted-foreground">
                            →
                          </span>
                        ) : null}
                        <span>
                          {step.title ||
                            intl.formatMessage(
                              step.step === "proofread"
                                ? messages.stepProofread
                                : step.step === "translate"
                                  ? messages.stepTranslate
                                  : messages.stepPostEdit,
                            )}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="text-xs text-muted-foreground">
                    {intl.formatMessage(messages.revision, { revision: template.revision })}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {canManage && !isArchived ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDialog({ mode: "edit", template })}
                    >
                      <PencilSimpleIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.edit} />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDialog({ mode: "view", template })}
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
                      <FormattedMessage {...(isArchived ? messages.restore : messages.archive)} />
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <JobTemplateDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        initialValues={initialValues}
        assigneeOptions={assigneeOptions}
        isSaving={saveTemplate.isPending}
        conflict={dialog?.mode === "edit" && Boolean(dialog.conflict)}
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
