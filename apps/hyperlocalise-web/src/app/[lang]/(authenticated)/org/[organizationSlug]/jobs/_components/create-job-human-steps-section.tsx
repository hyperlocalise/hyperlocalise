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
import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import {
  JobTemplateAssignmentFields,
  type JobTemplateAssigneeOptions,
} from "@/components/job-templates/job-template-assignment-fields";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  emptyAssignmentDraft,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
  type JobTemplateAssignmentMode,
} from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateChain,
  JobTemplateStep,
} from "@/lib/projects/job-templates/job-template-types";

import {
  atApplySteps,
  buildApplyBody,
  humanStepsMode,
  startsWithTranslateStep,
  stepOverrides,
  type CreateJobHumanStepsTemplate,
} from "./create-job-human-steps";
import { createJobHumanStepsSectionMessages as messages } from "./create-job-human-steps-section.messages";

const NO_TEMPLATE_VALUE = "__none__";
const APPLY_ASSIGNMENT_MODES: readonly JobTemplateAssignmentMode[] = [
  "unassigned",
  "direct",
  "claim",
  "auto",
];

export function CreateJobHumanStepsSection({
  organizationSlug,
  projectId,
  templates,
  templatesLoading,
  templatesError,
  selectedTemplate,
  onSelectTemplate,
  drafts,
  onDraftsChange,
  draftErrors,
  assigneeOptions,
  sourceFileIds,
  sourceLocale,
  targetLocales,
  dueAt,
  disabled,
}: {
  organizationSlug: string;
  projectId: string;
  templates: readonly CreateJobHumanStepsTemplate[];
  templatesLoading: boolean;
  templatesError: boolean;
  selectedTemplate: CreateJobHumanStepsTemplate | null;
  onSelectTemplate: (templateId: string | null) => void;
  drafts: Record<string, JobTemplateAssignmentDraft>;
  onDraftsChange: (drafts: Record<string, JobTemplateAssignmentDraft>) => void;
  draftErrors: Record<string, JobTemplateAssignmentDraftError>;
  assigneeOptions: JobTemplateAssigneeOptions;
  sourceFileIds: string[];
  sourceLocale: string;
  targetLocales: string[];
  dueAt?: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const selectId = useId();
  const mode = humanStepsMode(selectedTemplate);
  const items = [
    { value: NO_TEMPLATE_VALUE, label: intl.formatMessage(messages.noTemplate) },
    ...templates.map((template) => ({ value: template.id, label: template.name })),
  ];

  const overrides = selectedTemplate ? stepOverrides(selectedTemplate, drafts) : null;
  const previewBody =
    selectedTemplate && overrides?.ok && sourceFileIds.length > 0 && targetLocales.length > 0
      ? buildApplyBody({
          template: selectedTemplate,
          projectId,
          sourceFileIds,
          sourceLocale,
          targetLocales,
          steps: overrides.steps,
          dueAt,
        })
      : null;

  const previewQuery = useQuery({
    queryKey: [
      "job-template-preview",
      organizationSlug,
      selectedTemplate?.id ?? null,
      previewBody,
    ] as const,
    enabled: Boolean(selectedTemplate && previewBody),
    staleTime: 30_000,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["job-templates"][
        ":templateId"
      ].apply.$post({
        param: { organizationSlug, templateId: selectedTemplate!.id },
        query: { dryRun: "true" },
        json: previewBody!,
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.previewFailed));
      }
      const body = await response.json();
      return body.application as { chains: JobTemplateChain[]; jobCount: number };
    },
  });

  const stepName = (step: Pick<JobTemplateStep, "step" | "title">) =>
    step.title ||
    intl.formatMessage(
      step.step === "proofread"
        ? messages.stepProofread
        : step.step === "translate"
          ? messages.stepTranslate
          : messages.stepPostEdit,
    );

  // A template that starts with a person's translate step has nothing before its chains.
  const translateFirst = selectedTemplate ? startsWithTranslateStep(selectedTemplate) : false;
  const chainSteps = selectedTemplate
    ? [
        ...(translateFirst
          ? []
          : [
              intl.formatMessage(
                mode === "apply_only" ? messages.stepAiTranslate : messages.stepThisJob,
              ),
            ]),
        ...selectedTemplate.steps.map(stepName),
      ].join(" → ")
    : "";

  return (
    <section className="grid gap-3 rounded-lg border border-border p-3">
      <div className="grid gap-1.5">
        <Label htmlFor={selectId} className="text-sm font-medium">
          <FormattedMessage {...messages.heading} />
        </Label>
        <Select
          value={selectedTemplate?.id ?? NO_TEMPLATE_VALUE}
          items={items}
          disabled={disabled || templatesLoading}
          onValueChange={(value) => {
            if (!value) return;
            onSelectTemplate(value === NO_TEMPLATE_VALUE ? null : value);
          }}
        >
          <SelectTrigger
            id={selectId}
            className="w-full"
            aria-label={intl.formatMessage(messages.templateLabel)}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {templatesError ? (
          <p className="text-xs text-destructive">
            <FormattedMessage {...messages.loadFailed} />
          </p>
        ) : null}
      </div>

      {selectedTemplate ? (
        <>
          <p className="text-xs text-muted-foreground">
            <FormattedMessage
              {...(translateFirst
                ? messages.translateHeadHint
                : mode === "apply_only"
                  ? messages.aiHeadHint
                  : messages.afterJobHint)}
            />
          </p>

          {atApplySteps(selectedTemplate).map((step) => (
            <JobTemplateAssignmentFields
              key={step.id}
              label={intl.formatMessage(messages.stepAssignmentLabel, { step: stepName(step) })}
              value={drafts[step.id] ?? emptyAssignmentDraft("unassigned")}
              options={assigneeOptions}
              modes={APPLY_ASSIGNMENT_MODES}
              disabled={disabled}
              error={draftErrors[step.id]}
              onChange={(draft) => onDraftsChange({ ...drafts, [step.id]: draft })}
            />
          ))}

          <div
            role="status"
            aria-label={intl.formatMessage(messages.previewLabel)}
            className="grid gap-1 rounded-md bg-muted/50 px-2.5 py-2 text-xs"
          >
            {!overrides?.ok ? (
              <span className="text-muted-foreground">
                <FormattedMessage {...messages.fillAssignments} />
              </span>
            ) : !previewBody ? (
              <span className="text-muted-foreground">
                <FormattedMessage {...messages.previewPending} />
              </span>
            ) : previewQuery.isPending ? (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Spinner className="size-3" />
                <FormattedMessage {...messages.previewLoading} />
              </span>
            ) : previewQuery.isError ? (
              <span className="text-destructive">{previewQuery.error.message}</span>
            ) : (
              <>
                <span className="font-medium tabular-nums">
                  {intl.formatMessage(messages.previewSummary, {
                    files: intl.formatMessage(messages.previewFiles, {
                      count: sourceFileIds.length,
                    }),
                    locales: intl.formatMessage(messages.previewLocales, {
                      count: targetLocales.length,
                    }),
                    chains: intl.formatMessage(messages.previewChains, {
                      count: previewQuery.data.chains.length,
                    }),
                    jobs: intl.formatMessage(messages.previewJobs, {
                      count: previewQuery.data.jobCount,
                    }),
                  })}
                </span>
                <span className="text-muted-foreground">
                  {intl.formatMessage(messages.previewChainSteps, { steps: chainSteps })}
                </span>
              </>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
