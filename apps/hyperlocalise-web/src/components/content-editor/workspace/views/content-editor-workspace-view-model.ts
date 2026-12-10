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
import type { ContentEditorSegmentCheckHandler } from "@/components/content-editor/segment/content-editor-segment-checkbox";
import type { ContentEditorIntelligencePanelProps } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";
import { resolveCatLinkedIssueTranslationKeyId } from "@/components/content-editor/issues/content-editor-linked-issue-translation-key";
import { isContentEditorAssetContentKind } from "@/components/content-editor/shared/content-editor-content-kind";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/components/content-editor/shared/types";

import { resolveCatFileViewCapabilities } from "../content-editor-file-view-capabilities";
import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import type { ContentEditorWorkspaceViewInputs } from "../store/content-editor-workspace-view-inputs-store";
import { resolveSegmentIntelligenceForDisplay } from "../store/content-editor-workspace-store-utils";

/*
 * Read-only selectors over the workspace stores. Views call them while rendering, so an
 * observer view re-renders when anything a selector read changes.
 */

type Workspace = ContentEditorWorkspaceOrchestrator;

/** The page's inputs. Views render only once the workspace view has synced them. */
export function readViewInputs(store: Workspace): ContentEditorWorkspaceViewInputs {
  const inputs = store.viewInputs.inputs;
  if (!inputs) {
    throw new Error("Content editor views render only after the workspace syncs its inputs.");
  }
  return inputs;
}

/** True on a wide side-by-side layout, where the Details tools follow the grid's focus. */
export function isSideBySideDesktop(store: Workspace) {
  return store.ui.viewMode === "side-by-side" && !store.viewInputs.isCompact;
}

/** True when the desktop workspace renders through the docking host, which lays out the tools. */
export function isDockedWorkspace(store: Workspace) {
  return store.ui.dockingWorkspaceEnabled && !store.viewInputs.isCompact;
}

/** True when the docking host is on screen, so layout shortcuts have panels to act on. */
export function isDockingLayoutShown(store: Workspace) {
  return isDockedWorkspace(store) && store.ui.viewMode !== "multilingual";
}

/** Where the selected string sits in the queue, and whether there is one before or after it. */
export function selectEditorNavigation(store: Workspace) {
  const { shell, queueSegments, selectedSegment, queuePagination, hasMoreQueue } =
    readViewInputs(store);
  const selectedSegmentIndex = selectedSegment
    ? queueSegments.findIndex(
        (segment) =>
          segment.id === shell.selectedSegmentId || segment.key === shell.selectedSegmentId,
      )
    : -1;
  const segmentPosition =
    selectedSegment?.index ??
    (queuePagination
      ? queuePagination.offset + (selectedSegmentIndex >= 0 ? selectedSegmentIndex + 1 : 1)
      : selectedSegmentIndex >= 0
        ? selectedSegmentIndex + 1
        : 1);
  const totalSegments = hasMoreQueue ? null : (queuePagination?.totalCount ?? queueSegments.length);
  const hasPreviousSegment = segmentPosition > 1;
  const hasNextSegment =
    Boolean(hasMoreQueue) ||
    (totalSegments != null
      ? segmentPosition < totalSegments
      : selectedSegmentIndex < queueSegments.length - 1);
  return { segmentPosition, totalSegments, hasPreviousSegment, hasNextSegment };
}

export function selectSegmentIntelligence(store: Workspace, segmentId: string) {
  const { shell } = readViewInputs(store);
  return resolveSegmentIntelligenceForDisplay(
    { intelligence: shell.intelligence, segmentIntelligence: shell.segmentIntelligence },
    segmentId,
  );
}

export function selectSegmentFormatChecks(store: Workspace, segmentId: string) {
  const { shell } = readViewInputs(store);
  return shell.segmentFormatChecks?.[segmentId] ?? shell.formatChecks;
}

export function selectAiRecommendationFailure(
  formatChecks: readonly ContentEditorFormatCheck[],
  segmentId: string,
) {
  const failure = formatChecks.find(
    (check) => check.id === `ai-recommendation-failed-${segmentId}`,
  );
  return {
    aiRecommendationError: failure?.message,
    aiRecommendationCreditExhausted: failure?.aiCreditExhausted === true,
  };
}

/** What the open file lets the person do. */
export function selectWorkspacePermissions(store: Workspace) {
  const { shell, dependencies } = readViewInputs(store);
  const canApprove = shell.fileContext.canEditTranslations !== false;
  const canAddComment = shell.fileContext.canAddComments === true;
  const isNativeProject = isNativeContentEditorProviderKind(shell.fileContext.providerKind);
  return {
    canApprove,
    canAddComment,
    isNativeProject,
    supportsIssueComments: shell.fileContext.providerKind === "crowdin" && canAddComment,
    canUploadVisualContext:
      isNativeProject && Boolean(dependencies.editing.onUploadVisualContext) && canApprove,
  };
}

/** Uploads a screenshot and marks the string as uploading until it finishes. */
export function selectUploadVisualContext(store: Workspace) {
  const onUploadVisualContext = readViewInputs(store).dependencies.editing.onUploadVisualContext;
  if (!onUploadVisualContext) {
    return undefined;
  }
  return async (segmentId: string, file: File) => {
    store.viewInputs.beginVisualContextUpload(segmentId);
    try {
      await onUploadVisualContext(segmentId, file);
    } finally {
      store.viewInputs.endVisualContextUpload(segmentId);
    }
  };
}

/** Ticks a string; a Shift-click range runs over the queue in the order every layout lists it. */
export function selectToggleSegmentChecked(store: Workspace): ContentEditorSegmentCheckHandler {
  const { queueSegments } = readViewInputs(store);
  return (segmentId, checked, extendRange) =>
    store.checkSegmentFromClick(
      segmentId,
      checked,
      extendRange ? queueSegments.map((segment) => segment.id) : undefined,
    );
}

/** The string the Details tools describe: the grid's focus side by side, else the selection. */
export function selectDetailsSegment(store: Workspace): ContentEditorSegment | null {
  const { selectedSegment } = readViewInputs(store);
  return isSideBySideDesktop(store) ? (store.intelligenceSegmentView ?? null) : selectedSegment;
}

/** The file family of the open string, which decides which views apply to it. */
export function selectFileFamily(store: Workspace) {
  // Views outside the workspace (the files list) can render before its inputs sync.
  const selectedSegment = store.viewInputs.inputs?.selectedSegment;
  const fileContext = store.viewInputs.inputs?.shell.fileContext ?? store.fileContext;
  return resolveCatFileViewCapabilities({
    sourcePath: selectedSegment?.sourcePath ?? fileContext.sourcePath,
    contentKind: selectedSegment?.contentKind,
    providerKind: fileContext.providerKind,
  }).family;
}

/** Everything the Details stack and the Details tool views show for the selected string. */
export function selectDetailsPanelProps(
  store: Workspace,
  segment: ContentEditorSegment,
): ContentEditorIntelligencePanelProps {
  const inputs = readViewInputs(store);
  const { dependencies, canLookupContext = false } = inputs;
  const { editing, review } = dependencies;
  const permissions = selectWorkspacePermissions(store);
  const uploadVisualContext = selectUploadVisualContext(store);
  const isApproving = store.isApproving;
  const isSavingDraft = store.isSavingDraft;
  const isLookingUpContext = store.isLookingUpContext;
  return {
    intelligence: selectSegmentIntelligence(store, segment.id),
    segmentId: segment.id,
    segmentKey: segment.key,
    contentKind: segment.contentKind,
    targetText: segment.targetText,
    sourceText: segment.sourceText,
    sourceTextEditable: Boolean(segment.sourceTextEditable),
    sourceLocale: segment.sourceLocale,
    organizationSlug: inputs.organizationSlug,
    projectId: inputs.projectId,
    isLookingUpContext,
    isConcordanceLoading: store.isLoadingConcordance,
    isVisualContextLoading: store.isLoadingVisualContext,
    showAgentContext: store.revealedAgentContextSegmentIds.has(store.selectedSegmentId),
    showVisualContext: inputs.showVisualContext ?? false,
    canUploadVisualContext: permissions.canUploadVisualContext && !segment.isLocked,
    isUploadingVisualContext: store.viewInputs.uploadingVisualContextSegmentIds.has(segment.id),
    onUploadVisualContext: uploadVisualContext
      ? (file: File) => uploadVisualContext(segment.id, file)
      : undefined,
    showMaxLengthEditor: permissions.isNativeProject,
    isMaxLengthSaving: inputs.isMaxLengthSaving ?? false,
    canEditTranslations: permissions.canApprove,
    isTranslationLocked: Boolean(segment.isLocked),
    canLookupFreshContext: canLookupContext,
    canTriggerFindContext:
      canLookupContext &&
      !isApproving &&
      !isSavingDraft &&
      !isLookingUpContext &&
      !(inputs.isImageBusy ?? false),
    onFindContext: () => review.onAskQuestion(segment.id),
    onRefreshContext: () => review.onAskQuestion(segment.id, { forceRefresh: true }),
    onUseTmMatch: (match) => editing.onUseTmMatch(segment.id, match),
    onInsertCharacter: isContentEditorAssetContentKind(segment.contentKind)
      ? undefined
      : (character) => {
          editing.onTargetChange(segment.id, `${segment.targetText}${character}`);
        },
    onSetMaxLength: editing.onSetMaxLength
      ? (maxLength) => editing.onSetMaxLength!(segment.id, maxLength)
      : undefined,
    onTmSegmentMutated: () => inputs.onReloadConcordance?.(segment.id),
    scrollToTm: store.ui.adaptiveWorkspaceEnabled && store.ui.isTranslatorPersona,
  };
}

/** The native issue link for a string, when the project tracks issues per key. */
export function selectIssueStringLink(store: Workspace, segment: ContentEditorSegment | null) {
  const inputs = readViewInputs(store);
  const showNativeIssues =
    Boolean(inputs.nativeIssuesEnabled) && selectWorkspacePermissions(store).isNativeProject;
  if (!showNativeIssues || !segment) {
    return { showNativeIssues, translationKeyId: null, stringLink: null };
  }
  const translationKeyId = resolveCatLinkedIssueTranslationKeyId({
    isNativeProject: true,
    segmentId: segment.id,
    contentKind: segment.contentKind,
  });
  return {
    showNativeIssues,
    translationKeyId,
    stringLink: translationKeyId
      ? {
          segmentId: segment.id,
          sourcePath: segment.sourcePath ?? inputs.shell.fileContext.sourcePath,
          targetLocale: inputs.shell.fileContext.targetLocale,
          translationKeyId,
          defaultTitle: segment.sourceText,
        }
      : null,
  };
}
