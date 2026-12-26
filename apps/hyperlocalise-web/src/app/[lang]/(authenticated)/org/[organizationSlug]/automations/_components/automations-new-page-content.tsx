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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { apiClient } from "@/lib/api-client-instance";
import {
  workspaceAutomationUndoStackOptions,
  type WorkspaceAutomationFormChange,
} from "@/lib/agents/workspace-automation-undo";
import { useUndoShortcuts } from "@/lib/undo-stack/use-undo-shortcuts";
import { takeAutomationAssistantHandoff } from "@/lib/automation-assistant/handoff";
import { useUndoStack } from "@/lib/undo-stack/use-undo-stack";
import {
  createDefaultWorkspaceAutomationFormState,
  formStateToWorkspaceAutomationPayload,
  mapWorkspaceAutomationApiErrorToFieldErrors,
  validateWorkspaceAutomationFormState,
  workspaceAutomationFormHasChanges,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { PageShell } from "@/components/ui/page-shell";
import { bindAssistantSession } from "./automation-assistant-api";
import { useAssistantUndoSteps } from "@/packages/automations/editing-automations/assistant-undo-steps";
import {
  AutomationShortcutAffordance,
  ShortcutHintAnchor,
} from "@/packages/automations/editing-automations/automation-shortcut-hint";
import { useAutomationPowerShortcuts } from "@/packages/automations/editing-automations/use-automation-power-shortcuts";
import {
  AutomationUndoRedoButtons,
  useAutomationUndoNotice,
} from "@/packages/automations/editing-automations/automation-undo-controls";
import { automationsNewPageContentMessages } from "./automations-new-page-content.messages";
import { slackChannelFieldMessages } from "@/packages/automations/choosing-channels/slack-channel-field.messages";
import { isSlackChannelMissing } from "./slack-channel-select";
import { useAutomationFieldErrors } from "./use-automation-field-errors";
import { WorkspaceAutomationEditor } from "./workspace-automation-form";

export function AutomationsNewPageContent({
  organizationSlug,
  projectId,
  initialForm = createDefaultWorkspaceAutomationFormState(),
  knowledgeAvailable = false,
  assistantEnabled = false,
  startsFromTemplate = false,
}: {
  organizationSlug: string;
  projectId?: string;
  initialForm?: WorkspaceAutomationFormState;
  knowledgeAvailable?: boolean;
  assistantEnabled?: boolean;
  /** A template was asked for by its link, so a request handed over from the list is dropped. */
  startsFromTemplate?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [startForm] = useState(initialForm);
  const [assistantSessionId, setAssistantSessionId] = useState<string | null>(null);
  const [assistantWorking, setAssistantWorking] = useState(false);
  // The request typed on the automations page, taken once so a reload does not send it again. It
  // is taken even when this page drops it, so that it cannot reach a page opened later.
  const [assistantInitialPrompt] = useState(() => {
    const handoff = takeAutomationAssistantHandoff();
    return assistantEnabled && !startsFromTemplate ? handoff : null;
  });
  const history = useUndoStack<
    WorkspaceAutomationFormState | null,
    WorkspaceAutomationFormChange | null
  >(startForm, workspaceAutomationUndoStackOptions);
  const form = history.form ?? startForm;
  const [errors, setErrors] = useAutomationFieldErrors(form);
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
  const hasUnsavedChanges = workspaceAutomationFormHasChanges(form, startForm);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(
    hasUnsavedChanges || assistantWorking,
  );
  const { notifyUndo, notifyRedo } = useAutomationUndoNotice();
  // The notice's action runs after later renders, so it reads the history as it is then.
  const historyRef = useRef(history);
  historyRef.current = history;

  const runRedo = () => {
    const step = historyRef.current.redoStep;
    if (!step) {
      return;
    }
    historyRef.current.redo();
    setErrors({});
    notifyRedo(step, runUndo);
  };
  const performUndo = () => {
    const step = historyRef.current.undoStep;
    if (!step) {
      return;
    }
    historyRef.current.undo();
    setErrors({});
    notifyUndo(step, runRedo);
  };
  const { runUndo, applyAssistantChange, undoConfirmDialog } = useAssistantUndoSteps(
    historyRef,
    performUndo,
  );

  const failure = useFailureNotice();

  const createMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const fieldErrors = validateWorkspaceAutomationFormState(form);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
        throw new Error("validation_failed");
      }

      // Slack is asked once more here, so a missing channel stops the save from any tab.
      if (
        form.slackEnabled &&
        (await isSlackChannelMissing({
          channelId: form.slackChannelId,
          organizationSlug,
          queryClient,
        }))
      ) {
        setErrors({
          slackChannelId: intl.formatMessage(slackChannelFieldMessages.channelNotFound),
        });
        throw new Error("validation_failed");
      }
      // What an earlier save found no longer stands.
      setErrors({});

      const payload = formStateToWorkspaceAutomationPayload(form);
      if (payload.kind === "content_sync") {
        throw new Error("validation_failed");
      }
      const response = await apiClient.api.orgs[":organizationSlug"].automations.$post({
        param: { organizationSlug },
        json: payload,
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        if (body?.error) {
          setErrors(mapWorkspaceAutomationApiErrorToFieldErrors(body.error));
        }
        throw new Error(
          body?.message ?? intl.formatMessage(automationsNewPageContentMessages.createFailed),
        );
      }

      return response.json();
    },
    onSuccess: async (body) => {
      // The assistant's conversation follows the automation to its own page.
      if (assistantSessionId) {
        await bindAssistantSession(organizationSlug, assistantSessionId, body.automation.id).catch(
          () => undefined,
        );
      }
      leaveTo(`${automationsBasePath}/${body.automation.id}`);
    },
    onError: (error) => {
      if (error.message === "validation_failed") {
        return;
      }
      failure.show(intl.formatMessage(automationsNewPageContentMessages.createError), error);
    },
  });

  const { rootRef } = useUndoShortcuts({
    enabled: !createMutation.isPending,
    onUndo: runUndo,
    onRedo: runRedo,
    onSeal: history.seal,
  });
  const createAutomation = () => {
    if (createMutation.isPending) {
      return;
    }
    createMutation.mutate();
  };
  useAutomationPowerShortcuts({
    surface: "automation",
    mode: "create",
    assistant: assistantEnabled,
    enabled: !createMutation.isPending,
    onSave: createAutomation,
    onPrimary: createAutomation,
  });

  const actions = (
    <>
      <AutomationShortcutAffordance />
      <AutomationUndoRedoButtons
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        undoStep={history.undoStep}
        redoStep={history.redoStep}
        disabled={createMutation.isPending}
        onUndo={runUndo}
        onRedo={runRedo}
      />
      <Button variant="outline" render={<OrgNavLink href={automationsBasePath} />}>
        <FormattedMessage {...automationsNewPageContentMessages.cancel} />
      </Button>
      <ShortcutHintAnchor shortcut="primary">
        <Button
          onClick={createAutomation}
          pending={createMutation.isPending}
          pendingLabel={<FormattedMessage {...automationsNewPageContentMessages.creating} />}
        >
          <FormattedMessage {...automationsNewPageContentMessages.createAutomation} />
        </Button>
      </ShortcutHintAnchor>
    </>
  );

  return (
    <PageShell
      ref={rootRef}
      // With the assistant offered the page is two panes that fill the app's content area.
      layout={assistantEnabled ? "panes" : "column"}
      data-undo-root="automation"
      data-testid="page-automation-new"
    >
      <PageHeaderTitle visibility="shell">
        <FormattedMessage {...automationsNewPageContentMessages.createAutomation} />
      </PageHeaderTitle>
      <WorkspaceAutomationEditor
        mode="create"
        organizationSlug={organizationSlug}
        form={form}
        errors={errors}
        knowledgeAvailable={knowledgeAvailable}
        assistantEnabled={assistantEnabled}
        assistantHasUnsavedChanges={hasUnsavedChanges}
        assistantInitialPrompt={assistantInitialPrompt}
        onAssistantChange={applyAssistantChange}
        onAssistantSessionChange={setAssistantSessionId}
        onAssistantWorkingChange={setAssistantWorking}
        onChange={history.change}
        actions={actions}
        actionsFailure={failure.notice}
      />
      {leaveGuardDialog}
      {undoConfirmDialog}
    </PageShell>
  );
}
