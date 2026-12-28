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
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ClockIcon,
  CloudArrowDownIcon,
  GitForkIcon,
  PaperPlaneRightIcon,
  PencilSimpleIcon,
  ScalesIcon,
  SlackLogoIcon,
  TranslateIcon,
  UploadSimpleIcon,
  UserCheckIcon,
  type Icon,
} from "@phosphor-icons/react";
import { QaIcon } from "@/components/ui/app-icons";
import { Grid } from "@/components/ui/layout/grid";
import type { ReactNode } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Badge } from "@/components/ui/badge";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";

import type { AutomationWorkflowAccess } from "./workflow-access";
import { workflowAccessMessages as accessMessages } from "./workflow-access.messages";
import { workflowTemplateCardsMessages as messages } from "./workflow-template-cards.messages";

type FlowStep = { icon: Icon; label: MessageDescriptor };

const STEP = {
  upload: { icon: UploadSimpleIcon, label: messages.stepUpload },
  aiTranslate: { icon: TranslateIcon, label: messages.stepAiTranslate },
  translate: { icon: TranslateIcon, label: messages.stepTranslate },
  postEdit: { icon: PencilSimpleIcon, label: messages.stepPostEdit },
  edit: { icon: PencilSimpleIcon, label: messages.stepEdit },
  proofread: { icon: UserCheckIcon, label: messages.stepProofread },
  firstReview: { icon: UserCheckIcon, label: messages.stepFirstReview },
  secondReview: { icon: UserCheckIcon, label: messages.stepSecondReview },
  taskDone: { icon: CheckCircleIcon, label: messages.stepTaskDone },
  qa: { icon: QaIcon, label: messages.stepQa },
  fixOrShip: { icon: ArrowsClockwiseIcon, label: messages.stepFixOrShip },
  reviewIfNeeded: { icon: UserCheckIcon, label: messages.stepReviewIfNeeded },
  slack: { icon: SlackLogoIcon, label: messages.stepSlack },
  decide: { icon: ScalesIcon, label: messages.stepDecide },
  route: { icon: GitForkIcon, label: messages.stepRoute },
  tmsJob: { icon: PaperPlaneRightIcon, label: messages.stepTmsJob },
  getTranslations: { icon: CloudArrowDownIcon, label: messages.stepGetTranslations },
  everyMorning: { icon: ClockIcon, label: messages.stepEveryMorning },
  lateJobs: { icon: ArrowsClockwiseIcon, label: messages.stepLateJobs },
} satisfies Record<string, FlowStep>;

const WORKFLOW_TEMPLATES = {
  "ai-translate-on-upload": {
    title: messages.workflowTemplateAiTranslateTitle,
    description: messages.workflowTemplateAiTranslateDescription,
    steps: [STEP.upload, STEP.aiTranslate, STEP.qa, STEP.slack],
  },
  "mtpe-on-upload": {
    title: messages.workflowTemplateMtpeTitle,
    description: messages.workflowTemplateMtpeDescription,
    steps: [STEP.upload, STEP.aiTranslate, STEP.postEdit, STEP.slack],
  },
  "tep-on-upload": {
    title: messages.workflowTemplateTepTitle,
    description: messages.workflowTemplateTepDescription,
    steps: [STEP.upload, STEP.translate, STEP.edit, STEP.proofread],
  },
  "two-step-review-on-upload": {
    title: messages.workflowTemplateTwoStepReviewTitle,
    description: messages.workflowTemplateTwoStepReviewDescription,
    steps: [STEP.upload, STEP.aiTranslate, STEP.firstReview, STEP.secondReview],
  },
  "review-done-qa": {
    title: messages.workflowTemplateReviewDoneTitle,
    description: messages.workflowTemplateReviewDoneDescription,
    steps: [STEP.taskDone, STEP.qa, STEP.fixOrShip],
  },
  "ai-translate-qa-gate": {
    title: messages.workflowTemplateQaGateTitle,
    description: messages.workflowTemplateQaGateDescription,
    steps: [STEP.upload, STEP.aiTranslate, STEP.qa, STEP.reviewIfNeeded],
  },
  "route-by-content-type": {
    title: messages.workflowTemplateRouteByContentTypeTitle,
    description: messages.workflowTemplateRouteByContentTypeDescription,
    steps: [STEP.upload, STEP.decide, STEP.route, STEP.aiTranslate],
  },
  "approve-image-before-publish": {
    title: messages.workflowTemplateApproveImageTitle,
    description: messages.workflowTemplateApproveImageDescription,
    steps: [STEP.upload, STEP.decide, STEP.slack],
  },
  "translate-in-tms": {
    title: messages.workflowTemplateTranslateInTmsTitle,
    description: messages.workflowTemplateTranslateInTmsDescription,
    steps: [STEP.upload, STEP.tmsJob, STEP.getTranslations, STEP.qa],
  },
  "late-tms-jobs": {
    title: messages.workflowTemplateLateTmsJobsTitle,
    description: messages.workflowTemplateLateTmsJobsDescription,
    steps: [STEP.everyMorning, STEP.lateJobs, STEP.slack],
  },
} satisfies Record<
  string,
  { title: MessageDescriptor; description: MessageDescriptor; steps: FlowStep[] }
>;

export type WorkflowTemplateId = keyof typeof WORKFLOW_TEMPLATES;

function FlowStrip({ steps }: { steps: readonly FlowStep[] }) {
  return (
    <span aria-hidden className="mt-auto flex flex-wrap items-center gap-1 pt-1">
      {steps.map((step, index) => {
        const StepIcon = step.icon;
        return (
          <Box tagName="span" key={index} display="inline-flex" alignY="center" spacing="0.5u">
            {index > 0 ? <CaretRightIcon className="size-3.5 text-subtle-foreground" /> : null}
            <Box
              tagName="span"
              display="inline-flex"
              alignY="center"
              spacing="0.5u"
              borderRadius="standard"
              border="standard"
              background="canvas"
              paddingX="1u"
              paddingY="0.25u"
              textSize="xsmall"
              textTone="content"
            >
              <StepIcon className="size-3.5 text-primary" />
              <FormattedMessage {...step.label} />
            </Box>
          </Box>
        );
      })}
    </span>
  );
}

function WorkflowTemplateCardBody({
  templateId,
  recommended,
  footer,
}: {
  templateId: WorkflowTemplateId;
  recommended: boolean;
  footer?: ReactNode;
}) {
  const workflow = WORKFLOW_TEMPLATES[templateId];
  return (
    <>
      <Row
        tagName="span"
        spacing="1u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Title tagName="span" typographyRole="card-title" tone="content" wrapStyle="balance">
          <FormattedMessage {...workflow.title} />
        </Title>
        {recommended ? (
          <Badge intent="info" appearance="muted">
            <FormattedMessage {...messages.workflowTemplateRecommended} />
          </Badge>
        ) : null}
      </Row>
      <Text tagName="span" size="small" wrapStyle="pretty" tone="subtle">
        <FormattedMessage {...workflow.description} />
      </Text>
      <FlowStrip steps={workflow.steps} />
      {footer}
    </>
  );
}

const CARD_CLASS =
  "flex h-full flex-col gap-2 rounded-xl border border-border bg-card px-5 py-4 text-start";

/**
 * The workflow templates in the Templates section of the new automation page. A card creates the
 * workflow from its template and opens it on the canvas. Where the plan or role cannot create
 * workflows, the cards stay visible and say why.
 */
export function WorkflowTemplateCards({
  templateIds,
  recommendedId,
  access,
  upgradeButton,
  creatingTemplateId,
  failure = null,
  disabled,
  onCreate,
}: {
  /** The templates to offer, in this order. */
  templateIds: readonly WorkflowTemplateId[];
  recommendedId?: WorkflowTemplateId;
  access: Exclude<AutomationWorkflowAccess, "hidden">;
  upgradeButton: ReactNode;
  creatingTemplateId: WorkflowTemplateId | null;
  /** Says why no workflow was created from a template, under its card. */
  failure?: { templateId: WorkflowTemplateId | null; notice: ReactNode } | null;
  disabled: boolean;
  onCreate: (templateId: WorkflowTemplateId) => void;
}) {
  const available = access === "available";

  return (
    <Rows spacing="2u">
      {access === "upgrade" ? (
        <Box
          display="flex"
          flexWrap="wrap"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          background="faint"
          paddingX="2u"
          paddingY="1.5u"
        >
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage {...accessMessages.workflowUpgradeNote} />
          </Text>
          {upgradeButton}
        </Box>
      ) : access === "restricted" ? (
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage {...accessMessages.workflowRestrictedNote} />
        </Text>
      ) : null}

      <Grid tagName="ul" role="list" columns={{ base: 1, medium: 2 }} spacing="2u">
        {templateIds.map((templateId) => {
          const creating = creatingTemplateId === templateId;
          return (
            <Rows tagName="li" key={templateId} spacing="1u">
              {available ? (
                <button
                  type="button"
                  className={cn(
                    CARD_CLASS,
                    "group w-full transition-colors outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60",
                  )}
                  disabled={disabled}
                  aria-busy={creating}
                  onClick={() => onCreate(templateId)}
                >
                  <WorkflowTemplateCardBody
                    templateId={templateId}
                    recommended={templateId === recommendedId}
                    footer={
                      <Box
                        tagName="span"
                        display="inline-flex"
                        alignY="center"
                        spacing="0.5u"
                        paddingTop="0.5u"
                        textSize="xsmall"
                        textWeight="medium"
                        textTone="info"
                      >
                        <FormattedMessage
                          {...(creating ? accessMessages.workflowCreating : messages.useTemplate)}
                        />
                        {creating ? null : (
                          <ArrowRightIcon
                            aria-hidden
                            className="size-3.5 transition-transform group-hover:translate-x-0.5"
                          />
                        )}
                      </Box>
                    }
                  />
                </button>
              ) : (
                <div className={cn(CARD_CLASS, "bg-muted-faint")}>
                  <WorkflowTemplateCardBody
                    templateId={templateId}
                    recommended={templateId === recommendedId}
                  />
                </div>
              )}
              {failure?.templateId === templateId ? failure.notice : null}
            </Rows>
          );
        })}
      </Grid>
    </Rows>
  );
}
