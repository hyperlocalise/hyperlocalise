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
import type { ReactElement, ReactNode } from "react";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

import { SampleWorkspaceRow } from "./sample-workspace-row";
import { sampleWorkspaceSectionMessages as messages } from "./sample-workspace.messages";

export type SampleWorkspaceStep = "projects" | "knowledge" | "guidelines";
export type SampleWorkspaceStepState = "pending" | "running" | "done" | "skipped";

export type SampleWorkspaceSteps = Record<SampleWorkspaceStep, SampleWorkspaceStepState>;

const STEPS: { id: SampleWorkspaceStep; label: MessageDescriptor }[] = [
  { id: "projects", label: messages.stepProjects },
  { id: "knowledge", label: messages.stepKnowledge },
  { id: "guidelines", label: messages.stepGuidelines },
];

function StepIcon({ state }: { state: SampleWorkspaceStepState }) {
  switch (state) {
    case "running":
      return <Spinner tone="subtle" aria-hidden />;
    case "done":
      return <CheckCircleIcon weight="fill" className="size-4 text-primary" />;
    case "pending":
    case "skipped":
      return <CircleIcon className="size-4 text-subtle-foreground" />;
  }
}

/** Adds or removes the sample projects, showing each step as it runs. */
export function SampleWorkspace({
  projects,
  isChecking,
  checkFailed,
  steps,
  isAdding,
  done,
  failure,
  isRemoveOpen,
  isRemoving,
  removeError,
  renderProjectLink,
  onAdd,
  onRemoveOpenChange,
  onRemove,
}: {
  /** The sample projects, once they are in the workspace. */
  projects: { id: string; name: string }[] | null;
  isChecking: boolean;
  checkFailed: boolean;
  /** How far adding is. Null hides the steps. */
  steps: SampleWorkspaceSteps | null;
  isAdding: boolean;
  done?: ReactNode;
  failure?: ReactNode;
  isRemoveOpen: boolean;
  isRemoving: boolean;
  removeError: Error | null;
  renderProjectLink: (projectId: string) => ReactElement;
  onAdd: () => void;
  onRemoveOpenChange: (open: boolean) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();

  return (
    <SampleWorkspaceRow
      done={done}
      action={
        projects ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRemoving || isAdding}
            onClick={() => onRemoveOpenChange(true)}
          >
            <FormattedMessage {...messages.removeButton} />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            pending={isAdding}
            pendingLabel={<FormattedMessage {...messages.loadingButton} />}
            disabled={isChecking || checkFailed}
            onClick={onAdd}
          >
            <FormattedMessage {...messages.loadButton} />
          </Button>
        )
      }
    >
      <Rows spacing="3u">
        {failure}
        {steps ? (
          <List spacing="1u" size="small">
            {STEPS.map((step) => (
              <ListItem key={step.id}>
                <Row spacing="1u" alignY="center">
                  <StepIcon state={steps[step.id]} />
                  <Text
                    tagName="span"
                    size="inherit"
                    tone={steps[step.id] === "pending" ? "subtlest" : "content"}
                  >
                    <FormattedMessage {...step.label} />
                  </Text>
                  {steps[step.id] === "skipped" ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.stepSkipped} />
                    </Badge>
                  ) : null}
                </Row>
              </ListItem>
            ))}
          </List>
        ) : null}

        {projects ? (
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {projects.map((project) => (
              <Button
                key={project.id}
                render={renderProjectLink(project.id)}
                variant="outline"
                size="sm"
              >
                <FormattedMessage
                  {...messages.openProject}
                  values={{ projectName: project.name }}
                />
              </Button>
            ))}
          </Row>
        ) : null}

        {checkFailed ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.statusFailed} />
          </Text>
        ) : null}
      </Rows>

      <DeleteDialog
        open={isRemoveOpen}
        onOpenChange={onRemoveOpenChange}
        title={<FormattedMessage {...messages.removeDialogTitle} />}
        description={<FormattedMessage {...messages.removeDialogDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeDialogConfirm} />}
        pending={isRemoving}
        failure={
          removeError ? (
            <FailureNotice
              title={intl.formatMessage(messages.removeFailed)}
              reason={removeError.message}
            />
          ) : null
        }
        onConfirm={onRemove}
      />
    </SampleWorkspaceRow>
  );
}
