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
import { reaction, type IReactionDisposer } from "mobx";
import type { IntlShape } from "react-intl";

import {
  contentEditorIntelligencePanelMessages,
  contentEditorWorkspaceContainerMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import type {
  ContentEditorVisualContextPreviewError,
  ContentEditorVisualContextVideoLoader,
} from "@/packages/content-editor/previewing-strings/preview-loaders";
import type {
  ContentEditorSegmentConcordanceResult,
  ContentEditorWorkspaceServices,
} from "@/components/content-editor/shared/dependencies";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { ApiResponseError } from "@/lib/api-error";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  readHtmlPreviewBundle,
  type HtmlPreviewBundle,
} from "@/lib/visual-context/html-preview-bundle";

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import {
  concordanceFailedCheckId,
  contextLookupFailedCheckId,
} from "./content-editor-lookup-failure-checks";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";

/** What the controller fetches for a string, keyed by the views that show it. */
export type ContentEditorIntelligenceFetch = "concordance" | "agentContext" | "visualContext";

/**
 * The views that show each fetch. Concordance also feeds the glossary highlights and
 * guidance around the editing surfaces, so those surfaces need it as well as TM.
 */
export const CONTENT_EDITOR_INTELLIGENCE_FETCH_VIEWS: Record<
  ContentEditorIntelligenceFetch,
  readonly ContentEditorViewId[]
> = {
  concordance: ["tm", "segment", "grid", "file-preview"],
  agentContext: ["key"],
  visualContext: ["visual"],
};

/** Whether any visible view shows `fetch`. */
export function isContentEditorIntelligenceFetchVisible(
  fetch: ContentEditorIntelligenceFetch,
  visibleViews: ReadonlySet<ContentEditorViewId>,
) {
  return CONTENT_EDITOR_INTELLIGENCE_FETCH_VIEWS[fetch].some((view) => visibleViews.has(view));
}

/**
 * HTML preview bundles kept in memory, most recently used last. Revisions are immutable, so a
 * reviewer switching stories or viewports reuses them; a few cover that without holding
 * every bundle the session has opened.
 */
export const CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE = 6;

/** Terms that change closer together than this are answered with one lookup. */
export const GLOSSARY_REFRESH_DELAY_MS = 1000;

/** How long to wait before repeating a lookup that got no answer, so the cause can pass. */
export const CONCORDANCE_RETRY_DELAY_MS = 1000;

type PreviewBundleResult = Result<HtmlPreviewBundle, ContentEditorVisualContextPreviewError>;

export interface ContentEditorIntelligenceControllerPorts {
  intl: IntlShape;
  services?: ContentEditorWorkspaceServices;
}

/** Workspace surface the intelligence controller may read and change. */
export type ContentEditorIntelligenceWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  | "beginConcordanceLoad"
  | "beginContextLookup"
  | "clearAgentContexts"
  | "endConcordanceLoad"
  | "endContextLookup"
  | "fileScopeGeneration"
  | "getSegmentView"
  | "intelligenceState"
  | "isFileScopeCurrent"
  | "mergeSegmentIntelligence"
  | "queue"
  | "removeFormatCheck"
  | "revealAgentContext"
  | "setVisualContextLoading"
  | "upsertFormatCheck"
  | "visibleViews"
>;

export class ContentEditorIntelligenceController {
  private ports: ContentEditorIntelligenceControllerPorts;
  private loadedSegmentIds = new Set<string>();
  private concordanceAttempts = new Set<string>();
  private contextAttempts = new Set<string>();
  private contextGeneration = 0;
  private visualContextAttempts = new Set<string>();
  private inFlight = new Map<string, Promise<ContentEditorSegmentConcordanceResult | undefined>>();
  private concordanceGenerationBySegmentId = new Map<string, number>();
  private visualContextLoadingSegmentId: string | null = null;
  private previewBundles = new Map<string, Promise<PreviewBundleResult>>();
  private disposed = false;
  private visibleViewsDisposer?: IReactionDisposer;
  private syncedGlossary?: ContentEditorWorkspaceServices["lookupSyncedGlossaryTerms"];
  private glossaryRefresh?: ReturnType<typeof setTimeout>;
  /** Goes up when terms change, so that an answer from before it does not count as loaded. */
  private glossaryVersion = 0;

  constructor(
    private readonly workspace: ContentEditorIntelligenceWorkspace,
    ports: ContentEditorIntelligenceControllerPorts,
  ) {
    this.ports = ports;
    this.syncedGlossary = ports.services?.lookupSyncedGlossaryTerms;
  }

  configure(ports: ContentEditorIntelligenceControllerPorts) {
    const previousServices = this.ports.services;
    this.ports = ports;
    if (previousServices?.lookupSegmentConcordance !== ports.services?.lookupSegmentConcordance) {
      this.loadedSegmentIds.clear();
      this.concordanceAttempts.clear();
      for (const segmentId of this.inFlight.keys()) {
        this.nextConcordanceGeneration(segmentId);
        this.workspace.endConcordanceLoad(segmentId);
      }
      this.inFlight.clear();
    }
    this.followSyncedGlossary();
    if (previousServices?.lookupSegmentContext !== ports.services?.lookupSegmentContext) {
      this.invalidateContextLookupGeneration();
      if (this.visibleViewsDisposer) {
        this.showVisibleViews(this.workspace.queue.selectedSegmentId, this.workspace.visibleViews);
      }
    }
    if (
      previousServices?.lookupSegmentVisualContext !== ports.services?.lookupSegmentVisualContext
    ) {
      this.visualContextAttempts.clear();
    }
    if (previousServices?.loadVisualContextPreview !== ports.services?.loadVisualContextPreview) {
      this.previewBundles.clear();
    }
  }

  start() {
    this.disposed = false;
    this.visibleViewsDisposer?.();
    // Fetch when a view becomes visible for the string; hidden views fetch nothing.
    // Attempts are remembered per string, so reopening a view doesn't fetch again.
    this.visibleViewsDisposer = reaction(
      () => {
        const segmentId = this.workspace.queue.selectedSegmentId;
        return {
          segmentId,
          hasSegment: Boolean(segmentId && this.workspace.getSegmentView(segmentId)),
          visibleViews: this.workspace.visibleViews,
        };
      },
      ({ segmentId, hasSegment, visibleViews }) => {
        if (hasSegment) {
          this.showVisibleViews(segmentId, visibleViews);
        }
      },
      {
        fireImmediately: true,
        // visibleViews is a computed that keeps its set while the views are the same.
        equals: (a, b) =>
          a.segmentId === b.segmentId &&
          a.hasSegment === b.hasSegment &&
          a.visibleViews === b.visibleViews,
      },
    );
  }

  dispose() {
    this.disposed = true;
    this.visibleViewsDisposer?.();
    this.visibleViewsDisposer = undefined;
    clearTimeout(this.glossaryRefresh);
    this.glossaryRefresh = undefined;
    this.inFlight.clear();
    this.previewBundles.clear();
  }

  /** Fetches, for one string, what the visible views show and nothing else. */
  showVisibleViews(segmentId: string, visibleViews: ReadonlySet<ContentEditorViewId>) {
    if (isContentEditorIntelligenceFetchVisible("concordance", visibleViews)) {
      this.ensureConcordance(segmentId);
    }
    if (isContentEditorIntelligenceFetchVisible("agentContext", visibleViews)) {
      this.ensureCachedAgentContext(segmentId);
    }
    if (isContentEditorIntelligenceFetchVisible("visualContext", visibleViews)) {
      this.ensureVisualContext(segmentId);
    }
  }

  invalidateFileScope() {
    this.invalidateContextLookupGeneration();
    this.concordanceAttempts.clear();
    this.visualContextAttempts.clear();
    this.loadedSegmentIds.clear();
    for (const segmentId of this.inFlight.keys()) {
      this.nextConcordanceGeneration(segmentId);
      this.workspace.endConcordanceLoad(segmentId);
    }
    this.inFlight.clear();
    this.workspace.setVisualContextLoading(false);
    this.visualContextLoadingSegmentId = null;
  }

  async loadConcordance(
    segmentId: string,
  ): Promise<ContentEditorSegmentConcordanceResult | undefined> {
    const lookup = this.ports.services?.lookupSegmentConcordance;
    if (!lookup) {
      return undefined;
    }
    if (this.loadedSegmentIds.has(segmentId)) {
      const intelligence =
        this.workspace.intelligenceState.bySegment[segmentId] ??
        this.workspace.intelligenceState.fileIntelligence;
      return {
        glossaryTerms: intelligence.glossaryTerms ?? [],
        glossaryConcepts: intelligence.glossaryConcepts,
        translationMemoryMatches: intelligence.translationMemoryMatches ?? [],
        translationMemoryFragments: intelligence.translationMemoryFragments,
      };
    }

    const existing = this.inFlight.get(segmentId);
    if (existing) {
      return existing;
    }

    const segment = this.workspace.getSegmentView(segmentId);
    if (!segment) {
      return undefined;
    }

    const generation = this.nextConcordanceGeneration(segmentId);
    const { glossaryVersion } = this;
    const promise = (async () => {
      this.workspace.beginConcordanceLoad(segmentId);
      try {
        const concordance = await this.lookUpConcordance(lookup, segment, generation);
        if (this.disposed || !this.isCurrentConcordanceGeneration(segmentId, generation)) {
          return undefined;
        }
        this.markConcordanceLoaded(segmentId, glossaryVersion);
        this.workspace.mergeSegmentIntelligence(segmentId, concordance);
        this.workspace.removeFormatCheck(segmentId, concordanceFailedCheckId(segmentId));
        return concordance;
      } catch (error) {
        if (!this.disposed && this.isCurrentConcordanceGeneration(segmentId, generation)) {
          const glossaryTerms = this.ports.services?.lookupSyncedGlossaryTerms?.(segment);
          const shown = this.workspace.intelligenceState.bySegment[segmentId]?.glossaryTerms;
          if (glossaryTerms && !shown?.length)
            this.workspace.mergeSegmentIntelligence(segmentId, { glossaryTerms });
          this.workspace.upsertFormatCheck(segmentId, {
            id: concordanceFailedCheckId(segmentId),
            label: this.ports.intl.formatMessage(
              contentEditorWorkspaceContainerMessages.concordanceSearchLabel,
            ),
            status: "fail",
            message:
              error instanceof Error
                ? error.message
                : this.ports.intl.formatMessage(
                    contentEditorWorkspaceContainerMessages.concordanceSearchFailed,
                  ),
            category: "qa",
          });
        }
        return undefined;
      } finally {
        if (this.isCurrentConcordanceGeneration(segmentId, generation)) {
          this.workspace.endConcordanceLoad(segmentId);
          this.inFlight.delete(segmentId);
        }
      }
    })();
    this.inFlight.set(segmentId, promise);
    return promise;
  }

  async reloadConcordance(segmentId: string) {
    this.nextConcordanceGeneration(segmentId);
    this.loadedSegmentIds.delete(segmentId);
    this.concordanceAttempts.delete(segmentId);
    this.inFlight.delete(segmentId);
    return this.loadConcordance(segmentId);
  }

  /**
   * The memory learned the translation of a string that was just approved. Matches loaded before
   * that are out of date for it and for every string with the same source text. The open string is
   * looked up again now, and the others when they are next selected.
   */
  forgetMemoryMatches(approvedSegmentId: string, sourceText: string) {
    for (const segmentId of this.concordanceGenerationBySegmentId.keys()) {
      const segment = this.workspace.getSegmentView(segmentId);
      if (segmentId !== approvedSegmentId && segment?.sourceText !== sourceText) continue;
      if (segmentId === this.workspace.queue.selectedSegmentId) {
        this.loadedSegmentIds.delete(segmentId);
        if (this.inFlight.has(segmentId)) void this.reloadConcordance(segmentId);
        else void this.refreshConcordance(segmentId);
        continue;
      }
      this.nextConcordanceGeneration(segmentId);
      this.loadedSegmentIds.delete(segmentId);
      this.concordanceAttempts.delete(segmentId);
      if (this.inFlight.delete(segmentId)) this.workspace.endConcordanceLoad(segmentId);
      // The old matches would show for a moment when the string is opened again.
      if (segment) {
        this.workspace.mergeSegmentIntelligence(segmentId, { translationMemoryMatches: [] });
      }
    }
  }

  ensureConcordance(segmentId: string) {
    if (
      !this.ports.services?.lookupSegmentConcordance ||
      this.concordanceAttempts.has(segmentId) ||
      !this.workspace.getSegmentView(segmentId)
    ) {
      return;
    }

    this.concordanceAttempts.add(segmentId);
    void this.loadConcordance(segmentId);
  }

  /** Fetches everything the Details stack shows for one string. */
  panelVisible(segmentId: string) {
    this.ensureConcordance(segmentId);
    this.ensureCachedAgentContext(segmentId);
    this.ensureVisualContext(segmentId);
  }

  private ensureCachedAgentContext(segmentId: string) {
    const segment = this.workspace.getSegmentView(segmentId);
    const lookupSegmentContext = this.ports.services?.lookupSegmentContext;
    if (
      !segment ||
      !lookupSegmentContext ||
      this.workspace.intelligenceState.bySegment[segmentId]?.agentContext !== undefined ||
      this.contextAttempts.has(segmentId)
    ) {
      return;
    }

    const contextGeneration = this.contextGeneration;
    this.contextAttempts.add(segmentId);
    void lookupSegmentContext(segment, { cachedOnly: true })
      .then((agentContext) => {
        if (
          this.disposed ||
          contextGeneration !== this.contextGeneration ||
          !agentContext?.trim()
        ) {
          return;
        }
        this.workspace.mergeSegmentIntelligence(segmentId, { agentContext });
        this.workspace.revealAgentContext(segmentId);
        this.workspace.removeFormatCheck(segmentId, contextLookupFailedCheckId(segmentId));
      })
      .catch(() => undefined);
  }

  private ensureVisualContext(segmentId: string) {
    const segment = this.workspace.getSegmentView(segmentId);
    const lookupSegmentVisualContext = this.ports.services?.lookupSegmentVisualContext;
    if (!segment || !lookupSegmentVisualContext) {
      return;
    }
    if (this.workspace.intelligenceState.bySegment[segmentId]?.visualContext) {
      this.workspace.setVisualContextLoading(false);
      this.visualContextLoadingSegmentId = null;
      return;
    }
    if (this.visualContextAttempts.has(segmentId)) {
      return;
    }

    this.visualContextAttempts.add(segmentId);
    this.workspace.setVisualContextLoading(true);
    this.visualContextLoadingSegmentId = segmentId;
    const fileScopeGeneration = this.workspace.fileScopeGeneration;
    void lookupSegmentVisualContext(segment)
      .then((visualContext) => {
        if (!this.disposed && this.workspace.isFileScopeCurrent(fileScopeGeneration)) {
          this.workspace.mergeSegmentIntelligence(segmentId, { visualContext });
        }
      })
      .catch(() => {
        if (!this.disposed && this.workspace.isFileScopeCurrent(fileScopeGeneration)) {
          this.workspace.upsertFormatCheck(segmentId, {
            id: `visual-context-failed-${segmentId}`,
            label: this.ports.intl.formatMessage(contentEditorIntelligencePanelMessages.panelTitle),
            status: "warn",
            message: this.ports.intl.formatMessage(
              contentEditorWorkspaceContainerMessages.visualContextLoadFailed,
            ),
            category: "qa",
          });
        }
      })
      .finally(() => {
        if (
          segmentId === this.visualContextLoadingSegmentId &&
          this.workspace.isFileScopeCurrent(fileScopeGeneration)
        ) {
          this.workspace.setVisualContextLoading(false);
          this.visualContextLoadingSegmentId = null;
        }
      });
  }

  /**
   * Loads an HTML capture revision for the rendered preview. Concurrent and repeated loads of
   * a revision share one download; a failed load is forgotten, so the next one tries again.
   */
  loadVisualContextPreview(revisionId: string): Promise<PreviewBundleResult> {
    const cached = this.previewBundles.get(revisionId);
    if (cached) {
      this.previewBundles.delete(revisionId);
      this.previewBundles.set(revisionId, cached);
      return cached;
    }
    const load = this.ports.services?.loadVisualContextPreview;
    if (!load) {
      return Promise.resolve(err({ code: "unavailable" }));
    }

    const promise = (async (): Promise<PreviewBundleResult> => {
      let bundle: Blob;
      try {
        bundle = await load(revisionId);
      } catch {
        return err({ code: "load_failed" });
      }
      return readHtmlPreviewBundle(bundle);
    })();
    this.previewBundles.set(revisionId, promise);
    while (this.previewBundles.size > CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE) {
      const oldest = this.previewBundles.keys().next().value;
      if (oldest === undefined) break;
      this.previewBundles.delete(oldest);
    }
    void promise.then((result) => {
      if (isErr(result) && this.previewBundles.get(revisionId) === promise) {
        this.previewBundles.delete(revisionId);
      }
    });
    return promise;
  }

  /**
   * Loads a video capture revision. Nothing is kept: its links expire, so trying again must
   * get new ones.
   */
  async loadVisualContextVideo(
    revisionId: string,
    targetLocale: string,
  ): ReturnType<ContentEditorVisualContextVideoLoader> {
    const load = this.ports.services?.loadVisualContextVideo;
    if (!load) return err({ code: "unavailable" });
    try {
      return ok(await load(revisionId, targetLocale));
    } catch {
      return err({ code: "load_failed" });
    }
  }

  async askQuestion(segmentId: string, options?: { forceRefresh?: boolean }): Promise<boolean> {
    const lookup = this.ports.services?.lookupSegmentContext;
    if (!lookup) {
      return false;
    }
    const segment = this.workspace.getSegmentView(segmentId);
    if (!segment) {
      return false;
    }
    const existingAgentContext =
      this.workspace.intelligenceState.bySegment[segmentId]?.agentContext;
    const contextGeneration = this.contextGeneration;
    this.workspace.revealAgentContext(segmentId);
    if (existingAgentContext?.trim() && !options?.forceRefresh) {
      return false;
    }

    this.workspace.beginContextLookup(segmentId);
    try {
      const agentContext = await lookup(segment, {
        forceRefresh: options?.forceRefresh === true,
      });
      if (this.disposed || contextGeneration !== this.contextGeneration) {
        return false;
      }
      this.workspace.removeFormatCheck(segmentId, contextLookupFailedCheckId(segmentId));
      this.workspace.mergeSegmentIntelligence(segmentId, { agentContext });
      return Boolean(agentContext?.trim());
    } catch (error) {
      if (!this.disposed && contextGeneration === this.contextGeneration) {
        this.workspace.upsertFormatCheck(segmentId, {
          id: contextLookupFailedCheckId(segmentId),
          label: this.ports.intl.formatMessage(
            contentEditorWorkspaceContainerMessages.contextLookupLabel,
          ),
          status: "fail",
          message:
            error instanceof Error
              ? error.message
              : this.ports.intl.formatMessage(
                  contentEditorWorkspaceContainerMessages.contextLookupFailed,
                ),
          category: "qa",
        });
      }
      return false;
    } finally {
      if (contextGeneration === this.contextGeneration) {
        this.workspace.endContextLookup(segmentId);
      }
    }
  }

  /** Looks strings up again after a term changed on the server. */
  private followSyncedGlossary() {
    const lookup = this.ports.services?.lookupSyncedGlossaryTerms;
    // Without one, sync is down. The next one is new too, for what changed in the meantime.
    if (!lookup || lookup === this.syncedGlossary) return;
    this.syncedGlossary = lookup;
    // The first one too: a term can change after a string was looked up and before sync is ready.
    const hasLookedUp = this.concordanceGenerationBySegmentId.size > 0;
    if (!hasLookedUp || this.disposed) return;
    this.glossaryRefresh ??= setTimeout(() => {
      this.glossaryRefresh = undefined;
      const { selectedSegmentId } = this.workspace.queue;
      // The other strings are looked up again when they are next selected.
      this.glossaryVersion += 1;
      this.loadedSegmentIds.clear();
      this.concordanceAttempts.clear();
      if (this.inFlight.has(selectedSegmentId)) {
        void this.reloadConcordance(selectedSegmentId);
      } else if (this.concordanceGenerationBySegmentId.has(selectedSegmentId)) {
        void this.refreshConcordance(selectedSegmentId);
      }
    }, GLOSSARY_REFRESH_DELAY_MS);
  }

  /** Reads a string's matches again without showing that it does, and keeps the old ones on failure. */
  private async refreshConcordance(segmentId: string) {
    const lookup = this.ports.services?.lookupSegmentConcordance;
    const segment = this.workspace.getSegmentView(segmentId);
    if (!lookup || !segment) return;
    this.concordanceAttempts.add(segmentId);
    const generation = this.nextConcordanceGeneration(segmentId);
    const { glossaryVersion } = this;
    const concordance = await this.lookUpConcordance(lookup, segment, generation).catch(
      () => undefined,
    );
    if (this.disposed || !this.isCurrentConcordanceGeneration(segmentId, generation)) return;
    if (!concordance) {
      this.concordanceAttempts.delete(segmentId);
      return;
    }
    this.markConcordanceLoaded(segmentId, glossaryVersion);
    this.workspace.mergeSegmentIntelligence(segmentId, concordance);
    this.workspace.removeFormatCheck(segmentId, concordanceFailedCheckId(segmentId));
  }

  /**
   * Asks once more when the network or the server gave no answer, as when the person changes Wi-Fi.
   * Without one, the string looks as if it had no terms. A refused lookup is not repeated.
   */
  private async lookUpConcordance(
    lookup: (segment: ContentEditorSegment) => Promise<ContentEditorSegmentConcordanceResult>,
    segment: ContentEditorSegment,
    generation: number,
  ) {
    try {
      return await lookup(segment);
    } catch (error) {
      // A TypeError is what fetch throws without a response.
      const unanswered =
        error instanceof TypeError || (error instanceof ApiResponseError && error.status >= 500);
      if (!unanswered) throw error;
      await new Promise((resolve) => setTimeout(resolve, CONCORDANCE_RETRY_DELAY_MS));
      if (this.disposed || !this.isCurrentConcordanceGeneration(segment.id, generation)) {
        throw error;
      }
      return lookup(segment);
    }
  }

  private markConcordanceLoaded(segmentId: string, glossaryVersion: number) {
    if (glossaryVersion === this.glossaryVersion) this.loadedSegmentIds.add(segmentId);
  }

  private nextConcordanceGeneration(segmentId: string) {
    const generation = (this.concordanceGenerationBySegmentId.get(segmentId) ?? 0) + 1;
    this.concordanceGenerationBySegmentId.set(segmentId, generation);
    return generation;
  }

  private isCurrentConcordanceGeneration(segmentId: string, generation: number) {
    return this.concordanceGenerationBySegmentId.get(segmentId) === generation;
  }

  private invalidateContextLookupGeneration() {
    this.contextAttempts.clear();
    // clearAgentContexts resets contextLoadingSegmentIds; increment invalidates in-flight
    // askQuestion handlers whose finally blocks skip endContextLookup on stale generations.
    this.workspace.clearAgentContexts();
    this.contextGeneration += 1;
  }
}
