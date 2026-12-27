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
import { useActiveTmsProvider } from "../../../_hooks/use-active-tms-provider";
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useMemo, type ComponentProps } from "react";

import {
  WorkflowEditor,
  type WorkflowTestRuns,
} from "@/packages/workflows/editing-workflows/workflow-editor";

import type { AutomationAssistantApi } from "../automation-assistant-api";
import {
  AutomationAssistantOpenButton,
  AutomationAssistantSidePanel,
} from "../automation-assistant-panel";
import { AutomationAssistantVisualWorkflowProvider } from "../automation-assistant-visual-workflow-provider";
import type { VisualWorkflowsApi } from "../visual-workflows-api";
import { VisualWorkflowConfigPanel } from "./visual-workflow-config-panel";
import { VisualWorkflowExecutionsPanel } from "./visual-workflow-executions-panel";

/** Below this much room the canvas would be too narrow beside the assistant, so it is a sheet. */
const ASSISTANT_SIDE_BY_SIDE_MIN_WIDTH_PX = 1200;

/** Connects the workflow editor to the workspace, the server's test runs and the assistant. */
export function VisualWorkflowEditor({
  organizationSlug,
  visualWorkflowId,
  visualWorkflowsApi,
  assistantEnabled = false,
  assistantApi,
  projectName = null,
  ...editor
}: Omit<
  ComponentProps<typeof WorkflowEditor>,
  | "testRuns"
  | "offersTestSettings"
  | "missesTms"
  | "renderStepSettings"
  | "renderRuns"
  | "assistant"
> & {
  organizationSlug?: string;
  visualWorkflowId?: string;
  visualWorkflowsApi?: VisualWorkflowsApi;
  /** Offers the automation assistant on a saved workflow, beside the canvas. */
  assistantEnabled?: boolean;
  /** The assistant's calls, in place of the server's, for stories. Must not change. */
  assistantApi?: AutomationAssistantApi;
  /** Display name of the project the workflow is in, for the assistant. */
  projectName?: string | null;
}) {
  const offersTms = useExternalTmsEnabled();
  const tms = useActiveTmsProvider(organizationSlug ?? "", { enabled: Boolean(organizationSlug) });
  // Nothing is said while the connection loads or can't be read.
  const missesTms = !offersTms || (tms.isSuccess && tms.data === null);
  const saved = useMemo(
    () => (organizationSlug && visualWorkflowId ? { organizationSlug, visualWorkflowId } : null),
    [organizationSlug, visualWorkflowId],
  );
  const testRuns = useMemo<WorkflowTestRuns | undefined>(
    () =>
      saved && visualWorkflowsApi
        ? {
            start: async ({ triggerInput, ...input }) => {
              const { run } = await visualWorkflowsApi.createVisualWorkflowRun(
                saved.organizationSlug,
                saved.visualWorkflowId,
                {
                  ...input,
                  inputSnapshot: triggerInput,
                  idempotencyKey: `manual-${saved.visualWorkflowId}-${Date.now()}`,
                },
              );
              return run;
            },
            load: (runId) =>
              visualWorkflowsApi.getVisualWorkflowRun(
                saved.organizationSlug,
                saved.visualWorkflowId,
                runId,
              ),
          }
        : undefined,
    [saved, visualWorkflowsApi],
  );

  return (
    <WorkflowEditor
      {...editor}
      testRuns={testRuns}
      offersTestSettings={Boolean(organizationSlug)}
      missesTms={missesTms}
      renderStepSettings={(settings) => (
        <VisualWorkflowConfigPanel
          organizationSlug={organizationSlug}
          visualWorkflowId={visualWorkflowId}
          offersTms={offersTms}
          missesTms={missesTms}
          {...settings}
        />
      )}
      renderRuns={
        saved && visualWorkflowsApi
          ? (runs) => (
              <VisualWorkflowExecutionsPanel
                {...saved}
                visualWorkflowsApi={visualWorkflowsApi}
                {...runs}
              />
            )
          : undefined
      }
      // The assistant needs a saved workflow to keep its session for.
      assistant={
        assistantEnabled && saved
          ? {
              button: <AutomationAssistantOpenButton />,
              panel: (
                <AutomationAssistantSidePanel minRowWidth={ASSISTANT_SIDE_BY_SIDE_MIN_WIDTH_PX} />
              ),
              provide: (page, state) => (
                <AutomationAssistantVisualWorkflowProvider
                  api={assistantApi}
                  {...saved}
                  projectName={projectName}
                  {...state}
                >
                  {page}
                </AutomationAssistantVisualWorkflowProvider>
              ),
            }
          : undefined
      }
    />
  );
}
