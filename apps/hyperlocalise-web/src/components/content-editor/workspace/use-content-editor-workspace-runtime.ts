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
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { useContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import { mergePluralSuggestion } from "@/packages/strings/showing-messages/plural-forms";
import { useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useIntl } from "react-intl";

import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { buildCatSegmentShareUrl } from "@/packages/strings/describing-strings/share-link";
import type {
  ContentEditorWorkspaceDependencies,
  ContentEditorWorkspaceEditing,
  ContentEditorWorkspaceNavigation,
  ContentEditorWorkspaceReview,
  ContentEditorWorkspaceServices,
  PartialCatWorkspaceDependencies,
} from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorSegment,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";

import { contentEditorWorkspaceViewMessages } from "./content-editor-workspace.messages";
import type { ContentEditorWorkspaceOrchestrator } from "./content-editor-workspace-orchestrator";
import {
  ContentEditorIntelligenceController,
  type ContentEditorIntelligenceControllerPorts,
} from "./controllers/content-editor-intelligence-controller";
import {
  ContentEditorLayoutPersistenceController,
  type ContentEditorLayoutServer,
} from "./controllers/content-editor-layout-persistence-controller";
import {
  ContentEditorNavigationController,
  type ContentEditorNavigationControllerPorts,
  type NextUntranslatedMiss,
} from "./controllers/content-editor-navigation-controller";
import {
  ContentEditorReviewController,
  type ContentEditorReviewControllerPorts,
} from "./controllers/content-editor-review-controller";
import {
  getAiSuggestionForSegment,
  glossaryTermsForSegment,
} from "./store/content-editor-workspace-store-utils";

export interface UseCatWorkspaceRuntimeInput {
  store: ContentEditorWorkspaceOrchestrator;
  dependencies?: PartialCatWorkspaceDependencies;
  navigation?: Partial<ContentEditorWorkspaceNavigation>;
  editing?: Partial<ContentEditorWorkspaceEditing>;
  review?: Partial<ContentEditorWorkspaceReview>;
  services?: ContentEditorWorkspaceServices;
  queueFilter?: ContentEditorQueueFilter;
  onQueueFilterChange?: (filter: ContentEditorQueueFilter) => void;
  buildSegmentShareUrl?: (segment: ContentEditorSegment) => string | null;
  canLookupFreshContext?: boolean;
  /** When true, Next at the loaded-page boundary should fetch more queue rows. */
  hasMoreQueue?: boolean;
  onLoadMoreQueue?: () => boolean | void;
  /** Names the queue's file, sort, search and filters; see the navigation controller. */
  queueIdentity?: string;
  /** Finds the next untranslated string below the loaded rows. */
  findNextUntranslated?: ContentEditorNavigationControllerPorts["findNextUntranslated"];
  /** Saves layouts to the signed-in account; without it they stay in this browser. */
  layoutServer?: ContentEditorLayoutServer | null;
}

export function useContentEditorWorkspaceRuntime({
  store,
  dependencies: dependencyOverrides,
  navigation: navigationOverrides = dependencyOverrides?.navigation,
  editing: editingOverrides = dependencyOverrides?.editing,
  review: reviewOverrides = dependencyOverrides?.review,
  services: serviceOverrides = dependencyOverrides?.services,
  queueFilter: queueFilterProp,
  onQueueFilterChange,
  buildSegmentShareUrl,
  canLookupFreshContext = true,
  hasMoreQueue = false,
  onLoadMoreQueue,
  queueIdentity,
  findNextUntranslated,
  layoutServer = null,
}: UseCatWorkspaceRuntimeInput) {
  const intl = useIntl();
  const usesServerQueueFilter = Boolean(onQueueFilterChange);

  // The store holds the filter the queue, the panel and the controllers read. Hosts that
  // filter on the server own it, so their value is copied in before the browser paints.
  useLayoutEffect(() => {
    store.queue.setUsesServerFilter(usesServerQueueFilter);
  }, [store, usesServerQueueFilter]);

  useLayoutEffect(() => {
    if (queueFilterProp !== undefined && store.queue.filter !== queueFilterProp) {
      store.queue.setFilter(queueFilterProp);
    }
  }, [queueFilterProp, store]);

  const validateFormat = serviceOverrides?.validateFormat;
  const runQaChecks = serviceOverrides?.runQaChecks;
  const lookupSegmentContext = serviceOverrides?.lookupSegmentContext;
  const lookupSegmentConcordance = serviceOverrides?.lookupSegmentConcordance;
  const lookupSyncedGlossaryTerms = serviceOverrides?.lookupSyncedGlossaryTerms;
  const lookupSegmentVisualContext = serviceOverrides?.lookupSegmentVisualContext;
  const stringScreenshots = serviceOverrides?.stringScreenshots;
  const nearbyStrings = serviceOverrides?.nearbyStrings;
  const generateAiRecommendation = serviceOverrides?.generateAiRecommendation;

  const onSelectSegment = navigationOverrides?.onSelectSegment;
  const onPreviousSegment = navigationOverrides?.onPreviousSegment;
  const onNextSegment = navigationOverrides?.onNextSegment;
  const onReviewInSequence = navigationOverrides?.onReviewInSequence;
  const onTargetChange = editingOverrides?.onTargetChange;
  const onUseAiSuggestion = editingOverrides?.onUseAiSuggestion;
  const onSaveDraft = reviewOverrides?.onSaveDraft;
  const onAskQuestion = reviewOverrides?.onAskQuestion;

  const canLookupContext = Boolean(lookupSegmentContext) && canLookupFreshContext;
  const canLoadVisualContext = Boolean(lookupSegmentVisualContext);
  const canUseAiRecommendation = Boolean(generateAiRecommendation);
  const intelligencePorts = useMemo<ContentEditorIntelligenceControllerPorts>(
    () => ({
      intl,
      services: serviceOverrides,
    }),
    [intl, serviceOverrides],
  );
  const intelligenceController = useMemo(
    () => new ContentEditorIntelligenceController(store, intelligencePorts),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `configure` below passes later ports
    [store],
  );

  const failures = useContentEditorFailures();
  const reviewPorts = useMemo<ContentEditorReviewControllerPorts>(
    () => ({
      intl,
      services: serviceOverrides,
      review: reviewOverrides,
      failures,
      loadConcordance: (segmentId) => intelligenceController.loadConcordance(segmentId),
      onMemoryLearned: (segmentId, sourceText) =>
        intelligenceController.forgetMemoryMatches(segmentId, sourceText),
    }),
    [failures, intelligenceController, intl, reviewOverrides, serviceOverrides],
  );
  const reviewController = useMemo(
    () => new ContentEditorReviewController(store, reviewPorts),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `configure` below passes later ports
    [store],
  );

  const onNextUntranslatedMissed = useCallback(
    (miss: NextUntranslatedMiss) => {
      switch (miss.reason) {
        case "none":
          failures.results.tellOnPage(
            intl.formatMessage(contentEditorWorkspaceViewMessages.nextUntranslatedNone),
          );
          return;
        case "not_reached":
          failures.results.tellOnPage(
            intl.formatMessage(contentEditorWorkspaceViewMessages.nextUntranslatedNotReached, {
              count: miss.rowsRead,
            }),
          );
          return;
        case "too_far":
          failures.results.tellOnPage(
            intl.formatMessage(contentEditorWorkspaceViewMessages.nextUntranslatedTooFar, {
              count: miss.rowsAhead,
            }),
            onQueueFilterChange && {
              label: intl.formatMessage(contentEditorWorkspaceViewMessages.nextUntranslatedShowAll),
              onClick: () => {
                failures.results.clear();
                onQueueFilterChange("untranslated");
              },
            },
          );
      }
    },
    [failures, intl, onQueueFilterChange],
  );

  const navigationPorts = useMemo<ContentEditorNavigationControllerPorts>(
    () => ({
      hasMoreQueue,
      onLoadMoreQueue,
      queueIdentity,
      findNextUntranslated,
      onNextUntranslatedMissed,
      navigation: { onSelectSegment, onPreviousSegment, onNextSegment },
    }),
    [
      findNextUntranslated,
      hasMoreQueue,
      onLoadMoreQueue,
      onNextSegment,
      onNextUntranslatedMissed,
      onPreviousSegment,
      onSelectSegment,
      queueIdentity,
    ],
  );
  const navigationController = useMemo(
    () => new ContentEditorNavigationController(store, navigationPorts),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `configure` below passes later ports
    [store],
  );

  useEffect(() => {
    intelligenceController.configure(intelligencePorts);
    reviewController.configure(reviewPorts);
    navigationController.configure(navigationPorts);
  }, [
    intelligenceController,
    intelligencePorts,
    navigationController,
    navigationPorts,
    reviewController,
    reviewPorts,
  ]);

  useEffect(() => {
    store.groupVariants.setServices({
      validateFormat,
      runGuidelineCheck: serviceOverrides?.runGuidelineCheck,
      runGuidelineExplain: serviceOverrides?.runGuidelineExplain,
      glossaryTerms: (segmentId) => glossaryTermsForSegment(store.shellState, segmentId),
    });
  }, [
    serviceOverrides?.runGuidelineCheck,
    serviceOverrides?.runGuidelineExplain,
    store,
    stringScreenshots,
    validateFormat,
  ]);

  const layoutPersistenceController = useMemo(
    () => new ContentEditorLayoutPersistenceController(store),
    [store],
  );

  useEffect(() => {
    layoutPersistenceController.configure({ server: layoutServer });
  }, [layoutPersistenceController, layoutServer]);

  useEffect(() => {
    store.attachControllers(
      intelligenceController,
      reviewController,
      navigationController,
      layoutPersistenceController,
    );
    store.start();
    return () => store.dispose();
  }, [
    intelligenceController,
    layoutPersistenceController,
    navigationController,
    reviewController,
    store,
  ]);

  const dependencies = useMemo<ContentEditorWorkspaceDependencies>(() => {
    const sendTextToGroupVariant = (segmentId: string, text: string) => {
      const locale = store.getSegmentView(segmentId)?.targetLocale;
      return Boolean(locale && store.groupVariants.routeText(segmentId, locale, text));
    };
    // A suggestion that lacks plural forms the target needs keeps the forms already written.
    const withPluralFormsKept = (segmentId: string, suggestion: string) => {
      const segment = store.getSegmentView(segmentId);
      return segment
        ? mergePluralSuggestion(
            segment.sourceText,
            segment.messageFormat,
            segment.targetText,
            suggestion,
            segment.targetLocale,
          )
        : suggestion;
    };
    const editing: ContentEditorWorkspaceEditing = {
      onTargetChange: (segmentId: string, value: string) => {
        store.setTargetText(segmentId, value);
        const segmentToValidate = store.getSegmentView(segmentId);
        if (segmentToValidate) {
          reviewController.scheduleChecks(segmentToValidate, value);
        }
        onTargetChange?.(segmentId, value);
      },
      onUseAiSuggestion: (segmentId: string) => {
        const aiSuggestion = getAiSuggestionForSegment(store.shellState, segmentId);
        if (!aiSuggestion) {
          return;
        }
        if (!sendTextToGroupVariant(segmentId, aiSuggestion)) {
          editing.onTargetChange(segmentId, withPluralFormsKept(segmentId, aiSuggestion));
        }
        onUseAiSuggestion?.(segmentId);
      },
      onUseTmMatch: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => {
        store.firstStrings.complete("memory-match");
        if (sendTextToGroupVariant(segmentId, match.targetText)) return;
        editing.onTargetChange(segmentId, withPluralFormsKept(segmentId, match.targetText));
      },
      ...(editingOverrides?.onTreatAsImage
        ? { onTreatAsImage: editingOverrides.onTreatAsImage }
        : {}),
      ...(editingOverrides?.onTreatAsVideo
        ? { onTreatAsVideo: editingOverrides.onTreatAsVideo }
        : {}),
      ...(editingOverrides?.onRegenerateImage
        ? { onRegenerateImage: editingOverrides.onRegenerateImage }
        : {}),
      ...(editingOverrides?.onEditImage ? { onEditImage: editingOverrides.onEditImage } : {}),
      ...(editingOverrides?.onUploadImage ? { onUploadImage: editingOverrides.onUploadImage } : {}),
      ...(editingOverrides?.onUploadVisualContext
        ? {
            onUploadVisualContext: async (segmentId: string, file: File, onSent?: SentBytes) => {
              const visualContext = await editingOverrides.onUploadVisualContext?.(
                segmentId,
                file,
                onSent,
              );
              if (visualContext) {
                store.mergeSegmentIntelligence(segmentId, { visualContext });
              }
              return visualContext;
            },
          }
        : {}),
      ...(editingOverrides?.onSetMaxLength
        ? { onSetMaxLength: editingOverrides.onSetMaxLength }
        : {}),
    };

    const navigation: ContentEditorWorkspaceNavigation = {
      onSelectSegment: navigationController.selectSegment.bind(navigationController),
      onPreviousSegment: navigationController.previous.bind(navigationController),
      onNextSegment: navigationController.next.bind(navigationController),
      onPreviousUntranslatedSegment:
        navigationController.previousUntranslated.bind(navigationController),
      onNextUntranslatedSegment: navigationController.nextUntranslated.bind(navigationController),
      onReviewInSequence: () => {
        onReviewInSequence?.();
      },
    };

    const review: ContentEditorWorkspaceReview = {
      onApprove: (segmentId, targetText) => reviewController.approve(segmentId, targetText),
      ...(onSaveDraft
        ? {
            onSaveDraft: (segmentId: string, targetText: string) =>
              reviewController.saveDraft(segmentId, targetText),
          }
        : {}),
      onAddComment: (segmentId, input) => reviewController.addComment(segmentId, input),
      onResolveComment: (segmentId, commentId, options) =>
        reviewController.resolveComment(segmentId, commentId, options),
      onAskQuestion: async (segmentId: string, options?: { forceRefresh?: boolean }) => {
        await onAskQuestion?.(segmentId, options);
        const receivedFreshContext = await intelligenceController.askQuestion(segmentId, options);
        if (receivedFreshContext && generateAiRecommendation) {
          await reviewController.runReview(segmentId, { includeAi: true });
        }
      },
      onReviewWithAi: async (segmentId: string) => {
        await reviewController.runReview(segmentId, { includeAi: true });
      },
      onExplainGuideline: (segmentId, check) => reviewController.explainGuideline(segmentId, check),
      onSkip: reviewController.skip.bind(reviewController),
      ...(reviewOverrides?.onAddToIssueSheet
        ? {
            onAddToIssueSheet: (segmentId: string) =>
              reviewOverrides.onAddToIssueSheet?.(segmentId, {
                onQueryCreated: () => store.firstStrings.complete("query"),
              }),
          }
        : {}),
      ...(reviewOverrides?.onSetLocked
        ? {
            onSetLocked: (segmentIds: string[], isLocked: boolean) =>
              reviewController.setLocked(segmentIds, isLocked),
          }
        : {}),
    };

    return {
      navigation,
      editing,
      review,
      services: {
        generateAiRecommendation,
        lookupSegmentConcordance,
        lookupSyncedGlossaryTerms,
        validateFormat,
        runQaChecks,
        stringScreenshots,
        nearbyStrings,
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the overrides it reads are listed
  }, [
    editingOverrides?.onRegenerateImage,
    editingOverrides?.onEditImage,
    editingOverrides?.onSetMaxLength,
    editingOverrides?.onTreatAsImage,
    editingOverrides?.onTreatAsVideo,
    editingOverrides?.onUploadImage,
    editingOverrides?.onUploadVisualContext,
    generateAiRecommendation,
    intelligenceController,
    lookupSegmentConcordance,
    lookupSyncedGlossaryTerms,
    navigationController,
    nearbyStrings,
    onAskQuestion,
    onReviewInSequence,
    onSaveDraft,
    onTargetChange,
    onUseAiSuggestion,
    runQaChecks,
    reviewController,
    reviewOverrides?.onAddToIssueSheet,
    reviewOverrides?.onSetLocked,
    store,
    stringScreenshots,
    validateFormat,
  ]);

  const handleQueueFilterChange = useCallback(
    (filter: ContentEditorQueueFilter) => {
      navigationController.cancelPendingAdvance();
      if (onQueueFilterChange) {
        onQueueFilterChange(filter);
        return;
      }

      store.setQueueFilter(filter);
    },
    [navigationController, onQueueFilterChange, store],
  );

  const handleBulkApprove = useCallback(() => reviewController.bulkApprove(), [reviewController]);
  const handleBulkSkip = useCallback(() => reviewController.bulkSkip(), [reviewController]);
  const handleBulkHide = useCallback(() => reviewController.bulkHide(), [reviewController]);
  const handleBulkUnhide = useCallback(() => reviewController.bulkUnhide(), [reviewController]);
  const handleBulkLock = useCallback(() => reviewController.bulkLock(), [reviewController]);
  const handleBulkUnlock = useCallback(() => reviewController.bulkUnlock(), [reviewController]);
  const handleBulkApproveSource = useCallback(
    () => reviewController.bulkApproveSource(),
    [reviewController],
  );
  const handleSetLocked = useCallback(
    (segmentIds: string[], isLocked: boolean) => reviewController.setLocked(segmentIds, isLocked),
    [reviewController],
  );

  const resolvedBuildSegmentShareUrl = useMemo(() => {
    if (buildSegmentShareUrl) {
      return buildSegmentShareUrl;
    }

    if (typeof window === "undefined") {
      return undefined;
    }

    return (segment: ContentEditorSegment) =>
      buildCatSegmentShareUrl({
        baseUrl: window.location.href,
        segmentId: segment.id,
        segmentKey: segment.key,
      });
  }, [buildSegmentShareUrl]);

  return {
    shell: store.shellState,
    queueSegments: store.queuePanelSegments,
    selectedSegment: store.selectedSegmentView ?? null,
    dependencies,
    dirtySegmentIds: store.segments.dirtySegmentIds,
    queueFilter: store.queue.filter,
    handleQueueFilterChange,
    handleBulkApprove,
    handleBulkSkip,
    handleBulkHide,
    handleBulkUnhide,
    handleBulkLock,
    handleBulkUnlock,
    handleBulkApproveSource,
    handleSetLocked,
    resolvedBuildSegmentShareUrl,
    canLookupContext,
    canLoadVisualContext,
    canUseAiRecommendation,
    handleReloadConcordance: (segmentId: string) =>
      intelligenceController.reloadConcordance(segmentId),
    handleLoadVisualContextPreview: (revisionId: string) =>
      intelligenceController.loadVisualContextPreview(revisionId),
    handleLoadVisualContextVideo: (revisionId: string, targetLocale: string) =>
      intelligenceController.loadVisualContextVideo(revisionId, targetLocale),
  };
}
