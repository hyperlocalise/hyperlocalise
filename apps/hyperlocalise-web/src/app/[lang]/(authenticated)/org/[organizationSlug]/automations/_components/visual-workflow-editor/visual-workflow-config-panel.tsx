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
import { useMemo } from "react";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { VisualNodeConfig } from "@/lib/visual-workflows/schema/types";
import {
  StepSettings,
  type ConnectedStepFields,
  type WebhookUrl,
} from "@/packages/workflows/changing-step-settings/step-settings";
import type { WorkflowStepSettings } from "@/packages/workflows/editing-workflows/workflow-editor";

import { getVisualWorkflowWebhookUrl } from "../visual-workflows-api";
import { useCreateJobTemplate, useJobTemplateOptions } from "./job-template-options";
import { goSvcSourceUploadProjectFiles } from "./source-upload-project-files";
import { useVisualWorkflowResourceOptions } from "./visual-workflow-resource-options";
import { WorkspaceCredentialField } from "./workspace-credential-field";
import { WorkspaceSourceUploadFields } from "./workspace-source-upload-fields";
import { WorkspaceStepChannelField } from "./workspace-step-channel-field";
import { WorkspaceStepIssueDestinationField } from "./workspace-step-issue-destination-field";
import { WorkspaceTaskSplitField } from "./workspace-task-split-field";
import { WorkspaceTestDataPanel } from "./workspace-test-data-panel";
import { WorkspaceWorkWhatLine } from "./workspace-work-what-line";

/** A webhook trigger's address, which a workflow has once it is saved. */
function useWebhookUrl(
  organizationSlug: string | undefined,
  visualWorkflowId: string | undefined,
  config: VisualNodeConfig,
): WebhookUrl {
  const tokenVersion = config.kind === "trigger.webhook" ? config.tokenVersion : undefined;
  const saved = Boolean(organizationSlug && visualWorkflowId);
  const query = useQuery({
    queryKey: ["visual-workflow-webhook-url", organizationSlug, visualWorkflowId, tokenVersion],
    enabled: saved && tokenVersion !== undefined,
    queryFn: () => getVisualWorkflowWebhookUrl(organizationSlug!, visualWorkflowId!, tokenVersion!),
    staleTime: Infinity,
  });
  if (!saved) return { status: "unsaved" };
  if (query.isError) return { status: "failed" };
  return query.data === undefined ? { status: "loading" } : { status: "ready", url: query.data };
}

/** Loads what a step's settings can name in the workspace, and connects the fields that load more. */
export function VisualWorkflowConfigPanel({
  organizationSlug,
  visualWorkflowId,
  ...settings
}: WorkflowStepSettings & {
  organizationSlug?: string;
  /** The saved workflow, which a webhook trigger's URL belongs to. */
  visualWorkflowId?: string;
}) {
  const { config } = settings.node.data;
  const resources = useVisualWorkflowResourceOptions(organizationSlug);
  const webhookUrl = useWebhookUrl(organizationSlug, visualWorkflowId, config);
  const templatesQuery = useJobTemplateOptions(
    config.kind === "action.apply_job_template" ? organizationSlug : undefined,
  );
  const createJobTemplate = useCreateJobTemplate(organizationSlug);
  const { client: goSvcClient } = useGoSvcClient();
  const projectFiles = useMemo(
    () =>
      organizationSlug ? goSvcSourceUploadProjectFiles(goSvcClient, organizationSlug) : undefined,
    [goSvcClient, organizationSlug],
  );

  const connectedFields: ConnectedStepFields = {
    credentialField: organizationSlug
      ? (field) => <WorkspaceCredentialField organizationSlug={organizationSlug} {...field} />
      : undefined,
    channelField: (field) => (
      <WorkspaceStepChannelField organizationSlug={organizationSlug} {...field} />
    ),
    issueDestinationField: (field) => (
      <WorkspaceStepIssueDestinationField organizationSlug={organizationSlug} {...field} />
    ),
    workWhatLine: (line) => <WorkspaceWorkWhatLine organizationSlug={organizationSlug} {...line} />,
    taskSplitField: (field) => (
      <WorkspaceTaskSplitField organizationSlug={organizationSlug} {...field} />
    ),
    sourceUploadFields: (fields) => (
      <WorkspaceSourceUploadFields projectFiles={projectFiles} {...fields} />
    ),
    testDataPanel: (panel) => <WorkspaceTestDataPanel {...panel} />,
  };

  return (
    <StepSettings
      {...settings}
      resources={resources}
      connectedFields={connectedFields}
      webhookUrl={webhookUrl}
      jobTemplates={templatesQuery.data}
      onCreateJobTemplate={createJobTemplate}
    />
  );
}
