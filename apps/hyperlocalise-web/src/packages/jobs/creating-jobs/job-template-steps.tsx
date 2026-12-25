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
import { ArticleIcon } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useRef } from "react";
import { FormattedMessage, type IntlShape, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { jobTemplateStepsMessages as messages } from "./job-template-steps.messages";

/** What comes first: a person who translates, AI, or the job that the dialog makes. */
export type JobTemplateStart = "person" | "ai" | "this_job";

/** What the template would make with the picked files and languages. */
export type JobTemplatePreview =
  | { state: "needs_assignments" }
  | { state: "needs_files" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; files: number; locales: number; chains: number; jobs: number };

const START_HINTS = {
  person: messages.translateHeadHint,
  ai: messages.aiHeadHint,
  this_job: messages.afterJobHint,
} as const;

/** What a step of a job template is called: its own title, or the work it is. */
export function jobTemplateStepName(
  intl: IntlShape,
  step: { step: "translate" | "post_edit" | "proofread"; title?: string | null },
) {
  return (
    step.title ||
    intl.formatMessage(
      step.step === "proofread"
        ? messages.stepProofread
        : step.step === "translate"
          ? messages.stepTranslate
          : messages.stepPostEdit,
    )
  );
}

/** What the picked job template does, and with `children` who does the steps that it leaves open. */
export function JobTemplateSteps({
  templateId,
  name,
  startsWith,
  stepNames,
  chosenByPerson,
  preview,
  children,
}: {
  templateId: string;
  name: string;
  startsWith: JobTemplateStart;
  /** The template's own steps, in order. */
  stepNames: readonly string[];
  /** Someone picked it just now, so its steps scroll into view. */
  chosenByPerson: boolean;
  preview: JobTemplatePreview;
  children?: ReactNode;
}) {
  const intl = useIntl();
  const sectionRef = useRef<HTMLElement>(null);
  // The files above it can fill the dialog.
  useEffect(() => {
    if (chosenByPerson) sectionRef.current?.scrollIntoView({ block: "nearest" });
  }, [chosenByPerson, templateId]);

  // A template that starts with a person's translate step has nothing before its chains.
  const chainSteps = [
    ...(startsWith === "person"
      ? []
      : [
          intl.formatMessage(startsWith === "ai" ? messages.stepAiTranslate : messages.stepThisJob),
        ]),
    ...stepNames,
  ].join(" → ");

  return (
    <Rows ref={sectionRef} tagName="section" spacing="1.5u" aria-label={name}>
      <Row spacing="1u" alignY="center">
        <ArticleIcon className="size-4 shrink-0 text-muted-foreground" />
        <Text size="small" weight="medium" breakBehavior="anywhere">
          {name}
        </Text>
      </Row>
      <Text size="small" tone="subtle">
        <FormattedMessage {...START_HINTS[startsWith]} />
      </Text>

      {children}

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
        {preview.state === "needs_assignments" ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.fillAssignments} />
          </Text>
        ) : preview.state === "needs_files" ? (
          <Text tagName="span" tone="subtle" size="inherit">
            <FormattedMessage {...messages.previewPending} />
          </Text>
        ) : preview.state === "loading" ? (
          <Row tagName="span" spacing="1u" alignY="center" textTone="subtle" width="auto">
            <Spinner size="xs" />
            <FormattedMessage {...messages.previewLoading} />
          </Row>
        ) : preview.state === "failed" ? (
          <Text tagName="span" tone="critical" size="inherit">
            {preview.message}
          </Text>
        ) : (
          <>
            <Text tagName="span" weight="medium" numeric="tabular" size="inherit">
              {intl.formatMessage(messages.previewSummary, {
                files: intl.formatMessage(messages.previewFiles, {
                  count: preview.files,
                }),
                locales: intl.formatMessage(messages.previewLocales, {
                  count: preview.locales,
                }),
                chains: intl.formatMessage(messages.previewChains, {
                  count: preview.chains,
                }),
                jobs: intl.formatMessage(messages.previewJobs, {
                  count: preview.jobs,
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
