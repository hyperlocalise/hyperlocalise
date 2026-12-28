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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import {
  StepAssignmentFields,
  type StepAssigneeOptions,
} from "@/packages/jobs/setting-up-job-templates/step-assignment-fields";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  emptyAssignmentDraft,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
  type JobTemplateAssignmentMode,
} from "@/lib/projects/job-templates/job-template-assignment-draft";
import {
  JobTemplateSteps,
  jobTemplateStepName,
  type JobTemplatePreview,
} from "@/packages/jobs/creating-jobs/job-template-steps";
import { jobTemplateStepsMessages as messages } from "@/packages/jobs/creating-jobs/job-template-steps.messages";

import {
  atApplySteps,
  buildApplyBody,
  humanStepsMode,
  startsWithTranslateStep,
  stepOverrides,
  type CreateJobHumanStepsTemplate,
} from "./create-job-human-steps";

const APPLY_ASSIGNMENT_MODES: readonly JobTemplateAssignmentMode[] = [
  "unassigned",
  "direct",
  "claim",
  "auto",
];

/** `JobTemplateSteps` for a template of the workspace, which asks what it would make. */
export function WorkspaceJobTemplateSteps({
  organizationSlug,
  projectId,
  selectedTemplate,
  drafts,
  onDraftsChange,
  draftErrors,
  assigneeOptions,
  sourceFileIds,
  sourceLocale,
  targetLocales,
  branch,
  dueAt,
  chosenByPerson,
  disabled,
}: {
  organizationSlug: string;
  projectId: string;
  selectedTemplate: CreateJobHumanStepsTemplate;
  drafts: Record<string, JobTemplateAssignmentDraft>;
  onDraftsChange: (drafts: Record<string, JobTemplateAssignmentDraft>) => void;
  draftErrors: Record<string, JobTemplateAssignmentDraftError>;
  assigneeOptions: StepAssigneeOptions;
  sourceFileIds: string[];
  sourceLocale: string;
  targetLocales: string[];
  branch?: string | null;
  dueAt?: string;
  /** Someone picked it just now, so its steps scroll into view. */
  chosenByPerson: boolean;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const overrides = stepOverrides(selectedTemplate, drafts);
  const previewBody =
    overrides.ok && sourceFileIds.length > 0 && targetLocales.length > 0
      ? buildApplyBody({
          template: selectedTemplate,
          projectId,
          sourceFileIds,
          sourceLocale,
          targetLocales,
          branch,
          steps: overrides.steps,
          dueAt,
        })
      : null;

  const previewQuery = useQuery({
    queryKey: ["job-template-preview", organizationSlug, selectedTemplate.id, previewBody] as const,
    enabled: Boolean(previewBody),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.jobTemplate.apply(
          organizationSlug,
          selectedTemplate.id,
          previewBody!,
          { dryRun: true, signal },
        );
        return body.application;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.previewFailed)), {
          cause: error,
        });
      }
    },
  });

  const preview = (): JobTemplatePreview => {
    if (!overrides.ok) return { state: "needs_assignments" };
    if (!previewBody) return { state: "needs_files" };
    if (previewQuery.isPending) return { state: "loading" };
    if (previewQuery.isError) return { state: "failed", message: previewQuery.error.message };
    return {
      state: "ready",
      files: sourceFileIds.length,
      locales: targetLocales.length,
      chains: previewQuery.data.chains.length,
      jobs: previewQuery.data.jobCount,
    };
  };

  return (
    <JobTemplateSteps
      templateId={selectedTemplate.id}
      name={selectedTemplate.name}
      startsWith={
        startsWithTranslateStep(selectedTemplate)
          ? "person"
          : humanStepsMode(selectedTemplate) === "apply_only"
            ? "ai"
            : "this_job"
      }
      stepNames={selectedTemplate.steps.map((step) => jobTemplateStepName(intl, step))}
      chosenByPerson={chosenByPerson}
      preview={preview()}
    >
      {atApplySteps(selectedTemplate).map((step) => (
        <StepAssignmentFields
          key={step.id}
          label={intl.formatMessage(messages.stepAssignmentLabel, {
            step: jobTemplateStepName(intl, step),
          })}
          value={drafts[step.id] ?? emptyAssignmentDraft("unassigned")}
          options={assigneeOptions}
          locales={targetLocales}
          modes={APPLY_ASSIGNMENT_MODES}
          disabled={disabled}
          error={draftErrors[step.id]}
          onChange={(draft) => onDraftsChange({ ...drafts, [step.id]: draft })}
        />
      ))}
    </JobTemplateSteps>
  );
}
