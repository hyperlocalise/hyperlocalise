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
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { useAppShellSidebar } from "@/components/app-shell/store/use-app-shell-sidebar";
import { ApiResponseError } from "@/lib/api-error";
import {
  fromVisualWorkflowV3Definition,
  toVisualWorkflowV3Definition,
} from "@/lib/visual-workflows/schema/serializers";
import {
  EMPTY_VISUAL_WORKFLOW_TEST_SETUP,
  type VisualWorkflowTestSetup,
} from "@/lib/visual-workflows/editor/visual-workflow-test-data";
import type { VisualWorkflowV3Definition } from "@/lib/visual-workflows/schema/types";
import type { VisualWorkflowRecord } from "@/lib/visual-workflows/visual-workflow-types";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { VisualWorkflowDeleteDialog } from "./visual-workflow-delete-dialog";
import {
  publishWorkflowVersion,
  createVisualWorkflowsApi,
  type VisualWorkflowsApi,
} from "./visual-workflows-api";
import { useVisualWorkflowResourceNames } from "./visual-workflow-editor/visual-workflow-resource-options";
import { VisualWorkflowEditor } from "./visual-workflow-editor/visual-workflow-editor";
import { visualWorkflowEditorMessages } from "./visual-workflow-editor/visual-workflow-editor.messages";
import { editingWorkflowsMessages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { visualWorkflowsPageMessages } from "./visual-workflows-page.messages";

const visualWorkflowsApi = createVisualWorkflowsApi();

export function VisualWorkflowEditorPageContent({
  assistantEnabled = false,
  organizationSlug,
  projectName = null,
  workflow,
  testSetup = EMPTY_VISUAL_WORKFLOW_TEST_SETUP,
  runId,
  visualWorkflowsApi: injectedApi = visualWorkflowsApi,
}: {
  /** Whether the person may use the automation assistant on this workflow. */
  assistantEnabled?: boolean;
  organizationSlug: string;
  /** Name of the project the workflow belongs to, for the assistant. */
  projectName?: string | null;
  workflow: VisualWorkflowRecord;
  /** The test data and test run choices saved with the draft. */
  testSetup?: VisualWorkflowTestSetup;
  /** The run a link asks for. */
  runId?: string;
  visualWorkflowsApi?: VisualWorkflowsApi;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const router = useRouter();
  const queryClient = useQueryClient();
  const resourceNames = useVisualWorkflowResourceNames(organizationSlug);
  const revision = useRef(workflow.revision);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // The breadcrumb shows the name as last saved, so a rename appears there once it is saved.
  const [savedName, setSavedName] = useState(workflow.name);
  const workflowTitle = savedName.trim();
  useAppShellBreadcrumbAppend({
    id: "visual-workflow-detail",
    label: workflowTitle || undefined,
    title: workflowTitle || undefined,
  });
  useAppShellSidebar({ forceCollapsed: true });
  const editorState = fromVisualWorkflowV3Definition({
    ...workflow.definition,
    name: workflow.name,
  });
  // The workflow as the editor writes it, so that an untouched graph compares as saved.
  const [savedDefinition, setSavedDefinition] = useState(() =>
    toVisualWorkflowV3Definition(editorState),
  );
  const [savedTestSetup, setSavedTestSetup] = useState(testSetup);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(hasUnsavedChanges);

  const persistMutation = useMutation({
    mutationFn: (input: {
      definition: VisualWorkflowV3Definition;
      testSetup?: VisualWorkflowTestSetup;
      status?: VisualWorkflowRecord["status"];
    }) =>
      injectedApi
        .updateVisualWorkflow(organizationSlug, workflow.id, {
          expectedRevision: revision.current,
          name: input.definition.name,
          definition: input.definition,
          ...(input.testSetup ? { testSetup: input.testSetup } : {}),
          ...(input.status ? { status: input.status } : {}),
        })
        .then((record) => {
          revision.current = record.revision;
          setSavedName(record.name);
          setSavedDefinition(input.definition);
          if (input.testSetup) setSavedTestSetup(input.testSetup);
          void queryClient.invalidateQueries({ queryKey: ["visual-workflows", organizationSlug] });
          return record;
        }),
  });

  /** Says what was not done and why, from the error code the API answered with. */
  const showFailure = (title: MessageDescriptor, error: unknown) => {
    const code = error instanceof ApiResponseError ? error.code : null;
    if (code === "version_conflict") {
      failure.show(
        intl.formatMessage(title),
        intl.formatMessage(visualWorkflowEditorMessages.statusConflict),
        {
          label: <FormattedMessage {...visualWorkflowEditorMessages.statusReload} />,
          onClick: () => window.location.reload(),
        },
      );
      return;
    }
    failure.show(
      intl.formatMessage(title),
      code === "invalid_graph"
        ? intl.formatMessage(visualWorkflowEditorMessages.statusInvalidGraph)
        : code === "invalid_active_trigger"
          ? intl.formatMessage(visualWorkflowEditorMessages.statusInvalidTrigger)
          : error,
    );
  };

  const saveMutation = {
    ...persistMutation,
    mutate: (definition: VisualWorkflowV3Definition, testSetup: VisualWorkflowTestSetup) => {
      persistMutation.mutate(
        { definition, testSetup },
        {
          onSuccess: () => {
            done.show(intl.formatMessage(doneMarkMessages.saved), "save");
          },
          onError: (error) => {
            showFailure(visualWorkflowEditorMessages.saveFailed, error);
          },
        },
      );
    },
    mutateAsync: persistMutation.mutateAsync,
    isPending: persistMutation.isPending,
  };

  const deleteMutation = useMutation({
    mutationFn: () => injectedApi.deleteVisualWorkflow(organizationSlug, workflow.id),
    onSuccess: () => {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
      toast.success(<FormattedMessage {...visualWorkflowsPageMessages.deleteSuccess} />);
      // The workflow is gone, so its unsaved changes are not asked about.
      leaveTo(`/org/${organizationSlug}/automations?type=workflow`);
    },
  });

  const [statusChanging, setStatusChanging] = useState(false);
  const handleStatusChange = async (active: boolean, definition: VisualWorkflowV3Definition) => {
    failure.clear();
    setStatusChanging(true);
    try {
      if (active) {
        // Publishing goes live with the graph on screen, so it is saved first.
        await persistMutation.mutateAsync({ definition });
        const published = await publishWorkflowVersion(
          organizationSlug,
          workflow.id,
          revision.current,
        );
        revision.current = published.revision;
      } else {
        // Pausing changes only the status; unsaved edits stay unsaved.
        const paused = await injectedApi.updateVisualWorkflow(organizationSlug, workflow.id, {
          expectedRevision: revision.current,
          status: "paused",
        });
        revision.current = paused.revision;
      }
      void queryClient.invalidateQueries({ queryKey: ["visual-workflows", organizationSlug] });
      router.refresh();
      done.show(
        intl.formatMessage(
          active ? editingWorkflowsMessages.activeLabel : editingWorkflowsMessages.pausedLabel,
        ),
        "status",
      );
    } catch (error) {
      showFailure(
        active
          ? visualWorkflowEditorMessages.publishFailed
          : visualWorkflowEditorMessages.pauseFailed,
        error,
      );
    } finally {
      setStatusChanging(false);
    }
  };

  // A live workflow runs its published version, so saving it publishes the changes too.
  // While it is off, Save keeps a draft and the switch is what makes it live.
  const handleSave = async (
    definition: VisualWorkflowV3Definition,
    nextTestSetup: VisualWorkflowTestSetup,
  ) => {
    failure.clear();
    if (workflow.status !== "active") {
      saveMutation.mutate(definition, nextTestSetup);
      return;
    }
    setStatusChanging(true);
    try {
      try {
        await persistMutation.mutateAsync({ definition, testSetup: nextTestSetup });
      } catch (error) {
        showFailure(visualWorkflowEditorMessages.saveFailed, error);
        return;
      }
      try {
        const published = await publishWorkflowVersion(
          organizationSlug,
          workflow.id,
          revision.current,
        );
        revision.current = published.revision;
      } catch (error) {
        showFailure(visualWorkflowEditorMessages.publishFailed, error);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["visual-workflows", organizationSlug] });
      router.refresh();
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    } finally {
      setStatusChanging(false);
    }
  };

  return (
    <div
      data-testid="page-visual-workflow-editor"
      className="-mx-4 -my-4 flex h-[var(--app-shell-content-height)] min-h-0 flex-col overflow-hidden bg-background sm:-mx-6 lg:-mx-8"
    >
      <VisualWorkflowEditor
        initialName={editorState.name}
        initialNodes={editorState.nodes}
        initialEdges={editorState.edges}
        initialTestSetup={testSetup}
        initialRunId={runId}
        onSave={handleSave}
        actionsFailure={failure.notice}
        isSaving={saveMutation.isPending || statusChanging}
        savedLabel={done.labelAt("save")}
        statusMark={done.markAt("status")}
        savedDefinition={savedDefinition}
        savedTestSetup={savedTestSetup}
        onUnsavedChangesChange={setHasUnsavedChanges}
        organizationSlug={organizationSlug}
        visualWorkflowId={workflow.id}
        visualWorkflowsApi={injectedApi}
        assistantEnabled={assistantEnabled}
        projectName={projectName}
        projectNames={resourceNames.projectNames}
        memberNames={resourceNames.memberNames}
        languageGroupNames={resourceNames.languageGroupNames}
        workflowStatus={workflow.status}
        onStatusChange={handleStatusChange}
        statusUpdating={saveMutation.isPending || statusChanging}
        onDelete={() => {
          if (saveMutation.isPending || deleteMutation.isPending) {
            return;
          }
          setDeleteDialogOpen(true);
        }}
        isDeleting={deleteMutation.isPending}
      />
      <VisualWorkflowDeleteDialog
        open={deleteDialogOpen}
        workflowName={workflow.name}
        isDeleting={deleteMutation.isPending}
        failed={deleteMutation.isError}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) {
            deleteMutation.reset();
          }
        }}
        onConfirm={() => {
          if (saveMutation.isPending) {
            return;
          }
          deleteMutation.mutate();
        }}
      />
      {leaveGuardDialog}
    </div>
  );
}
