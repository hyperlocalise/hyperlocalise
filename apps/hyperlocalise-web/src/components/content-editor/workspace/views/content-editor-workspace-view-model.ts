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
import type { AiMarkRow } from "@/components/content-editor/side-by-side/use-ai-marks";
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { isContentEditorQueueFiltered } from "@/packages/content-editor/filtering-strings/no-strings";
import { isServerQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import type { ContentEditorSegmentCheckHandler } from "@/packages/content-editor/changing-strings/string-checkbox";
import type { ContentEditorStringQueries } from "@/components/content-editor/intelligence/content-editor-details-section-views";
import type { ContentEditorIntelligencePanelProps } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";
import { resolveCatLinkedIssueTranslationKeyId } from "@/packages/content-editor/linking-queries/linkable-strings";
import { isGroupTranslationDivergent } from "@/packages/strings/describing-strings/repeat-count";
import { isContentEditorAssetContentKind } from "@/packages/strings/describing-strings/content-kind";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";

import {
  actionableFormatChecks,
  worstActionableFormatCheckStatus,
} from "@/packages/content-editor/showing-checks/check-fixes";

import { resolveCatFileViewCapabilities } from "../content-editor-file-view-capabilities";
import {
  concordanceFailedCheckId,
  contextLookupFailedCheckId,
} from "../controllers/content-editor-lookup-failure-checks";
import {
  hasNotRecommendedGlossaryTerm,
  isCatGlossaryConceptVisibleForTargetLocale,
} from "@/packages/content-editor/using-glossaries/glossary-concepts";
import type { ContentEditorPanelCount } from "@/packages/content-editor/arranging-panels/panel-badge";
import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import type { ContentEditorRowSelectGesture } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import type { ContentEditorWorkspaceViewInputs } from "../store/content-editor-workspace-view-inputs-store";
import { resolveSegmentIntelligenceForDisplay } from "../store/content-editor-workspace-store-utils";
import type {
  HtmlPreviewStringLookup,
  HtmlPreviewStringText,
} from "@/lib/visual-context/html-preview-text";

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

/** True while the docked grid is on screen, where the Details tools follow the grid's focus. */
export function isSideBySideDesktop(store: Workspace) {
  return store.showsGrid;
}

/**
 * True when the server counts every string its filter matches, loaded or not: the host filters on
 * the server and the filter is one the server knows. A filter only this browser applies
 * (Skipped, Unsaved) reaches the server as All.
 */
function serverCountsQueue(store: Workspace) {
  const { filter, usesServerFilter } = store.queue;
  return filter === "all" || (usesServerFilter && isServerQueueFilter(filter));
}

/**
 * The source words of the strings a search or filter leaves. Undefined when nothing narrows the
 * list, and for a list whose words are not counted, such as a connected tool's.
 */
export function selectFilteredWordCount(store: Workspace) {
  const { queuePagination, queueFilter, queueSearch, queueFilterQualifier, queueAdvanced } =
    readViewInputs(store);
  const isFiltered = isContentEditorQueueFiltered({
    queueFilter: queueFilter ?? "all",
    search: queueSearch ?? "",
    queueFilterQualifier,
    queueAdvanced,
    tagsShown: false,
  });
  return isFiltered && serverCountsQueue(store) ? queuePagination?.wordCount : undefined;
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
  // What the server doesn't count is counted from the loaded rows.
  const totalSegments =
    queuePagination && serverCountsQueue(store)
      ? queuePagination.totalCount
      : hasMoreQueue
        ? null
        : queueSegments.length;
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
  const intelligence = resolveSegmentIntelligenceForDisplay(
    { intelligence: shell.intelligence, segmentIntelligence: shell.segmentIntelligence },
    segmentId,
  );
  if (!selectPanelLocaleFocus(store, segmentId)) {
    return intelligence;
  }
  // The followed cell's language: its own TM and glossary, and no suggestion for the file's.
  const concordance = store.panelLocale.entry?.concordance;
  return {
    ...intelligence,
    glossaryTerms: concordance?.glossaryTerms ?? [],
    glossaryConcepts: concordance?.glossaryConcepts ?? [],
    translationMemoryMatches: concordance?.translationMemoryMatches ?? [],
    translationMemoryFragments: concordance?.translationMemoryFragments ?? [],
    aiSuggestion: undefined,
    aiReasoning: undefined,
  };
}

export function selectSegmentFormatChecks(store: Workspace, segmentId: string) {
  if (selectPanelLocaleFocus(store, segmentId)) {
    return store.panelLocale.entry?.formatChecks ?? [];
  }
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
  const canEdit = shell.fileContext.canEditTranslations !== false;
  const canApprove = canEdit && shell.fileContext.canApproveTranslations !== false;
  const canAddComment = shell.fileContext.canAddComments === true;
  const isNativeProject = isNativeContentEditorProviderKind(shell.fileContext.providerKind);
  return {
    canEdit,
    canApprove,
    canAddComment,
    isNativeProject,
    supportsIssueComments: shell.fileContext.providerKind === "crowdin" && canAddComment,
    canUploadVisualContext:
      isNativeProject && Boolean(dependencies.editing.onUploadVisualContext) && canEdit,
  };
}

/**
 * Whether the string is approved and the person cannot approve it, so its image, video or document
 * stays as it is. A connected tool keeps its own rules.
 */
export function selectNeedsReviewer(store: Workspace, segment: ContentEditorSegment) {
  const { canEdit, canApprove, isNativeProject } = selectWorkspacePermissions(store);
  return isNativeProject && canEdit && !canApprove && segment.status === "reviewed";
}

/** Uploads a screenshot and marks the string as uploading until it finishes. */
export function selectUploadVisualContext(store: Workspace) {
  const onUploadVisualContext = readViewInputs(store).dependencies.editing.onUploadVisualContext;
  if (!onUploadVisualContext) {
    return undefined;
  }
  return async (segmentId: string, file: File, onSent?: SentBytes) => {
    store.viewInputs.beginVisualContextUpload(segmentId);
    try {
      await onUploadVisualContext(segmentId, file, onSent);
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

/** Cmd/Ctrl-click and Shift-click on a row, over the queue in the order every layout lists it. */
export function selectRowSelectGesture(
  store: Workspace,
): (segmentId: string, gesture: ContentEditorRowSelectGesture) => void {
  const { queueSegments } = readViewInputs(store);
  return (segmentId, gesture) =>
    store.checkSegmentFromRowGesture(
      segmentId,
      gesture,
      queueSegments.map((segment) => segment.id),
    );
}

/** The string the Details tools describe: the grid's focus side by side, else the selection. */
export function selectDetailsSegment(store: Workspace): ContentEditorSegment | null {
  const { selectedSegment } = readViewInputs(store);
  const segment = isSideBySideDesktop(store)
    ? (store.intelligenceSegmentView ?? null)
    : selectedSegment;
  const focus = segment ? selectPanelLocaleFocus(store, segment.id) : null;
  // A Multilingual cell in another language: the tools describe that translation.
  return segment && focus
    ? { ...segment, targetLocale: focus.locale, targetText: store.panelLocale.text }
    : segment;
}

/**
 * The Multilingual cell the tool panels follow, while Multilingual is on screen and the cell
 * is in a language other than the file's. With `segmentId`, only when the cell is that string's.
 */
export function selectPanelLocaleFocus(store: Workspace, segmentId?: string) {
  const focus = store.panelLocale.focus;
  if (!focus || focus.locale === store.fileContext.targetLocale) {
    return null;
  }
  if (!store.showsMultilingual || (segmentId !== undefined && segmentId !== focus.segmentId)) {
    return null;
  }
  return focus;
}

/** Whether the TM and glossary of the string the tools show are still loading. */
export function selectIsConcordanceLoading(store: Workspace, segmentId: string) {
  return selectPanelLocaleFocus(store, segmentId)
    ? (store.panelLocale.entry?.concordanceLoading ?? true)
    : store.isLoadingConcordance;
}

/** Whether the QA checks of the string the tools show are running. */
export function selectIsCheckingFormat(store: Workspace, segmentId: string) {
  return selectPanelLocaleFocus(store, segmentId)
    ? (store.panelLocale.entry?.checking ?? false)
    : store.intelligenceState.isRunningFormatChecks || store.intelligenceState.isValidating;
}

/**
 * Whether the string's last TM and glossary lookup failed. A followed Multilingual cell shows
 * another language, whose lookup reports its own failures.
 */
export function selectIsConcordanceFailed(store: Workspace, segmentId: string) {
  if (selectPanelLocaleFocus(store, segmentId)) {
    return false;
  }
  const checks = store.intelligenceState.segmentFormatChecks[segmentId] ?? [];
  return checks.some((check) => check.id === concordanceFailedCheckId(segmentId));
}

/** Why the string's last context lookup failed. A lookup that succeeds clears it. */
export function selectContextLookupError(store: Workspace, segmentId: string) {
  const checks = store.intelligenceState.segmentFormatChecks[segmentId] ?? [];
  return checks.find((check) => check.id === contextLookupFailedCheckId(segmentId))?.message;
}

/** Fetches the string's TM and glossary again, for the language the tools show. */
export function selectReloadConcordance(store: Workspace, segmentId: string) {
  const inputs = readViewInputs(store);
  if (selectPanelLocaleFocus(store, segmentId)) {
    return () => {
      const segment = selectDetailsSegment(store);
      if (segment) {
        void store.panelLocaleController.load(segment, inputs.dependencies.services, {
          force: true,
        });
      }
    };
  }
  return inputs.onReloadConcordance ? () => inputs.onReloadConcordance!(segmentId) : undefined;
}

/** Writes text into the followed Multilingual cell and saves it; the save re-runs its QA. */
function writePanelLocaleText(store: Workspace, segment: ContentEditorSegment, text: string) {
  const inputs = readViewInputs(store);
  const focus = selectPanelLocaleFocus(store, segment.id);
  const save = inputs.multilingual?.onSaveTranslation;
  if (!focus || !save) {
    return;
  }
  const original = store.getSegmentView(segment.id) ?? segment;
  void store.panelLocaleController.saveText(text, (value) =>
    save(original, focus.locale, value, store.panelLocale.entry?.formatChecks),
  );
}

/**
 * Whether the open string's source text can be edited: the project allows it and you may.
 * Undefined before the workspace has a string, so nothing is hidden while it loads.
 */
export function selectCanEditSourceText(store: Workspace, canEdit: boolean): boolean | undefined {
  if (!store.viewInputs.inputs) {
    return undefined;
  }
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return undefined;
  }
  return canEdit && Boolean(segment.sourceTextEditable);
}

/**
 * What a panel holds for the string the Details tools follow, shown on its tab or rail
 * icon so people see it without opening the panel. Null for panels with nothing to count.
 */
export function selectViewBadge(store: Workspace, viewId: string): ContentEditorPanelCount | null {
  // Tabs can render before the workspace view syncs its inputs; there is no string yet.
  if (!store.viewInputs.inputs) {
    return null;
  }
  const badge = (count: number, tone: ContentEditorPanelCount["tone"]) =>
    count > 0 ? { count, tone } : null;
  // These files are about the job, so they count without an open string too.
  if (viewId === "reference-files") {
    return badge(store.viewInputs.inputs.referenceFileCount ?? 0, "count");
  }
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  switch (viewId) {
    case "qa": {
      const issues = actionableFormatChecks(selectSegmentFormatChecks(store, segment.id));
      const worst = worstActionableFormatCheckStatus(issues);
      return badge(issues.length, worst === "fail" ? "alert" : "warning");
    }
    case "comments": {
      if (selectPanelLocaleFocus(store, segment.id)) {
        // The cell's language: counted once the Comments panel has loaded them.
        const count = store.panelLocale.entry?.commentCount;
        return count === undefined ? null : badge(count, "count");
      }
      return badge(
        store.segments.commentsOf(segment.id)?.length ?? segment.comments?.length ?? 0,
        "count",
      );
    }
    case "tm": {
      if (selectIsConcordanceLoading(store, segment.id)) {
        return null;
      }
      const { translationMemoryMatches: matches = [], translationMemoryFragments: fragments = [] } =
        selectSegmentIntelligence(store, segment.id);
      const hasFullMatch = matches.some((match) => match.matchPercent >= 100);
      return badge(matches.length + fragments.length, hasFullMatch ? "success" : "count");
    }
    case "queries":
      return badge(store.segments.openIssueCounts.get(segment.id) ?? 0, "count");
    case "glossary": {
      // The Glossary panel lists only the concepts with a term in this language, so the count does too.
      const concepts = (selectSegmentIntelligence(store, segment.id).glossaryConcepts ?? []).filter(
        (concept) => isCatGlossaryConceptVisibleForTargetLocale(concept, segment.targetLocale),
      );
      return badge(
        concepts.length,
        concepts.some(hasNotRecommendedGlossaryTerm) ? "alert" : "count",
      );
    }
    case "visual":
      return badge(
        selectSegmentIntelligence(store, segment.id).visualContext?.screenshots?.length ?? 0,
        "count",
      );
    default:
      return null;
  }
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
    ...(segment.occurrenceCount ? { occurrenceCount: segment.occurrenceCount } : {}),
    targetLocale: segment.targetLocale,
    contentKind: segment.contentKind,
    targetText: segment.targetText,
    // Copies with different translations have no one text to compare.
    memoryComparedTranslation:
      isContentEditorAssetContentKind(segment.contentKind) ||
      isGroupTranslationDivergent(segment, segment.targetLocale)
        ? undefined
        : {
            text: segment.targetText,
            sourceText: segment.sourceText,
            targetLocale: segment.targetLocale,
            messageFormat: segment.messageFormat,
            isPluralForm: Boolean(segment.pluralCategory),
          },
    sourceText: segment.sourceText,
    sourceTextEditable: Boolean(segment.sourceTextEditable),
    sourceLocale: segment.sourceLocale,
    organizationSlug: inputs.organizationSlug,
    projectId: inputs.projectId,
    isLookingUpContext,
    contextLookupError: selectContextLookupError(store, segment.id),
    stringQueries: selectStringQueries(store, segment),
    isConcordanceLoading: store.isLoadingConcordance,
    isConcordanceFailed: selectIsConcordanceFailed(store, segment.id),
    onRetryConcordance: selectReloadConcordance(store, segment.id),
    isVisualContextLoading: store.intelligenceState.isLoadingVisualContext,
    showAgentContext: store.intelligenceState.revealedAgentContextSegmentIds.has(
      store.queue.selectedSegmentId,
    ),
    showVisualContext: inputs.showVisualContext ?? false,
    canUploadVisualContext:
      permissions.canUploadVisualContext && !isContentEditorSegmentReadOnly(segment),
    isUploadingVisualContext: store.viewInputs.uploadingVisualContextSegmentIds.has(segment.id),
    onUploadVisualContext: uploadVisualContext
      ? (file: File, onSent?: SentBytes) => uploadVisualContext(segment.id, file, onSent)
      : undefined,
    showMaxLengthEditor: permissions.isNativeProject,
    isMaxLengthSaving: inputs.isMaxLengthSaving ?? false,
    canEditTranslations: permissions.canEdit,
    isTranslationLocked: isContentEditorSegmentReadOnly(segment),
    isSourceLocked: Boolean(segment.isLocked || segment.outsideTask),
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
    loadVisualContextPreview: inputs.onLoadVisualContextPreview,
    loadVisualContextVideo: inputs.onLoadVisualContextVideo,
    lookupPreviewString: selectPreviewStringLookup(store, segment.targetLocale),
    ...(selectPanelLocaleFocus(store, segment.id)
      ? {
          // The followed Multilingual cell: TM, Insert and reloads act on its language.
          isConcordanceLoading: selectIsConcordanceLoading(store, segment.id),
          onUseTmMatch: (match: { targetText: string }) => {
            store.firstStrings.complete("memory-match");
            writePanelLocaleText(store, segment, match.targetText);
          },
          onInsertCharacter: isContentEditorAssetContentKind(segment.contentKind)
            ? undefined
            : (character: string) =>
                writePanelLocaleText(store, segment, `${store.panelLocale.text}${character}`),
          onTmSegmentMutated: selectReloadConcordance(store, segment.id),
        }
      : {}),
  };
}

/** The string's queries, for asking the team about it. Undefined where the project has none. */
function selectStringQueries(
  store: Workspace,
  segment: ContentEditorSegment,
): ContentEditorStringQueries | undefined {
  const { organizationSlug, projectId } = readViewInputs(store);
  if (!organizationSlug || !projectId || !selectIssueStringLink(store, segment).stringLink) {
    return undefined;
  }
  return {
    openCount: store.segments.openIssueCounts.get(segment.id) ?? 0,
    onOpen: () => store.showTool("queries"),
    onAsk: selectWorkspacePermissions(store).canAddComment
      ? () => store.viewInputs.setNewIssueOpen(true)
      : undefined,
  };
}

const previewStringLookups = new WeakMap<Workspace, Map<string, HtmlPreviewStringLookup>>();

/**
 * Finds the loaded string a rendered preview node shows, by key and, when the node names
 * one, file. A key in several loaded files without a file named matches none: the preview
 * keeps the captured text rather than guess. Reads the editor's current text, unsaved
 * drafts included, so an observer re-renders the preview as they change. Strings in other
 * languages than the file's have no loaded translation and show their source.
 */
export function selectPreviewStringLookup(
  store: Workspace,
  targetLocale: string,
): HtmlPreviewStringLookup {
  // One lookup per workspace and locale, so the details panel gets the same function on
  // every render. It reads everything at call time.
  let byLocale = previewStringLookups.get(store);
  if (!byLocale) {
    byLocale = new Map();
    previewStringLookups.set(store, byLocale);
  }
  const cached = byLocale.get(targetLocale);
  if (cached) return cached;
  const lookup: HtmlPreviewStringLookup = (key, sourcePath) => {
    // The index is a computed on the queue: it is rebuilt when rows change, not on each
    // keystroke, and an observer reading it does not track every row.
    const fileSourcePath = store.fileContext.sourcePath;
    let match: string | undefined;
    for (const candidate of store.queue.segmentsByKey.get(key) ?? []) {
      if (sourcePath && (candidate.sourcePath ?? fileSourcePath) !== sourcePath) continue;
      if (match !== undefined) return undefined;
      match = candidate.id;
    }
    if (match === undefined) return undefined;
    const meta = store.queue.segmentMeta.get(match);
    if (!meta) return undefined;
    const ownLocale = targetLocale === store.fileContext.targetLocale;
    // A queued string whose target has not been fetched has no text yet, not an empty one.
    const target = ownLocale ? store.targetState(match) : undefined;
    const text: HtmlPreviewStringText = {
      sourceText: meta.sourceText,
      targetText: ownLocale ? (target?.targetText ?? null) : "",
    };
    return text;
  };
  byLocale.set(targetLocale, lookup);
  return lookup;
}

/** Whether queries are kept about the project's strings here. Undefined before the inputs sync. */
export function selectHasQueries(store: Workspace): boolean | undefined {
  const { inputs } = store.viewInputs;
  return inputs
    ? Boolean(inputs.nativeIssuesEnabled) &&
        Boolean(inputs.organizationSlug && inputs.projectId) &&
        selectWorkspacePermissions(store).isNativeProject
    : undefined;
}

/** What the side by side list needs to know about each loaded row to say that AI translated it. */
export function selectAiMarkRows(store: Workspace): AiMarkRow[] {
  const { sourcePath } = store.fileContext;
  return readViewInputs(store).queueSegments.flatMap((segment) => {
    const target = store.getServerTarget(segment.id);
    const path = segment.sourcePath ?? sourcePath;
    return target?.text.trim() && path
      ? [
          {
            segmentId: segment.id,
            sourcePath: path,
            origin: target.origin,
            version: target.version,
            approved: target.status === "approved",
          },
        ]
      : [];
  });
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
