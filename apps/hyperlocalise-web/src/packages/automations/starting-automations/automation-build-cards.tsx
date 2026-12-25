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
import { LockSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { AutomationIconTile } from "@/packages/automations/tracking-automations/automation-icon-tile";
import { AUTOMATION_TYPE_ICONS } from "@/packages/automations/tracking-automations/automation-type-icon";
import type {
  AutomationLinkRenderer,
  AutomationType,
} from "@/packages/automations/tracking-automations/tracked-automation";

import { automationBuildCardsMessages as messages } from "./automation-build-cards.messages";
import type { AutomationWorkflowAccess } from "./workflow-access";
import { workflowAccessMessages as accessMessages } from "./workflow-access.messages";

const BUILD_CARD_CLASS =
  "flex h-full flex-col gap-3 rounded-xl border border-border bg-card px-5 py-5 text-start";
const BUILD_CARD_INTERACTIVE_CLASS =
  "transition-colors outline-none hover:bg-accent-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function BuildCardBody({
  type,
  title,
  badge,
  description,
  bestFor,
  footer,
}: {
  type: AutomationType;
  title: ReactNode;
  badge?: ReactNode;
  description: ReactNode;
  bestFor: ReactNode;
  footer?: ReactNode;
}) {
  const TypeIcon = AUTOMATION_TYPE_ICONS[type];

  return (
    <>
      <Row spacing="1.5u" alignY="center" width="auto">
        <AutomationIconTile tone="builtIn" className="size-9 rounded-lg">
          <TypeIcon className="size-5" />
        </AutomationIconTile>
        <Title tagName="span" typographyRole="card-title" tone="content">
          {title}
        </Title>
        {badge}
      </Row>
      <Text size="small" wrapStyle="pretty" tone="content">
        {description}
      </Text>
      <Text size="xsmall" wrapStyle="pretty" tone="subtle">
        {bestFor}
      </Text>
      {footer ? <div className="mt-auto pt-1">{footer}</div> : null}
    </>
  );
}

function WorkflowCard({
  access,
  upgradeButton,
  creating,
  disabled,
  onCreate,
}: {
  access: Exclude<AutomationWorkflowAccess, "hidden">;
  upgradeButton: ReactNode;
  creating: boolean;
  /** Another workflow, such as one from a template, is being created. */
  disabled: boolean;
  onCreate: () => void;
}) {
  const body = {
    type: "workflow" as const,
    title: <FormattedMessage {...messages.workflowTitle} />,
    description: <FormattedMessage {...messages.workflowDescription} />,
    bestFor: <FormattedMessage {...messages.workflowBestFor} />,
  };

  if (access === "available") {
    return (
      <button
        type="button"
        className={cn(BUILD_CARD_CLASS, BUILD_CARD_INTERACTIVE_CLASS, "disabled:opacity-60")}
        disabled={disabled}
        aria-busy={creating}
        onClick={() => onCreate()}
      >
        <BuildCardBody
          {...body}
          footer={
            creating ? (
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...accessMessages.workflowCreating} />
              </Text>
            ) : null
          }
        />
      </button>
    );
  }

  return (
    <div className={cn(BUILD_CARD_CLASS, "bg-muted-faint")}>
      <BuildCardBody
        {...body}
        badge={
          access === "upgrade" ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.workflowUpgrade} />
            </Badge>
          ) : (
            <LockSimpleIcon aria-hidden className="size-4 text-muted-foreground" />
          )
        }
        footer={
          access === "upgrade" ? (
            <Rows spacing="1u" alignX="start">
              <Text tagName="span" size="small" tone="subtle">
                <FormattedMessage {...accessMessages.workflowUpgradeNote} />
              </Text>
              {upgradeButton}
            </Rows>
          ) : (
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage {...accessMessages.workflowRestrictedNote} />
            </Text>
          )
        }
      />
    </div>
  );
}

/** The two ways to build an automation yourself: an agent, or a workflow on a canvas. */
export function AutomationBuildCards({
  agentHref,
  renderLink,
  workflowAccess,
  upgradeButton,
  creatingWorkflow = false,
  disabled = false,
  createFailure,
  onCreateWorkflow,
}: {
  agentHref: string;
  renderLink: AutomationLinkRenderer;
  workflowAccess: AutomationWorkflowAccess;
  /** Offered with the workflow card on a plan without workflows. */
  upgradeButton: ReactNode;
  creatingWorkflow?: boolean;
  /** Another workflow, such as one from a template, is being created. */
  disabled?: boolean;
  /** Says why no workflow was created, under its card. */
  createFailure?: ReactNode;
  onCreateWorkflow: () => void;
}) {
  return (
    <Grid columns={{ base: 1, small: 2 }} spacing="2u">
      {renderLink({
        href: agentHref,
        className: cn(BUILD_CARD_CLASS, BUILD_CARD_INTERACTIVE_CLASS),
        children: (
          <BuildCardBody
            type="agent"
            title={<FormattedMessage {...messages.agentTitle} />}
            badge={
              <Badge variant="secondary">
                <FormattedMessage {...messages.recommended} />
              </Badge>
            }
            description={<FormattedMessage {...messages.agentDescription} />}
            bestFor={<FormattedMessage {...messages.agentBestFor} />}
          />
        ),
      })}
      {workflowAccess === "hidden" ? null : (
        <Rows spacing="1u">
          <WorkflowCard
            access={workflowAccess}
            upgradeButton={upgradeButton}
            creating={creatingWorkflow}
            disabled={disabled || creatingWorkflow}
            onCreate={onCreateWorkflow}
          />
          {createFailure}
        </Rows>
      )}
    </Grid>
  );
}
