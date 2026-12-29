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
import type { AiMarkState } from "@/packages/content-editor/explaining-translations/ai-mark";
import type { UploadMediaFile } from "@/packages/content-editor/translating-media/upload-media-file";
import {
  EDITOR_LIST_PREFETCH_ROWS,
  useNearEndPagination,
} from "@/packages/content-editor/browsing-strings/near-end-pagination";
import { useIntl } from "react-intl";
import { useVirtualizer } from "@tanstack/react-virtual";
import { observer } from "mobx-react-lite";
import {
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { ContentEditorSegmentCheckHandler } from "@/packages/content-editor/changing-strings/string-checkbox";
import type { StringScreenshot } from "@/packages/content-editor/previewing-strings/string-screenshot-thumbnail";
import type { ContentEditorRowSelectGesture } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import { isContentEditorImageGenerating } from "@/packages/content-editor/translating-media/image-generation-state";
import { cn } from "@/lib/primitives/cn";
import {
  createDropdownMenuController,
  type DropdownMenuController,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { loadingMoreMessages } from "@/packages/content-editor/browsing-strings/loading-more.messages";
import {
  NEARBY_STRINGS_ATTRIBUTE,
  NearbyStringRows,
} from "@/packages/content-editor/browsing-strings/nearby-string-rows";
import {
  arrangeNearbyStrings,
  type NearbyStrings,
} from "@/packages/content-editor/browsing-strings/nearby-strings";
import {
  sideBySideRowEstimate,
  type ContentEditorDensity,
} from "@/packages/content-editor/browsing-strings/row-density";

import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorRowContextMenu,
  ContentEditorRowMenuArea,
  useContentEditorRowMenuSelection,
  type ContentEditorRowMenuStringActions,
} from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import { CONTENT_EDITOR_ROW_PREVIEW_ATTRIBUTE, ContentEditorSideBySideRow } from "./string-row";
import { partitionSideBySideVirtualItems } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import {
  approveKeyPluralForms,
  groupSideBySidePluralForms,
  sideBySideListItemSegmentIds,
} from "@/packages/content-editor/translating-plurals/plural-rows";

const NO_FORMAT_CHECKS: ContentEditorFormatCheck[] = [];

const ROW_GESTURE_IGNORE_SELECTOR = `input, textarea, select, button:not([${CONTENT_EDITOR_ROW_PREVIEW_ATTRIBUTE}]), a, label, [contenteditable="true"], [contenteditable=""], [role="menuitem"], [${NEARBY_STRINGS_ATTRIBUTE}]`;

/** Cmd-click (Ctrl-click off Apple) ticks a row; Shift-click ticks a range. */
function rowSelectGesture(
  event: ReactMouseEvent,
  isApple: boolean,
): ContentEditorRowSelectGesture | null {
  if (event.button !== 0) return null;
  if (event.target instanceof Element && event.target.closest(ROW_GESTURE_IGNORE_SELECTOR)) {
    return null;
  }
  if (event.shiftKey) return "range";
  if (isApple ? event.metaKey : event.ctrlKey) return "toggle";
  return null;
}

function isApplePlatform() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

type SideBySideRowActionProps = {
  onFocusSegment?: (segmentId: string) => void;
  onTargetChange?: (segmentId: string, value: string) => void;
  onApprove?: (segmentId: string) => void;
  onSaveDraft?: (segmentId: string) => void;
  onAddToIssueSheet?: (segmentId: string) => void;
  onUseAiSuggestion?: (segmentId: string) => void;
  onUseTmMatch?: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => void;
  onExplainGuideline?: (segmentId: string, check: ContentEditorFormatCheck) => void;
  onGenerateAiRecommendation?: (segmentId: string) => void;
  onTreatAsImage?: (segmentId: string, treatAsImage: boolean) => void;
  onTreatAsVideo?: (segmentId: string, treatAsVideo: boolean) => void;
  onRegenerateImage?: (segmentId: string) => void;
  onUploadImage?: (
    segmentId: string,
    ...upload: Parameters<UploadMediaFile>
  ) => ReturnType<UploadMediaFile>;
  onToggleLocked?: (segmentId: string) => void | Promise<void>;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  onShowHowTranslated?: (segmentId: string) => void;
};

type SideBySideRowActions = ReturnType<typeof createSideBySideRowActions>;

/** Handlers with a stable identity that always call the latest props. */
function createSideBySideRowActions(latest: { readonly current: SideBySideRowActionProps }) {
  return {
    focus: (segmentId: string) => latest.current.onFocusSegment?.(segmentId),
    targetChange: (segmentId: string, value: string) =>
      latest.current.onTargetChange?.(segmentId, value),
    approve: (segmentId: string) => latest.current.onApprove?.(segmentId),
    saveDraft: (segmentId: string) => latest.current.onSaveDraft?.(segmentId),
    addToIssueSheet: (segmentId: string) => latest.current.onAddToIssueSheet?.(segmentId),
    applyAiSuggestion: (segmentId: string) => latest.current.onUseAiSuggestion?.(segmentId),
    useTmMatch: (segmentId: string, match: ContentEditorTranslationMemoryMatch) =>
      latest.current.onUseTmMatch?.(segmentId, match),
    explainGuideline: (segmentId: string, check: ContentEditorFormatCheck) =>
      latest.current.onExplainGuideline?.(segmentId, check),
    generateAiRecommendation: (segmentId: string) =>
      latest.current.onGenerateAiRecommendation?.(segmentId),
    treatAsImage: (segmentId: string, treatAsImage: boolean) =>
      latest.current.onTreatAsImage?.(segmentId, treatAsImage),
    treatAsVideo: (segmentId: string, treatAsVideo: boolean) =>
      latest.current.onTreatAsVideo?.(segmentId, treatAsVideo),
    regenerateImage: (segmentId: string) => latest.current.onRegenerateImage?.(segmentId),
    uploadImage: (segmentId: string, ...upload: Parameters<UploadMediaFile>) =>
      latest.current.onUploadImage?.(segmentId, ...upload),
    toggleLocked: (segmentId: string) => latest.current.onToggleLocked?.(segmentId),
    toggleChecked: (segmentId: string, checked: boolean, extendRange: boolean) =>
      latest.current.onToggleSegmentChecked?.(segmentId, checked, extendRange),
    showHowTranslated: (segmentId: string) => latest.current.onShowHowTranslated?.(segmentId),
  };
}

type SideBySideAvailableActions = {
  approve: boolean;
  saveDraft: boolean;
  addToIssueSheet: boolean;
  applyAiSuggestion: boolean;
  useTmMatch: boolean;
  explainGuideline: boolean;
  generateAiRecommendation: boolean;
  treatAsImage: boolean;
  treatAsVideo: boolean;
  regenerateImage: boolean;
  uploadImage: boolean;
  toggleLocked: boolean;
};

/** Which optional actions the row offers. Changes only when a handler appears or goes away. */
function useAvailableRowActions(
  handlers: Omit<
    SideBySideRowActionProps,
    "onFocusSegment" | "onTargetChange" | "onToggleSegmentChecked" | "onShowHowTranslated"
  >,
): SideBySideAvailableActions {
  const approve = Boolean(handlers.onApprove);
  const saveDraft = Boolean(handlers.onSaveDraft);
  const addToIssueSheet = Boolean(handlers.onAddToIssueSheet);
  const applyAiSuggestion = Boolean(handlers.onUseAiSuggestion);
  const useTmMatch = Boolean(handlers.onUseTmMatch);
  const explainGuideline = Boolean(handlers.onExplainGuideline);
  const generateAiRecommendation = Boolean(handlers.onGenerateAiRecommendation);
  const treatAsImage = Boolean(handlers.onTreatAsImage);
  const treatAsVideo = Boolean(handlers.onTreatAsVideo);
  const regenerateImage = Boolean(handlers.onRegenerateImage);
  const uploadImage = Boolean(handlers.onUploadImage);
  const toggleLocked = Boolean(handlers.onToggleLocked);
  return useMemo(
    () => ({
      approve,
      saveDraft,
      addToIssueSheet,
      applyAiSuggestion,
      useTmMatch,
      explainGuideline,
      generateAiRecommendation,
      treatAsImage,
      treatAsVideo,
      regenerateImage,
      uploadImage,
      toggleLocked,
    }),
    [
      approve,
      saveDraft,
      addToIssueSheet,
      applyAiSuggestion,
      useTmMatch,
      explainGuideline,
      generateAiRecommendation,
      treatAsImage,
      treatAsVideo,
      regenerateImage,
      uploadImage,
      toggleLocked,
    ],
  );
}

/** A plural row shows the screenshot of the open form, or else of the first form that has one. */
function screenshotOfRow(
  screenshots: ReadonlyMap<string, StringScreenshot> | undefined,
  segment: ContentEditorSegment,
  pluralForms: readonly ContentEditorSegment[] | undefined,
) {
  if (!screenshots) return undefined;
  const own = screenshots.get(segment.id);
  if (own || !pluralForms) return own;
  const form = pluralForms.find(({ id }) => screenshots.has(id));
  return form && screenshots.get(form.id);
}

type RenderSideBySideRow = (props: ComponentProps<typeof ContentEditorSideBySideRow>) => ReactNode;

const renderPlainRow: RenderSideBySideRow = (props) => <ContentEditorSideBySideRow {...props} />;

type SideBySideVirtualRowProps = Omit<
  ComponentProps<typeof ContentEditorSideBySideRow>,
  | "onFocus"
  | "onTargetChange"
  | "onApprove"
  | "onSaveDraft"
  | "onAddToIssueSheet"
  | "onUseAiSuggestion"
  | "onUseTmMatch"
  | "onExplainGuideline"
  | "onGenerateAiRecommendation"
  | "onTreatAsImage"
  | "onTreatAsVideo"
  | "onRegenerateImage"
  | "onUploadImage"
  | "onToggleLocked"
  | "onCheckedChange"
  | "onPluralFormFocus"
  | "onPluralFormChange"
  | "onShowHowTranslated"
> & {
  selectable: boolean;
  actions: SideBySideRowActions;
  available: SideBySideAvailableActions;
  renderRow: RenderSideBySideRow;
};

/**
 * One row of the list. An observer is memoised on its props (all stable between
 * renders unless this row changed), so the list re-renders only the rows whose
 * state moved. Typing re-renders just the row being typed in.
 */
const SideBySideVirtualRow = observer(function SideBySideVirtualRow({
  selectable,
  actions,
  available,
  renderRow,
  ...rowProps
}: SideBySideVirtualRowProps) {
  const id = rowProps.segment.id;
  return renderRow({
    ...rowProps,
    onFocus: () => actions.focus(id),
    onTargetChange: (value) => actions.targetChange(id, value),
    onPluralFormFocus: (formId) => actions.focus(formId),
    onPluralFormChange: (formId, value) => actions.targetChange(formId, value),
    onShowHowTranslated: () => actions.showHowTranslated(id),
    onApprove: available.approve
      ? () =>
          rowProps.pluralForms
            ? approveKeyPluralForms(rowProps.pluralForms, actions)
            : actions.approve(id)
      : undefined,
    onSaveDraft: available.saveDraft ? () => actions.saveDraft(id) : undefined,
    onAddToIssueSheet: available.addToIssueSheet ? () => actions.addToIssueSheet(id) : undefined,
    onUseAiSuggestion: available.applyAiSuggestion
      ? () => actions.applyAiSuggestion(id)
      : undefined,
    onUseTmMatch: available.useTmMatch ? (match) => actions.useTmMatch(id, match) : undefined,
    onExplainGuideline: available.explainGuideline
      ? (check) => actions.explainGuideline(id, check)
      : undefined,
    onGenerateAiRecommendation: available.generateAiRecommendation
      ? () => actions.generateAiRecommendation(id)
      : undefined,
    onTreatAsImage: available.treatAsImage
      ? (treatAsImage) => actions.treatAsImage(id, treatAsImage)
      : undefined,
    onTreatAsVideo: available.treatAsVideo
      ? (treatAsVideo) => actions.treatAsVideo(id, treatAsVideo)
      : undefined,
    onRegenerateImage: available.regenerateImage ? () => actions.regenerateImage(id) : undefined,
    onUploadImage: available.uploadImage
      ? (...upload) => actions.uploadImage(id, ...upload)
      : undefined,
    onToggleLocked: available.toggleLocked ? () => actions.toggleLocked(id) : undefined,
    onCheckedChange: selectable
      ? (checked, extendRange) => actions.toggleChecked(id, checked, extendRange)
      : undefined,
  });
});

/** An observer, because it reads which strings are being checked, changed or loaded. */
export const ContentEditorSideBySideVirtualList = observer(
  function ContentEditorSideBySideVirtualList({
    segments,
    nearbyStrings,
    focusedSegmentId,
    dirtySegmentIds,
    canEdit,
    focusedNeedsReviewer = false,
    loadingSegmentIds,
    isApproving = false,
    isSavingDraft = false,
    isPostingComment = false,
    isLookingUpContext = false,
    isAiSuggestionLoading = false,
    isFormatChecksLoading = false,
    isImageBusy = false,
    isImageGenerating = false,
    generatingImageSegmentId,
    canUseAiRecommendation = false,
    focusedIntelligence = null,
    aiRecommendationError,
    aiRecommendationCreditExhausted = false,
    formatChecks = [],
    segmentFormatChecks,
    formatCheckLoadingSegmentIds,
    primaryActionLabel,
    segmentShareUrl = null,
    onFocusSegment,
    onVisibleRangeChange,
    onTargetChange,
    onApprove,
    onSaveDraft,
    onAddToIssueSheet,
    onUseAiSuggestion,
    onUseTmMatch,
    onExplainGuideline,
    explainingGuidelineCheckId = null,
    onGenerateAiRecommendation,
    onTreatAsImage,
    onTreatAsVideo,
    onRegenerateImage,
    onUploadImage,
    onToggleLocked,
    checkedSegmentIds,
    showSelection = false,
    onToggleSegmentChecked,
    onRowSelectGesture,
    hasMore = false,
    isLoadingMore = false,
    onNearEnd,
    density = "comfortable",
    oneLine = false,
    textSize = 100,
    showSegmentNumbers = false,
    showTmMatchColumn = false,
    tmMatchPercentBySegmentId,
    aiMarkBySegmentId,
    onShowHowTranslated,
    showScreenshotColumn = false,
    screenshotBySegmentId,
    showContextNotes = false,
    className,
    renderRow = renderPlainRow,
  }: {
    segments: ContentEditorSegment[];
    /** The strings of the file around those that the filters keep. */
    nearbyStrings?: NearbyStrings;
    focusedSegmentId: string;
    dirtySegmentIds?: ReadonlySet<string>;
    canEdit: boolean;
    /** The focused string is approved, and the person cannot approve in its language. */
    focusedNeedsReviewer?: boolean;
    loadingSegmentIds?: ReadonlySet<string>;
    isApproving?: boolean;
    isSavingDraft?: boolean;
    isPostingComment?: boolean;
    isLookingUpContext?: boolean;
    isAiSuggestionLoading?: boolean;
    isFormatChecksLoading?: boolean;
    isImageBusy?: boolean;
    isImageGenerating?: boolean;
    generatingImageSegmentId?: string;
    canUseAiRecommendation?: boolean;
    focusedIntelligence?: ContentEditorSegmentIntelligence | null;
    aiRecommendationError?: string;
    aiRecommendationCreditExhausted?: boolean;
    formatChecks?: ContentEditorFormatCheck[];
    segmentFormatChecks?: Record<string, ContentEditorFormatCheck[]>;
    formatCheckLoadingSegmentIds?: ReadonlySet<string>;
    primaryActionLabel?: string;
    segmentShareUrl?: string | null;
    onFocusSegment: (segmentId: string) => void;
    onVisibleRangeChange: (range: {
      visibleSegmentIds: string[];
      loadSegmentIds: string[];
    }) => void;
    onTargetChange: (segmentId: string, value: string) => void;
    onApprove?: (segmentId: string) => void;
    onSaveDraft?: (segmentId: string) => void;
    onAddToIssueSheet?: (segmentId: string) => void;
    onUseAiSuggestion?: (segmentId: string) => void;
    onUseTmMatch?: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => void;
    onExplainGuideline?: (segmentId: string, check: ContentEditorFormatCheck) => void;
    explainingGuidelineCheckId?: string | null;
    onGenerateAiRecommendation?: (segmentId: string) => void;
    onTreatAsImage?: (segmentId: string, treatAsImage: boolean) => void;
    onTreatAsVideo?: (segmentId: string, treatAsVideo: boolean) => void;
    onRegenerateImage?: (segmentId: string) => void;
    onUploadImage?: (
      segmentId: string,
      ...upload: Parameters<UploadMediaFile>
    ) => ReturnType<UploadMediaFile>;
    onToggleLocked?: (segmentId: string) => void | Promise<void>;
    checkedSegmentIds?: ReadonlySet<string>;
    showSelection?: boolean;
    onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
    /** Cmd/Ctrl-click and Shift-click anywhere on a row; turns Select mode on as needed. */
    onRowSelectGesture?: (segmentId: string, gesture: ContentEditorRowSelectGesture) => void;
    hasMore?: boolean;
    isLoadingMore?: boolean;
    onNearEnd?: () => boolean | void;
    density?: ContentEditorDensity;
    /** Every row but the focused one is one line tall (the workspace root clips them). */
    oneLine?: boolean;
    /** Size of sources and translations, in percent (the workspace root applies it). */
    textSize?: number;
    /** Rows show the # (segment number) column. */
    showSegmentNumbers?: boolean;
    /** Rows show the Match % column after Status. */
    showTmMatchColumn?: boolean;
    /** Best translation memory match % per segment ID. */
    tmMatchPercentBySegmentId?: ReadonlyMap<string, number>;
    /** The strings AI translated, marked in the Match % column. */
    aiMarkBySegmentId?: ReadonlyMap<string, AiMarkState>;
    /** Opens the panel that says how a string was translated. */
    onShowHowTranslated?: (segmentId: string) => void;
    /** Rows show a small screenshot before the source. */
    showScreenshotColumn?: boolean;
    /** Where each string appears, per segment ID. Strings without a screenshot are left out. */
    screenshotBySegmentId?: ReadonlyMap<string, StringScreenshot>;
    /** Rows show the context note of their string under its source. */
    showContextNotes?: boolean;
    className?: string;
    /** The row, for an app that adds to it. Keep it the same function, or every row draws again. */
    renderRow?: RenderSideBySideRow;
  }) {
    const parentRef = useRef<HTMLDivElement>(null);
    // Forms of an Android <plurals> (a key per form) share one row (HL-1374).
    const items = useMemo(() => groupSideBySidePluralForms(segments), [segments]);
    const nearbyOfRows = useMemo(
      () => arrangeNearbyStrings(items.map(sideBySideListItemSegmentIds), nearbyStrings),
      [items, nearbyStrings],
    );
    // Rows are memoised: hand them one stable set of handlers that reads the latest
    // props, so focusing a row or typing in it does not re-render every row.
    const latestActions = useRef<SideBySideRowActionProps>({});
    useLayoutEffect(() => {
      latestActions.current = {
        onFocusSegment,
        onTargetChange,
        onApprove,
        onSaveDraft,
        onAddToIssueSheet,
        onUseAiSuggestion,
        onUseTmMatch,
        onExplainGuideline,
        onGenerateAiRecommendation,
        onTreatAsImage,
        onTreatAsVideo,
        onRegenerateImage,
        onUploadImage,
        onToggleLocked,
        onToggleSegmentChecked,
        onShowHowTranslated,
      };
    });
    const [rowActions] = useState(() => createSideBySideRowActions(latestActions));
    const availableActions = useAvailableRowActions({
      onApprove,
      onSaveDraft,
      onAddToIssueSheet,
      onUseAiSuggestion,
      onUseTmMatch,
      onExplainGuideline,
      onGenerateAiRecommendation,
      onTreatAsImage,
      onTreatAsVideo,
      onRegenerateImage,
      onUploadImage,
      onToggleLocked,
    });
    const rowMenuSelection = useContentEditorRowMenuSelection();
    const [rowMenu] = useState(() => createDropdownMenuController<string>());
    const latestRowMenuInputs = useRef({ items, focusedSegmentId, canEdit });
    useLayoutEffect(() => {
      latestRowMenuInputs.current = { items, focusedSegmentId, canEdit };
    });
    const [rowMenuStringActions] = useState<ContentEditorRowMenuStringActions>(() => ({
      findSegment: (segmentId) => {
        for (const item of latestRowMenuInputs.current.items) {
          if (item.segment.id === segmentId) return item.segment;
          const form = item.pluralForms?.find((candidate) => candidate.id === segmentId);
          if (form) return form;
        }
        return undefined;
      },
      pluralFormsOf: (segmentId) =>
        latestRowMenuInputs.current.items.find((item) => item.segment.id === segmentId)
          ?.pluralForms,
      focus: (segmentId) => rowActions.focus(segmentId),
      // The same path as the row's own Approve button: every pending form, or the empty one first.
      approve: (segmentId) => {
        const forms = latestRowMenuInputs.current.items.find(
          (item) => item.segment.id === segmentId,
        )?.pluralForms;
        if (forms) approveKeyPluralForms(forms, rowActions);
        else rowActions.approve(segmentId);
      },
      targetChange: (segmentId, value) => {
        if (latestRowMenuInputs.current.canEdit) rowActions.targetChange(segmentId, value);
      },
      addToIssueSheet: (segmentId) => rowActions.addToIssueSheet(segmentId),
      isOpen: (segmentId) => latestRowMenuInputs.current.focusedSegmentId === segmentId,
    }));
    const rowMenuStrings = useMemo<ContentEditorRowMenuStringActions>(
      () => ({
        ...rowMenuStringActions,
        approve: availableActions.approve ? rowMenuStringActions.approve : undefined,
        targetChange: canEdit ? rowMenuStringActions.targetChange : undefined,
        addToIssueSheet: availableActions.addToIssueSheet
          ? rowMenuStringActions.addToIssueSheet
          : undefined,
      }),
      [availableActions, canEdit, rowMenuStringActions],
    );
    const openRowMenu = useCallback(
      (segmentId: string) => {
        // The row is not opened: that would grow it under the menu. Every action names its row.
        rowMenuSelection?.checkForRowMenu(segmentId);
      },
      [rowMenuSelection],
    );
    const [isApple] = useState(isApplePlatform);
    const checkForNearEnd = useNearEndPagination({
      hasMore,
      isLoadingMore,
      itemCount: items.length,
      prefetchDistance: EDITOR_LIST_PREFETCH_ROWS,
      onNearEnd,
    });

    const publishVisibleRange = useCallback(
      (
        virtualItems: Array<{ index: number; start: number; end: number }>,
        metrics: { scrollOffset: number; viewportHeight: number },
      ) => {
        const range = partitionSideBySideVirtualItems({
          items: virtualItems,
          segments: items.map((item) => item.segment),
          scrollOffset: metrics.scrollOffset,
          viewportHeight: metrics.viewportHeight,
        });
        // A plural row stands for all its forms.
        const formIds = new Map(
          items
            .filter((item) => item.pluralForms)
            .map((item) => [item.segment.id, sideBySideListItemSegmentIds(item)]),
        );
        const expand = (ids: string[]) => ids.flatMap((id) => formIds.get(id) ?? [id]);
        onVisibleRangeChange({
          visibleSegmentIds: expand(range.visibleSegmentIds),
          loadSegmentIds: expand(range.loadSegmentIds),
        });
      },
      [onVisibleRangeChange, items],
    );

    const previousSelectedId = useRef<string | null>(null);
    const getItemKey = useCallback((index: number) => items[index]?.segment.id ?? index, [items]);

    const rowEstimate = sideBySideRowEstimate(density, oneLine, textSize, showContextNotes);
    const virtualizer = useVirtualizer({
      count: items.length,
      getScrollElement: () => parentRef.current,
      estimateSize: () => rowEstimate,
      overscan: 6,
      getItemKey,
      onChange: (instance) => {
        const virtualItems = instance.getVirtualItems();
        const scrollElement = parentRef.current;
        checkForNearEnd(virtualItems);
        publishVisibleRange(virtualItems, {
          scrollOffset: instance.scrollOffset ?? scrollElement?.scrollTop ?? 0,
          viewportHeight: instance.scrollRect?.height ?? scrollElement?.clientHeight ?? 0,
        });
      },
    });

    // Rows change height with density, text size, context notes and One line per segment: drop
    // the old measurements and estimates, then measure the rows on screen again. Their resize
    // observer reports only changes, so a row whose height stayed the same (the open
    // one, which is never clipped) would otherwise keep the new, shorter estimate and
    // the rows below would draw over it.
    const measuredRowSize = useRef(`${density}:${oneLine}:${textSize}:${showContextNotes}`);
    useLayoutEffect(() => {
      const rowSize = `${density}:${oneLine}:${textSize}:${showContextNotes}`;
      if (measuredRowSize.current === rowSize) return;
      measuredRowSize.current = rowSize;
      virtualizer.measure();
      const frame = requestAnimationFrame(() => {
        parentRef.current
          ?.querySelectorAll<HTMLElement>("[data-index]")
          .forEach((row) => virtualizer.measureElement(row));
      });
      return () => cancelAnimationFrame(frame);
    }, [density, oneLine, showContextNotes, textSize, virtualizer]);

    useEffect(() => {
      if (previousSelectedId.current === focusedSegmentId) return;
      const index = items.findIndex((item) =>
        sideBySideListItemSegmentIds(item).includes(focusedSegmentId),
      );
      if (index < 0) return;
      previousSelectedId.current = focusedSegmentId;
      virtualizer.scrollToIndex(index, { align: "auto" });
    }, [focusedSegmentId, items, virtualizer]);

    useEffect(() => {
      const virtualItems = virtualizer.getVirtualItems();
      const scrollElement = parentRef.current;
      checkForNearEnd(virtualItems);
      publishVisibleRange(virtualItems, {
        scrollOffset: virtualizer.scrollOffset ?? scrollElement?.scrollTop ?? 0,
        viewportHeight: virtualizer.scrollRect?.height ?? scrollElement?.clientHeight ?? 0,
      });
    }, [checkForNearEnd, publishVisibleRange, virtualizer]);

    useEffect(
      () => () => {
        onVisibleRangeChange({ visibleSegmentIds: [], loadSegmentIds: [] });
      },
      [onVisibleRangeChange],
    );

    return (
      <div
        ref={parentRef}
        className={cn("min-h-0 flex-1 overflow-auto [overflow-anchor:none]", className)}
      >
        <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const item = items[virtualRow.index];
            if (!item) {
              return null;
            }
            const pluralForms = item.pluralForms;
            // A plural row acts on the form being edited: Approve, QA and the menu follow it.
            const segment =
              pluralForms?.find((form) => form.id === focusedSegmentId) ?? item.segment;
            const isFocused = segment.id === focusedSegmentId;
            const nearby = nearbyOfRows[virtualRow.index];
            const nearbyProps = {
              segment,
              linkTo: nearbyStrings?.linkTo,
              inTabOrder: isFocused,
              density,
              columns: {
                selection: showSelection && Boolean(onToggleSegmentChecked),
                index: showSegmentNumbers,
                match: showTmMatchColumn,
                screenshot: showScreenshotColumn,
              },
            };

            return (
              <div
                key={virtualRow.key}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
                // Why a string is locked, a failure or a result floats from its row over the rows after it.
                className="absolute top-0 start-0 w-full has-data-[slot=locked-note]:z-10 has-data-[slot=string-failure]:z-20 has-data-[slot=string-result]:z-30"
                style={{ transform: `translateY(${virtualRow.start}px)` }}
                onMouseDown={
                  onRowSelectGesture
                    ? (event) => {
                        // Shift-click would otherwise select the page's text up to this row, and
                        // either gesture would focus a preview button, which opens the row.
                        if (rowSelectGesture(event, isApple)) event.preventDefault();
                      }
                    : undefined
                }
                // Capture, so a handled gesture never reaches a preview button that opens the row.
                onClickCapture={
                  onRowSelectGesture
                    ? (event) => {
                        const gesture = rowSelectGesture(event, isApple);
                        if (!gesture) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onRowSelectGesture(segment.id, gesture);
                      }
                    : undefined
                }
              >
                {nearby ? (
                  <NearbyStringRows side="before" strings={nearby.before} {...nearbyProps} />
                ) : null}
                <RowMenuAreaOrFragment
                  controller={rowMenuSelection ? rowMenu : null}
                  segmentId={segment.id}
                  onOpen={openRowMenu}
                >
                  <SideBySideVirtualRow
                    segment={segment}
                    isFocused={isFocused}
                    isDirty={
                      pluralForms
                        ? pluralForms.some((form) => dirtySegmentIds?.has(form.id))
                        : (dirtySegmentIds?.has(segment.id) ?? false)
                    }
                    pluralForms={pluralForms}
                    canEdit={canEdit}
                    needsReviewer={isFocused && focusedNeedsReviewer}
                    isTargetLoading={loadingSegmentIds?.has(segment.id) ?? false}
                    isApproving={isApproving && isFocused}
                    isSavingDraft={isSavingDraft && isFocused}
                    isPostingComment={isPostingComment}
                    isLookingUpContext={isLookingUpContext}
                    isAiSuggestionLoading={isAiSuggestionLoading && isFocused}
                    isFormatChecksLoading={
                      (formatCheckLoadingSegmentIds?.has(segment.id) ?? false) ||
                      (isFormatChecksLoading && isFocused)
                    }
                    isImageBusy={isImageBusy && isFocused}
                    isImageGenerating={isContentEditorImageGenerating({
                      isPending: isImageGenerating,
                      pendingExternalStringId: generatingImageSegmentId,
                      targetLocale: segment.targetLocale,
                      externalStringId: segment.id,
                    })}
                    canUseAiRecommendation={canUseAiRecommendation}
                    intelligence={isFocused ? focusedIntelligence : null}
                    aiRecommendationError={isFocused ? aiRecommendationError : undefined}
                    aiRecommendationCreditExhausted={isFocused && aiRecommendationCreditExhausted}
                    formatChecks={
                      segmentFormatChecks?.[segment.id] ??
                      (isFocused ? formatChecks : NO_FORMAT_CHECKS)
                    }
                    primaryActionLabel={primaryActionLabel}
                    segmentShareUrl={isFocused ? segmentShareUrl : null}
                    explainingGuidelineCheckId={explainingGuidelineCheckId}
                    checkedSegmentIds={checkedSegmentIds}
                    density={density}
                    showSegmentNumber={showSegmentNumbers}
                    showTmMatch={showTmMatchColumn}
                    tmMatchPercent={tmMatchPercentBySegmentId?.get(segment.id)}
                    aiMark={aiMarkBySegmentId?.get(segment.id)}
                    showScreenshot={showScreenshotColumn}
                    screenshot={screenshotOfRow(screenshotBySegmentId, segment, pluralForms)}
                    showContextNote={showContextNotes}
                    selectable={showSelection && Boolean(onToggleSegmentChecked)}
                    actions={rowActions}
                    available={availableActions}
                    renderRow={renderRow}
                  />
                </RowMenuAreaOrFragment>
                {nearby ? (
                  <NearbyStringRows side="after" strings={nearby.after} {...nearbyProps} />
                ) : null}
              </div>
            );
          })}
        </div>
        {hasMore ? <SideBySideMoreRowsPlaceholder height={rowEstimate} /> : null}
        {rowMenuSelection ? (
          <ContentEditorRowContextMenu
            controller={rowMenu}
            selection={rowMenuSelection}
            row={rowMenuStrings}
          />
        ) : null}
      </div>
    );
  },
);

function RowMenuAreaOrFragment({
  controller,
  segmentId,
  onOpen,
  children,
}: {
  controller: DropdownMenuController<string> | null;
  segmentId: string;
  onOpen: (segmentId: string) => void;
  children: ReactNode;
}) {
  if (!controller) return <>{children}</>;
  return (
    <ContentEditorRowMenuArea controller={controller} segmentId={segmentId} onOpen={onOpen}>
      {children}
    </ContentEditorRowMenuArea>
  );
}

/**
 * Sits after the last loaded row while more can load. It is always there until the
 * last page, so a reader who scrolls faster than pages arrive sees rows on their way
 * rather than a hard stop, and nothing appears or disappears as a fetch starts.
 */
function SideBySideMoreRowsPlaceholder({ height }: { height: number }) {
  const intl = useIntl();
  return (
    <div
      role="status"
      aria-label={intl.formatMessage(loadingMoreMessages.loadingMoreStrings)}
      className="flex w-full gap-4 border-t border-border-faint px-4 py-3"
      style={{ height }}
    >
      <Skeleton shape="control" height="full" grow />
      <Skeleton shape="control" height="full" grow />
    </div>
  );
}
