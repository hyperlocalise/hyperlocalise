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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { ComponentProps, ReactNode } from "react";

import { buildOrganizationPath } from "@/components/app-shell/navigation-config";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { AutomationEditor } from "@/packages/automations/setting-up-automations/automation-editor";
import { collectCrowdinProjects } from "@/packages/automations/setting-up-automations/crowdin-projects";

import type { AutomationAssistantApi } from "./automation-assistant-api";
import {
  AutomationAssistantLayout,
  AutomationAssistantOpenButton,
} from "./automation-assistant-panel";
import { AutomationAssistantProvider } from "./automation-assistant-provider";
import { AutomationAssistantSummary } from "./automation-assistant-summary";
import { AutomationOwnerField } from "./automation-owner-field";
import { useAutomationConnections } from "./use-automation-connections";
import { WorkspaceAutomationToolDefaults } from "./workspace-automation-tool-defaults";
import { WorkspaceAutomationToolSettings } from "./workspace-automation-tool-settings";
import { WorkspaceAutomationToolValues } from "./workspace-automation-tool-values";
import { TriggerSettings } from "./workspace-automation-trigger-settings";

/** Connects the automation's settings to the workspace, and puts the assistant beside them. */
export function WorkspaceAutomationEditor({
  assistantApi,
  assistantEnabled = false,
  assistantHasUnsavedChanges,
  assistantInitialPrompt = null,
  authorName,
  authorUserId,
  automationId,
  footer,
  onAssistantChange,
  onAssistantSessionChange,
  onAssistantWorkingChange,
  organizationSlug,
  ...editor
}: Omit<
  ComponentProps<typeof AutomationEditor>,
  | "assistant"
  | "connections"
  | "guidelineLink"
  | "renderIntegrationsLink"
  | "renderOwner"
  | "renderToolDefaults"
  | "renderToolSettings"
  | "renderToolValues"
  | "onConnectService"
  | "renderTriggerSettings"
> & {
  /** The assistant's calls in place of the server's, for a story. */
  assistantApi?: AutomationAssistantApi;
  /** Offers the automation assistant beside the form. */
  assistantEnabled?: boolean;
  /** Whether the page holds anything unsaved, so the assistant stops calling saved changes unsaved. */
  assistantHasUnsavedChanges?: boolean;
  /** A request handed over from the automations page, which the assistant starts with. */
  assistantInitialPrompt?: string | null;
  authorName?: string | null;
  authorUserId?: string | null;
  automationId?: string;
  /** Shown under the editor, in the same scrolling pane when the assistant is offered. */
  footer?: ReactNode;
  /**
   * Called with the form after each change the assistant makes, and the turn that made it;
   * `onChange` when absent.
   */
  onAssistantChange?: (next: WorkspaceAutomationFormState, turn: string) => void;
  /** Called when the assistant's session for this page starts or ends. */
  onAssistantSessionChange?: (sessionId: string | null) => void;
  /** Called when a turn of the assistant's starts or stops running. */
  onAssistantWorkingChange?: (working: boolean) => void;
  organizationSlug: string;
}) {
  const { disabled, errors, form, mode, onChange } = editor;
  const { connections, skillConnectionsSettled } = useAutomationConnections(organizationSlug, form);
  const { projects, repositories, contentfulConnections } = connections;

  const content = (
    <>
      <AutomationEditor
        {...editor}
        connections={connections}
        assistant={
          assistantEnabled
            ? {
                summary: <AutomationAssistantSummary organizationSlug={organizationSlug} />,
                button: <AutomationAssistantOpenButton />,
              }
            : undefined
        }
        guidelineLink={<OrgNavLink href={buildOrganizationPath(organizationSlug, "knowledge")} />}
        renderIntegrationsLink={(words) => (
          <OrgNavLink href={`/org/${organizationSlug}/integrations`} className="underline">
            {words}
          </OrgNavLink>
        )}
        renderOwner={
          mode === "detail" && automationId
            ? (failure) => (
                <AutomationOwnerField
                  organizationSlug={organizationSlug}
                  automationId={automationId}
                  authorUserId={authorUserId ?? null}
                  authorName={authorName}
                  disabled={disabled}
                  failure={failure}
                />
              )
            : undefined
        }
        renderToolDefaults={(settings) => (
          <WorkspaceAutomationToolDefaults
            connections={connections}
            organizationSlug={organizationSlug}
            settings={settings}
          />
        )}
        renderToolSettings={(tool, settings) => (
          <WorkspaceAutomationToolSettings
            automationId={automationId}
            connections={connections}
            organizationSlug={organizationSlug}
            settings={settings}
            tool={tool}
          />
        )}
        renderToolValues={(tool, settings) => (
          <WorkspaceAutomationToolValues
            automationId={automationId}
            connections={connections}
            organizationSlug={organizationSlug}
            settings={settings}
            tool={tool}
          />
        )}
        // In a new tab, so that what isn't saved here stays.
        onConnectService={() =>
          window.open(buildOrganizationPath(organizationSlug, "integrations"), "_blank", "noopener")
        }
        renderTriggerSettings={(unsaved) => (
          <TriggerSettings
            automationId={automationId}
            contentfulConnected={contentfulConnections.length > 0}
            contentfulConnections={contentfulConnections}
            disabled={disabled}
            errors={errors}
            form={form}
            githubConnected={connections.githubConnected}
            onChange={onChange}
            organizationSlug={organizationSlug}
            repositories={repositories}
            unsaved={unsaved}
          />
        )}
      />
      {footer}
    </>
  );

  if (!assistantEnabled) {
    return content;
  }

  return (
    <AutomationAssistantProvider
      api={assistantApi}
      automationId={automationId}
      connections={connections.skillConnections}
      connectionsSettled={skillConnectionsSettled}
      contentfulConnectionIds={contentfulConnections.map((connection) => connection.id)}
      crowdinProjectIds={collectCrowdinProjects(projects, connections.crowdinLiveProjects).map(
        (project) => project.id,
      )}
      form={form}
      hasUnsavedChanges={assistantHasUnsavedChanges}
      initialPrompt={assistantInitialPrompt}
      mode={mode}
      onChange={onAssistantChange ?? onChange}
      onSessionChange={onAssistantSessionChange}
      onWorkingChange={onAssistantWorkingChange}
      organizationSlug={organizationSlug}
      projectName={projects.find((project) => project.id === form.projectId)?.name ?? null}
      repositories={repositories.map((repository) => ({
        id: repository.id,
        name: repository.fullName,
        selectable: repository.enabled && !repository.archived,
      }))}
    >
      <AutomationAssistantLayout>{content}</AutomationAssistantLayout>
    </AutomationAssistantProvider>
  );
}

export function WorkspaceAutomationForm(props: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: Record<string, string | undefined>;
  disabled?: boolean;
  knowledgeAvailable?: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  return <WorkspaceAutomationEditor mode="create" {...props} />;
}
