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
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  emptyAssignmentDraft,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
  type JobTemplateAssignmentMode,
} from "@/lib/projects/job-templates/job-template-assignment-draft";
import type { JobTemplateStep } from "@/lib/projects/job-templates/job-template-types";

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
  branch,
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
  branch?: string | null;
  dueAt?: string;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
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
          branch,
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
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.jobTemplate.apply(
          organizationSlug,
          selectedTemplate!.id,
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
    <Box
      tagName="section"
      display="grid"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      padding="1.5u"
    >
      <Box display="grid" spacing="0.75u">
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
            width="full"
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
          <Text size="xsmall" tone="critical">
            <FormattedMessage {...messages.loadFailed} />
          </Text>
        ) : null}
      </Box>

      {selectedTemplate ? (
        <>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...(translateFirst
                ? messages.translateHeadHint
                : mode === "apply_only"
                  ? messages.aiHeadHint
                  : messages.afterJobHint)}
            />
          </Text>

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

          <Box
            role="status"
            aria-label={intl.formatMessage(messages.previewLabel)}
            display="grid"
            spacing="0.5u"
            borderRadius="standard"
            background="faint"
            paddingX="1.25u"
            paddingY="1u"
            textSize="xsmall"
          >
            {!overrides?.ok ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.fillAssignments} />
              </Text>
            ) : !previewBody ? (
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.previewPending} />
              </Text>
            ) : previewQuery.isPending ? (
              <Row tagName="span" spacing="0.75u" alignY="center" textTone="subtle" width="auto">
                <Spinner className="size-3" />
                <FormattedMessage {...messages.previewLoading} />
              </Row>
            ) : previewQuery.isError ? (
              <Text tagName="span" tone="critical" size="inherit">
                {previewQuery.error.message}
              </Text>
            ) : (
              <>
                <Text tagName="span" weight="medium" numeric="tabular" size="inherit">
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
                </Text>
                <Text tagName="span" tone="subtle" size="inherit">
                  {intl.formatMessage(messages.previewChainSteps, { steps: chainSteps })}
                </Text>
              </>
            )}
          </Box>
        </>
      ) : null}
    </Box>
  );
}
