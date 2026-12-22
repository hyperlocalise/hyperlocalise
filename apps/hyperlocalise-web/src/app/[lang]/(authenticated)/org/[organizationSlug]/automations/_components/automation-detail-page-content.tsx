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
import Link from "next/link";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import {
  ArrowCounterClockwiseIcon,
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  DotsThreeIcon,
  FloppyDiskIcon,
  PlayIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseWorkspaceAutomationEditorTab } from "@/lib/navigation/workspace-automation-editor-tab";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import {
  describeWorkspaceAutomationDiscard,
  describeWorkspaceAutomationReload,
  workspaceAutomationUndoStackOptions,
  type WorkspaceAutomationFormChange,
} from "@/lib/agents/workspace-automation-undo";
import { buildWorkspaceAutomationWebChatHref } from "@/lib/agents/workspace-automation-web-chat-url";
import {
  createWorkspaceAutomationFormStateFromRecord,
  formStateToWorkspaceAutomationPayload,
  mapWorkspaceAutomationApiErrorToFieldErrors,
  validateWorkspaceAutomationFormState,
  workspaceAutomationFormHasChanges,
  workspaceAutomationFormSupportsOnDemandRun,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useUndoShortcuts } from "@/lib/undo-stack/use-undo-shortcuts";
import { useUndoStack } from "@/lib/undo-stack/use-undo-stack";
import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { WorkspacePageShell } from "../../_components/workspace-resource-shared";
import { automationDetailPageContentMessages } from "./automation-detail-page-content.messages";
import { AUTOMATION_ASSISTANT_PAGE_CLASS } from "./automation-assistant-panel";
import { useAssistantUndoSteps } from "./automation-assistant-undo-steps";
import {
  AutomationShortcutAffordance,
  AutomationShortcutRevealProvider,
  ShortcutHintAnchor,
} from "./automation-shortcut-hint";
import { AutomationShortcutsDialog } from "./automation-shortcuts-dialog";
import { automationShortcutsMessages } from "./automation-shortcuts.messages";
import { useAutomationPowerShortcuts } from "./use-automation-power-shortcuts";
import { useAutomationUndoNotice, useShortcutLabels } from "./automation-undo-controls";
import { automationUndoMessages } from "./automation-undo.messages";
import { isSlackChannelMissing } from "./slack-channel-select";
import { useAutomationFieldErrors } from "./use-automation-field-errors";
import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";
import { WebChatUrlCopyField } from "./web-chat-url-copy-field";
import { WorkspaceAutomationEditor } from "./workspace-automation-form";

export const AUTOMATION_SOURCE_FILES_PAGE_SIZE = 50;
const SOURCE_FILE_SEARCH_DEBOUNCE_MS = 300;

function useDebouncedValue<T>(value: T, delayMs: number) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delayMs);
    return () => window.clearTimeout(timeout);
  }, [delayMs, value]);

  return debouncedValue;
}

function uniqueSourceFilesByPath(files: ReadonlyArray<{ sourcePath: string }>) {
  return Array.from(new Map(files.map((file) => [file.sourcePath, file])).values());
}

export function AutomationDetailPageContent({
  assistantEnabled = false,
  organizationSlug,
  projectId,
  automationId,
  knowledgeAvailable = false,
}: {
  /** Offers the automation assistant beside the form. */
  assistantEnabled?: boolean;
  organizationSlug: string;
  projectId?: string;
  automationId: string;
  knowledgeAvailable?: boolean;
}) {
  const intl = useIntl();
  const searchParams = useSearchParams();
  const initialEditorTab = parseWorkspaceAutomationEditorTab(searchParams.get("tab")) ?? undefined;
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });

  const automationQuery = useQuery({
    queryKey: ["workspace-automation", organizationSlug, automationId],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].$get({
        param: { organizationSlug, automationId },
        query: {},
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, "Failed to load automation");
      }
      return response.json();
    },
    retry: (failureCount, error) =>
      !(error instanceof ApiResponseError && (error.status === 403 || error.status === 404)) &&
      failureCount < 2,
  });

  const automation = automationQuery.data?.automation;
  const recentRuns = automationQuery.data?.recentRuns ?? [];
  const automationTitle = automation?.name.trim();

  useAppShellBreadcrumbAppend({
    id: "automation-detail",
    label: automationTitle,
    title: automationTitle,
    isLoading: automationQuery.isLoading && !automationTitle,
  });
  const history = useUndoStack<
    WorkspaceAutomationFormState | null,
    WorkspaceAutomationFormChange | null
  >(null, workspaceAutomationUndoStackOptions);
  const form = history.form;
  const [errors, setErrors] = useAutomationFieldErrors(form);
  const { notifyUndo, notifyRedo } = useAutomationUndoNotice();
  // The notice's action runs after later renders, so it reads the history as it is then.
  const historyRef = useRef(history);
  historyRef.current = history;
  // The saved configuration the form was last brought in line with, and the automation it was.
  const previousSavedRef = useRef<{
    automationId: string;
    saved: WorkspaceAutomationFormState;
  } | null>(null);
  // What the latest save stored, so its own refetch is not taken for a change made elsewhere.
  const submittedFormRef = useRef<WorkspaceAutomationFormState | null>(null);
  // The version the form's edits are made on. It moves on with a save, before the refetch does.
  const formVersionRef = useRef(0);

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
  const [assistantWorking, setAssistantWorking] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [runPromptOpen, setRunPromptOpen] = useState(false);
  const [sourceFileDialogOpen, setSourceFileDialogOpen] = useState(false);
  const [selectedSourcePaths, setSelectedSourcePaths] = useState<string[]>([]);
  const [sourceFileSearch, setSourceFileSearch] = useState("");
  const writeLockRef = useRef<"save" | "delete" | null>(null);
  const debouncedSourceFileSearch = useDebouncedValue(
    sourceFileSearch.trim(),
    SOURCE_FILE_SEARCH_DEBOUNCE_MS,
  );

  const sourceFilesQuery = useInfiniteQuery({
    queryKey: [
      "automation-source-files",
      organizationSlug,
      automation?.projectId,
      debouncedSourceFileSearch,
    ],
    enabled: sourceFileDialogOpen && Boolean(automation?.projectId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const projectId = automation?.projectId;
      if (!projectId) {
        return [];
      }
      try {
        const body = await goSvcClient.project.files(organizationSlug, projectId, {
          limit: AUTOMATION_SOURCE_FILES_PAGE_SIZE,
          offset: pageParam,
          origin: "repository",
          ...(debouncedSourceFileSearch ? { search: debouncedSourceFileSearch } : {}),
        });
        return uniqueSourceFilesByPath(
          body.files.map((file) => ({ sourcePath: file.sourcePath })),
        ).toSorted((left, right) => left.sourcePath.localeCompare(right.sourcePath));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, "Failed to load source files"), { cause: error });
      }
    },
    getNextPageParam: (lastPage, pages) => {
      if (lastPage.length < AUTOMATION_SOURCE_FILES_PAGE_SIZE) {
        return undefined;
      }
      return pages.reduce((sum, page) => sum + page.length, 0);
    },
  });

  const visibleSourceFiles = useMemo(
    () => uniqueSourceFilesByPath(sourceFilesQuery.data?.pages.flat() ?? []),
    [sourceFilesQuery.data?.pages],
  );

  // Brings the form in line with the record when the saved configuration itself changes. A run
  // changes only the record's last-run fields, which the form does not hold, so edits survive it.
  const syncFormWithRecord = useEffectEvent((record: NonNullable<typeof automation>) => {
    const saved = createWorkspaceAutomationFormStateFromRecord(record);
    const previous = previousSavedRef.current;
    previousSavedRef.current = { automationId, saved };
    formVersionRef.current = Math.max(formVersionRef.current, record.configVersion);
    if (!previous || previous.automationId !== automationId) {
      history.reset(saved);
      return;
    }
    if (!workspaceAutomationFormHasChanges(previous.saved, saved)) {
      return;
    }
    const submitted = submittedFormRef.current;
    if (submitted && !workspaceAutomationFormHasChanges(submitted, saved)) {
      // This page's own save came back; edits made while it was on its way are kept.
      submittedFormRef.current = null;
      return;
    }
    const current = history.form;
    // With nothing unsaved the form simply follows the record, and no step is made.
    if (!current || !workspaceAutomationFormHasChanges(current, previous.saved)) {
      history.replace(saved);
      return;
    }
    // Someone else saved over unsaved edits; the edits are one undo away.
    history.change(saved, {
      origin: "system",
      description: describeWorkspaceAutomationReload(current, saved),
    });
  });
  useEffect(() => {
    if (automation) {
      syncFormWithRecord(automation);
    }
  }, [automation]);
  useEffect(
    () => () => {
      // Another automation's page starts with an empty history.
      previousSavedRef.current = null;
      submittedFormRef.current = null;
      formVersionRef.current = 0;
      historyRef.current.reset(null);
    },
    [automationId],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form) {
        throw new Error("missing_form");
      }
      if (writeLockRef.current === "delete") {
        throw new Error("delete_in_progress");
      }
      writeLockRef.current = "save";

      try {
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
            slackChannelId: intl.formatMessage(workspaceAutomationFormMessages.channelNotFound),
          });
          throw new Error("validation_failed");
        }
        // What an earlier save found no longer stands.
        setErrors({});

        const payload = formStateToWorkspaceAutomationPayload(form);
        const response = await apiClient.api.orgs[":organizationSlug"].automations[
          ":automationId"
        ].$patch({
          param: { organizationSlug, automationId },
          json: { ...payload, expectedConfigVersion: formVersionRef.current },
        });

        if (response.status !== 200) {
          const body = await response.json();
          if ("error" in body && body.error === "version_conflict") {
            throw new Error("version_conflict");
          }
          if ("error" in body && typeof body.error === "string") {
            setErrors(mapWorkspaceAutomationApiErrorToFieldErrors(body.error));
          }
          throw new Error("Failed to update automation");
        }

        return response.json();
      } finally {
        if (writeLockRef.current === "save") {
          writeLockRef.current = null;
        }
      }
    },
    onSuccess: (saved) => {
      // The server trims and fills in fields, so the record it returns is what the refetch brings.
      submittedFormRef.current = createWorkspaceAutomationFormStateFromRecord(saved.automation);
      formVersionRef.current = saved.automation.configVersion;
      toast.success(intl.formatMessage(automationDetailPageContentMessages.updateSuccess));
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automations", organizationSlug],
      });
    },
    onError: async (error) => {
      if (error.message === "validation_failed" || error.message === "delete_in_progress") {
        return;
      }
      if (error.message === "version_conflict") {
        // Brings the other person's version into the form, with this person's edits one undo away.
        const latest = await automationQuery.refetch();
        if (!latest.isError) {
          toast.error(intl.formatMessage(automationDetailPageContentMessages.updateConflictTitle), {
            description: intl.formatMessage(
              automationDetailPageContentMessages.updateConflictDescription,
            ),
            action: { label: intl.formatMessage(automationUndoMessages.undo), onClick: runUndo },
          });
          return;
        }
      }
      toast.error(intl.formatMessage(automationDetailPageContentMessages.updateError));
    },
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].runs.$post({
        param: { organizationSlug, automationId },
        json: {
          idempotencyKey: `manual:${automationId}:${Date.now()}`,
        },
      });
      if (!response.ok) {
        throw new Error("Failed to queue automation run");
      }
      return response.json();
    },
    onSuccess: () => {
      toast.success(intl.formatMessage(automationDetailPageContentMessages.runQueued));
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
    },
    onError: () => {
      toast.error(intl.formatMessage(automationDetailPageContentMessages.runError));
    },
  });

  const sourceFileRunMutation = useMutation({
    mutationFn: async (sourcePaths: string[]) => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[":automationId"][
        "source-files"
      ].$post({
        param: { organizationSlug, automationId },
        json: { sourcePaths },
      });
      if (response.status !== 202) {
        throw await readApiResponseError(response, "Failed to run automation for source files");
      }
      return response.json();
    },
    onSuccess: ({ selectedCount, queuedCount }) => {
      toast.success(
        intl.formatMessage(automationDetailPageContentMessages.sourceFilesQueued, {
          count: selectedCount,
          queued: queuedCount,
        }),
      );
      setSourceFileDialogOpen(false);
      setSelectedSourcePaths([]);
      setSourceFileSearch("");
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
    },
    onError: () => {
      toast.error(intl.formatMessage(automationDetailPageContentMessages.sourceFilesRunError));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (writeLockRef.current === "save") {
        throw new Error("save_in_progress");
      }
      writeLockRef.current = "delete";
      try {
        const response = await apiClient.api.orgs[":organizationSlug"].automations[
          ":automationId"
        ].$delete({
          param: { organizationSlug, automationId },
        });
        if (!response.ok) {
          throw new Error("Failed to delete automation");
        }
      } finally {
        if (writeLockRef.current === "delete") {
          writeLockRef.current = null;
        }
      }
    },
    onSuccess: () => {
      toast.success(intl.formatMessage(automationDetailPageContentMessages.deleteSuccess));
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automations", organizationSlug],
      });
      setDeleteDialogOpen(false);
      leaveTo(automationsBasePath);
    },
    onError: (error) => {
      if (error.message === "save_in_progress") {
        return;
      }
      toast.error(intl.formatMessage(automationDetailPageContentMessages.deleteError));
    },
  });

  // Read before the loading return, because a hook cannot come after it.
  const hasUnsavedChanges =
    form !== null &&
    automation !== undefined &&
    automation !== null &&
    workspaceAutomationFormHasChanges(
      form,
      createWorkspaceAutomationFormStateFromRecord(automation),
    );
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(
    hasUnsavedChanges || assistantWorking,
  );
  const { rootRef } = useUndoShortcuts({
    enabled: !(saveMutation.isPending || deleteMutation.isPending),
    onUndo: runUndo,
    onRedo: runRedo,
    onSeal: history.seal,
  });
  const requestSaveRef = useRef<() => void>(() => undefined);
  const requestRunRef = useRef<(() => void) | null>(null);
  const { shortcutsOpen, setShortcutsOpen } = useAutomationPowerShortcuts({
    enabled: Boolean(form) && !(saveMutation.isPending || deleteMutation.isPending),
    onSave: () => requestSaveRef.current(),
    onPrimary: () => requestRunRef.current?.(),
  });
  const { undoText, redoText } = useShortcutLabels();

  if (automationQuery.isError && !automation) {
    const notFound =
      automationQuery.error instanceof ApiResponseError &&
      (automationQuery.error.status === 403 || automationQuery.error.status === 404);
    return (
      <WorkspacePageShell>
        <div className="grid justify-items-start gap-3">
          <p className="text-sm text-muted-foreground">
            <FormattedMessage
              {...(notFound
                ? automationDetailPageContentMessages.loadFailedNotFound
                : automationDetailPageContentMessages.loadFailed)}
            />
          </p>
          <div className="flex gap-2">
            {notFound ? null : (
              <Button
                variant="outline"
                disabled={automationQuery.isFetching}
                onClick={() => void automationQuery.refetch()}
              >
                <FormattedMessage {...automationDetailPageContentMessages.retryLoad} />
              </Button>
            )}
            <Button
              variant="ghost"
              nativeButton={false}
              render={<OrgNavLink href={automationsBasePath} />}
            >
              <FormattedMessage {...automationDetailPageContentMessages.backToAutomations} />
            </Button>
          </div>
        </div>
      </WorkspacePageShell>
    );
  }

  if (automationQuery.isLoading || !form || !automation) {
    return (
      <WorkspacePageShell>
        <p className="text-sm text-muted-foreground">
          <FormattedMessage {...automationDetailPageContentMessages.loading} />
        </p>
      </WorkspacePageShell>
    );
  }

  const savedForm = createWorkspaceAutomationFormStateFromRecord(automation);
  const hasChanges = workspaceAutomationFormHasChanges(form, savedForm);
  const isContentSync = form.kind === "content_sync";
  const showRunButton =
    isContentSync ||
    (workspaceAutomationFormSupportsOnDemandRun(form.triggerMode) &&
      workspaceAutomationFormSupportsOnDemandRun(savedForm.triggerMode));
  const showSourceFileRunButton =
    form.triggerMode === "source_upload" && savedForm.triggerMode === "source_upload";
  const saveInFlight = saveMutation.isPending;
  const deleteInFlight = deleteMutation.isPending;
  const writeInFlight = saveInFlight || deleteInFlight;

  const discardChanges = () => {
    history.change(savedForm, { description: describeWorkspaceAutomationDiscard(form, savedForm) });
    setErrors({});
  };

  const startRun = () => {
    if (showSourceFileRunButton) {
      setSourceFileDialogOpen(true);
      return;
    }
    runMutation.mutate();
  };

  const canRun =
    (showRunButton || showSourceFileRunButton) &&
    !runMutation.isPending &&
    !sourceFileRunMutation.isPending &&
    !writeInFlight &&
    automation.status === "active";

  const requestRun = () => {
    if (!canRun) {
      return;
    }
    if (hasChanges) {
      setRunPromptOpen(true);
      return;
    }
    startRun();
  };

  const requestSave = () => {
    if (deleteInFlight || !hasChanges) {
      return;
    }
    saveMutation.mutate();
  };
  requestSaveRef.current = requestSave;
  requestRunRef.current = canRun ? requestRun : null;

  // Loose, not in a row of their own, so the editor's action row can wrap them on a narrow screen.
  const editorActions = (
    <>
      <AutomationShortcutAffordance onOpen={() => setShortcutsOpen(true)} />
      {form.triggerMode === "web_chat" ? (
        <>
          <div className="hidden min-w-0 max-w-xs md:block">
            <WebChatUrlCopyField automationId={automationId} organizationSlug={organizationSlug} />
          </div>
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <Link
                href={buildWorkspaceAutomationWebChatHref({
                  organizationSlug,
                  automationId,
                  locale: intl.locale,
                })}
                target="_blank"
                rel="noreferrer"
              />
            }
            disabled={automation.status !== "active"}
          >
            <FormattedMessage {...automationDetailPageContentMessages.openChat} />
          </Button>
        </>
      ) : showRunButton || showSourceFileRunButton ? (
        <ShortcutHintAnchor shortcut="primary">
          <Button
            variant="outline"
            onClick={requestRun}
            disabled={
              runMutation.isPending ||
              sourceFileRunMutation.isPending ||
              writeInFlight ||
              automation.status !== "active"
            }
          >
            {runMutation.isPending || sourceFileRunMutation.isPending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            <FormattedMessage {...automationDetailPageContentMessages.runNow} />
          </Button>
        </ShortcutHintAnchor>
      ) : null}
      <ShortcutHintAnchor shortcut="save">
        <Button onClick={requestSave} disabled={writeInFlight || !hasChanges}>
          {saveInFlight ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <FloppyDiskIcon data-icon="inline-start" />
          )}
          {saveInFlight ? (
            <FormattedMessage {...automationDetailPageContentMessages.saving} />
          ) : (
            <FormattedMessage {...automationDetailPageContentMessages.saveChanges} />
          )}
        </Button>
      </ShortcutHintAnchor>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={intl.formatMessage(automationDetailPageContentMessages.moreActions)}
              disabled={writeInFlight}
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem
            disabled={writeInFlight || !hasChanges}
            onClick={() => setDiscardDialogOpen(true)}
          >
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...automationDetailPageContentMessages.discardChanges} />
          </DropdownMenuItem>
          <DropdownMenuItem disabled={writeInFlight || !history.canUndo} onClick={runUndo}>
            <ArrowUUpLeftIcon />
            <FormattedMessage {...automationUndoMessages.undo} />
            <DropdownMenuShortcut>{undoText}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={writeInFlight || !history.canRedo} onClick={runRedo}>
            <ArrowUUpRightIcon />
            <FormattedMessage {...automationUndoMessages.redo} />
            <DropdownMenuShortcut>{redoText}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>
            <FormattedMessage {...automationShortcutsMessages.openShortcuts} />
            <DropdownMenuShortcut>?</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={writeInFlight}
            onClick={() => {
              if (writeInFlight) {
                return;
              }
              setDeleteDialogOpen(true);
            }}
          >
            <TrashIcon />
            <FormattedMessage {...automationDetailPageContentMessages.deleteAutomation} />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <AutomationShortcutRevealProvider>
      <WorkspacePageShell
        ref={rootRef}
        // With the assistant offered the page is two panes that fill the app's content area.
        className={assistantEnabled ? AUTOMATION_ASSISTANT_PAGE_CLASS : "max-w-5xl"}
        data-undo-root="automation"
        data-testid="page-automation"
      >
        <WorkspaceAutomationEditor
          mode="detail"
          organizationSlug={organizationSlug}
          automationId={automationId}
          authorUserId={automation.authorUserId}
          authorName={automation.authorName}
          form={form}
          errors={errors}
          knowledgeAvailable={knowledgeAvailable}
          assistantEnabled={assistantEnabled}
          assistantHasUnsavedChanges={hasChanges}
          footer={
            <div className="pt-4">
              <Button
                variant="outline"
                nativeButton={false}
                render={<OrgNavLink href={automationsBasePath} />}
              >
                <FormattedMessage {...automationDetailPageContentMessages.backToAutomations} />
              </Button>
            </div>
          }
          onAssistantChange={applyAssistantChange}
          onAssistantWorkingChange={setAssistantWorking}
          onChange={history.change}
          runHistory={recentRuns}
          runHistoryRefreshing={automationQuery.isFetching && !automationQuery.isLoading}
          onRefreshRunHistory={() => {
            void automationQuery.refetch();
          }}
          initialEditorTab={initialEditorTab}
          actions={editorActions}
        />

        <Dialog
          open={sourceFileDialogOpen}
          onOpenChange={(open) => {
            if (sourceFileRunMutation.isPending) {
              return;
            }
            setSourceFileDialogOpen(open);
            if (!open) {
              setSelectedSourcePaths([]);
              setSourceFileSearch("");
            }
          }}
        >
          <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...automationDetailPageContentMessages.selectSourceFilesTitle} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage
                  {...automationDetailPageContentMessages.selectSourceFilesDescription}
                />
              </DialogDescription>
            </DialogHeader>
            <Input
              value={sourceFileSearch}
              onChange={(event) => setSourceFileSearch(event.target.value)}
              placeholder={intl.formatMessage(
                automationDetailPageContentMessages.searchSourceFilesPlaceholder,
              )}
              aria-label={intl.formatMessage(
                automationDetailPageContentMessages.searchSourceFilesLabel,
              )}
            />
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border">
              {sourceFilesQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground">
                  <Spinner />
                  <FormattedMessage {...automationDetailPageContentMessages.loadingSourceFiles} />
                </div>
              ) : sourceFilesQuery.isError ? (
                <p className="p-6 text-center text-sm text-destructive">
                  <FormattedMessage {...automationDetailPageContentMessages.loadSourceFilesError} />
                </p>
              ) : visibleSourceFiles.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  <FormattedMessage {...automationDetailPageContentMessages.noSourceFiles} />
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {visibleSourceFiles.map((file) => {
                    const checked = selectedSourcePaths.includes(file.sourcePath);
                    return (
                      <label
                        key={file.sourcePath}
                        className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-muted/50"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(nextChecked) => {
                            setSelectedSourcePaths((current) =>
                              nextChecked
                                ? [...current, file.sourcePath]
                                : current.filter((sourcePath) => sourcePath !== file.sourcePath),
                            );
                          }}
                        />
                        <span className="min-w-0 truncate font-mono text-xs">
                          {file.sourcePath}
                        </span>
                      </label>
                    );
                  })}
                  {sourceFilesQuery.hasNextPage ? (
                    <div className="p-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full"
                        disabled={sourceFilesQuery.isFetchingNextPage}
                        onClick={() => {
                          void sourceFilesQuery.fetchNextPage();
                        }}
                      >
                        {sourceFilesQuery.isFetchingNextPage ? (
                          <>
                            <Spinner data-icon="inline-start" />
                            <FormattedMessage
                              {...automationDetailPageContentMessages.loadingMoreSourceFiles}
                            />
                          </>
                        ) : (
                          <FormattedMessage
                            {...automationDetailPageContentMessages.loadMoreSourceFiles}
                          />
                        )}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setSourceFileDialogOpen(false)}
                disabled={sourceFileRunMutation.isPending}
              >
                <FormattedMessage
                  {...automationDetailPageContentMessages.cancelSourceFileSelection}
                />
              </Button>
              <Button
                onClick={() => sourceFileRunMutation.mutate(selectedSourcePaths)}
                disabled={selectedSourcePaths.length === 0 || sourceFileRunMutation.isPending}
              >
                {sourceFileRunMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                <FormattedMessage
                  {...automationDetailPageContentMessages.runSelectedSourceFiles}
                  values={{ count: selectedSourcePaths.length }}
                />
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={deleteDialogOpen}
          onOpenChange={(open) => {
            if (deleteInFlight) {
              return;
            }
            if (open && saveInFlight) {
              return;
            }
            setDeleteDialogOpen(open);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <FormattedMessage {...automationDetailPageContentMessages.deleteTitle} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                {intl.formatMessage(automationDetailPageContentMessages.deleteDescription, {
                  automationName: automation.name,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteInFlight}>
                <FormattedMessage {...automationDetailPageContentMessages.deleteCancel} />
              </AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={writeInFlight}
                onClick={() => {
                  if (saveInFlight) {
                    return;
                  }
                  deleteMutation.mutate();
                }}
              >
                {deleteInFlight ? <Spinner /> : <TrashIcon />}
                {deleteInFlight ? (
                  <FormattedMessage {...automationDetailPageContentMessages.deleting} />
                ) : (
                  <FormattedMessage {...automationDetailPageContentMessages.deleteConfirm} />
                )}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={runPromptOpen} onOpenChange={setRunPromptOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <FormattedMessage {...automationDetailPageContentMessages.runUnsavedTitle} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                <FormattedMessage {...automationDetailPageContentMessages.runUnsavedDescription} />
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <FormattedMessage {...automationDetailPageContentMessages.runUnsavedCancel} />
              </AlertDialogCancel>
              <Button
                variant="destructive"
                onClick={() => {
                  setRunPromptOpen(false);
                  discardChanges();
                  startRun();
                }}
              >
                <PlayIcon data-icon="inline-start" />
                <FormattedMessage {...automationDetailPageContentMessages.discardAndRun} />
              </Button>
              <Button
                onClick={() => {
                  setRunPromptOpen(false);
                  // The run is queued only once the save has gone through.
                  saveMutation.mutate(undefined, { onSuccess: startRun });
                }}
              >
                <PlayIcon data-icon="inline-start" />
                <FormattedMessage {...automationDetailPageContentMessages.saveAndRun} />
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <FormattedMessage {...automationDetailPageContentMessages.discardTitle} />
              </AlertDialogTitle>
              <AlertDialogDescription>
                <FormattedMessage {...automationDetailPageContentMessages.discardDescription} />
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <FormattedMessage {...automationDetailPageContentMessages.discardCancel} />
              </AlertDialogCancel>
              <Button
                variant="destructive"
                onClick={() => {
                  discardChanges();
                  setDiscardDialogOpen(false);
                }}
              >
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...automationDetailPageContentMessages.discardConfirm} />
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {leaveGuardDialog}
        {undoConfirmDialog}
        <AutomationShortcutsDialog
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          surface="automation"
          assistant={assistantEnabled}
        />
      </WorkspacePageShell>
    </AutomationShortcutRevealProvider>
  );
}
