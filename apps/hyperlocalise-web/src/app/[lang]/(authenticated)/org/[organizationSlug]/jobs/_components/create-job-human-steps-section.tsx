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
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArticleIcon, ProhibitIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  JobTemplateAssignmentFields,
  type JobTemplateAssigneeOptions,
} from "@/components/job-templates/job-template-assignment-fields";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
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

const APPLY_ASSIGNMENT_MODES: readonly JobTemplateAssignmentMode[] = [
  "unassigned",
  "direct",
  "claim",
  "auto",
];

/** Which job template a new job is made with, as one of the properties of the dialog. */
export function CreateJobTemplateProperty({
  templates,
  templatesLoading,
  templatesError,
  selectedTemplate,
  onSelectTemplate,
  disabled,
}: {
  templates: readonly CreateJobHumanStepsTemplate[];
  templatesLoading: boolean;
  templatesError: boolean;
  selectedTemplate: CreateJobHumanStepsTemplate | null;
  onSelectTemplate: (templateId: string | null) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  return (
    <PropertyMenu
      name={intl.formatMessage(messages.templateLabel)}
      icon={<ArticleIcon />}
      empty={!selectedTemplate}
      value={selectedTemplate?.name ?? intl.formatMessage(messages.templateLabel)}
      searchPlaceholder={intl.formatMessage(messages.searchTemplates)}
      firstNumber={0}
      loading={templatesLoading}
      error={templatesError ? intl.formatMessage(messages.loadFailed) : null}
      disabled={disabled}
      groups={[
        {
          id: "none",
          options: [
            {
              value: "none",
              label: intl.formatMessage(messages.noTemplate),
              icon: <ProhibitIcon />,
              checked: !selectedTemplate,
              onSelect: () => onSelectTemplate(null),
            },
          ],
        },
        {
          id: "templates",
          options: templates.map((template) => ({
            value: template.id,
            label: template.name,
            icon: <ArticleIcon />,
            checked: template.id === selectedTemplate?.id,
            onSelect: () => onSelectTemplate(template.id),
          })),
        },
      ]}
    />
  );
}

/** What the chosen job template does, and who does the steps that it leaves open. */
export function CreateJobHumanStepsSection({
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
  assigneeOptions: JobTemplateAssigneeOptions;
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
  const mode = humanStepsMode(selectedTemplate);
  const sectionRef = useRef<HTMLElement>(null);
  const templateId = selectedTemplate.id;
  // The files above it can fill the dialog.
  useEffect(() => {
    if (chosenByPerson) sectionRef.current?.scrollIntoView({ block: "nearest" });
  }, [chosenByPerson, templateId]);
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
  const translateFirst = startsWithTranslateStep(selectedTemplate);
  const chainSteps = [
    ...(translateFirst
      ? []
      : [
          intl.formatMessage(
            mode === "apply_only" ? messages.stepAiTranslate : messages.stepThisJob,
          ),
        ]),
    ...selectedTemplate.steps.map(stepName),
  ].join(" → ");

  return (
    <Rows ref={sectionRef} tagName="section" spacing="1.5u" aria-label={selectedTemplate.name}>
      <Row spacing="1u" alignY="center">
        <ArticleIcon className="size-4 shrink-0 text-muted-foreground" />
        <Text size="small" weight="medium" breakBehavior="anywhere">
          {selectedTemplate.name}
        </Text>
      </Row>
      <Text size="small" tone="subtle">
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
        paddingX="1.5u"
        paddingY="1u"
        textSize="xsmall"
      >
        {!overrides.ok ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.fillAssignments} />
          </Text>
        ) : !previewBody ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.previewPending} />
          </Text>
        ) : previewQuery.isPending ? (
          <Row tagName="span" spacing="1u" alignY="center" textTone="subtle" width="auto">
            <Spinner size="xs" />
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
    </Rows>
  );
}
