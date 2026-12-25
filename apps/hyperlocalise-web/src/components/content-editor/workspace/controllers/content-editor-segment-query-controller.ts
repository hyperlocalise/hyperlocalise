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
import {
  QueriesObserver,
  QueryObserver,
  type FetchQueryOptions,
  type QueryClient,
  type QueryKey,
  type QueryObserverOptions,
  type QueryObserverResult,
} from "@tanstack/react-query";
import { action, reaction, type IReactionDisposer } from "mobx";

import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";

import type {
  ContentEditorWorkspaceOrchestrator,
  WorkspaceControllerLifecycle,
} from "../content-editor-workspace-orchestrator";
import { isSegmentTargetQuerySettledWithoutData } from "../content-editor-workspace-segment-target-query-status";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";

type SegmentTarget = ProjectFileContentEditorTranslation | null;
type SegmentComments = ProjectFileContentEditorComment[];

type SegmentTargetQueryOptions = QueryObserverOptions<
  SegmentTarget,
  Error,
  SegmentTarget,
  SegmentTarget,
  QueryKey
>;
type SegmentCommentsQueryOptions = QueryObserverOptions<
  SegmentComments,
  Error,
  SegmentComments,
  SegmentComments,
  QueryKey
>;

/** Views that don't read the selected string's own target and comments. */
/** Waits for the selection to settle before reading the neighbours' comments. */
const NEIGHBOUR_COMMENTS_PREFETCH_DELAY_MS = 250;

const MULTILINGUAL_ONLY_VIEWS: ReadonlySet<ContentEditorViewId> = new Set([
  "multilingual",
  "files",
]);

/**
 * What the page supplies: the query client and how to build each segment's queries. These
 * come from React (intl, API clients, the loaded queue page), so the page sets them in an
 * effect. Everything selection-driven is read from the workspace.
 */
export type ContentEditorSegmentQueryPorts = {
  queryClient: QueryClient;
  /**
   * The file and locale these ports were built for. The workspace can switch file (and
   * select the new file's string) before React hands over the new ports; until they
   * match, nothing is observed, so no string is requested with another file's path.
   */
  fileScopeKey?: string;
  /** False until the file is loaded and its scope matches the workspace. */
  enabled: boolean;
  /** The selected row and its neighbours in the loaded queue page. */
  adjacentSegmentIds: (selectedSegmentId: string) => readonly string[];
  targetQuery: (
    segmentId: string,
    options: { enabled: boolean; priority?: boolean },
  ) => SegmentTargetQueryOptions;
  commentsQuery: (segmentId: string, options: { enabled: boolean }) => SegmentCommentsQueryOptions;
};

export type ContentEditorSegmentQueryWorkspace = Pick<
  ContentEditorWorkspaceOrchestrator,
  | "applySegmentComments"
  | "applySegmentTarget"
  | "clearSegmentTargetLoadFailed"
  | "fileScopeGeneration"
  | "fileScopeKey"
  | "findSegmentIdByKeyOrId"
  | "layout"
  | "markSegmentTargetLoadFailed"
  | "queue"
  | "segments"
  | "setCommentsLoading"
  | "setQueueTargetLoadingSegmentIds"
  | "setSegmentTargetLoading"
  | "showsFileViewFields"
  | "showsGrid"
  | "showsMultilingual"
  | "ui"
>;

type SyncPlan = {
  ports: ContentEditorSegmentQueryPorts;
  enabled: boolean;
  selectedSegmentId: string | null;
  neighbourSegmentIds: readonly string[];
};

function planEquals(left: SyncPlan | null, right: SyncPlan | null) {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.ports === right.ports &&
    left.enabled === right.enabled &&
    left.selectedSegmentId === right.selectedSegmentId &&
    left.neighbourSegmentIds.length === right.neighbourSegmentIds.length &&
    left.neighbourSegmentIds.every(
      (segmentId, index) => right.neighbourSegmentIds[index] === segmentId,
    )
  );
}

/**
 * Observes the selected segment's target and comments, and the targets of the rows around
 * it or on screen, in the query cache, and applies each result to the workspace in one MobX action.
 *
 * Selection changes reach the queries through a MobX reaction, not a React render, so a
 * new selection's cached target, comments and loading flags land in the same update as
 * the selection itself.
 */
export class ContentEditorSegmentQueryController implements WorkspaceControllerLifecycle {
  private ports: ContentEditorSegmentQueryPorts | null = null;

  private plan: SyncPlan | null = null;
  private client: QueryClient | undefined;
  private selectedTarget: QueryObserver<SegmentTarget, Error> | undefined;
  private selectedComments: QueryObserver<SegmentComments, Error> | undefined;
  private neighbourTargets: QueriesObserver | undefined;
  private unsubscribers: Array<() => void> = [];
  private commentsPrefetchTimer: ReturnType<typeof setTimeout> | undefined;
  private disposePlanReaction: IReactionDisposer | undefined;
  /** Set while options change: observers notify synchronously, and one apply follows. */
  private isSyncing = false;
  private appliedGeneration: number | undefined;
  private appliedSelectedTarget: { segmentId: string; data: SegmentTarget } | undefined;
  private appliedComments: { segmentId: string; data: SegmentComments } | undefined;
  private appliedNeighbourTargets = new Map<string, SegmentTarget>();
  private loadingSegmentId: string | null = null;

  constructor(private readonly workspace: ContentEditorSegmentQueryWorkspace) {}

  /** The latest React-owned inputs. `null` stops observing until the next ports. */
  configure(ports: ContentEditorSegmentQueryPorts | null) {
    this.ports = ports;
    if (this.disposePlanReaction) {
      this.sync(this.readPlan());
    }
  }

  start() {
    this.disposePlanReaction?.();
    // Selection, layout and viewport changes reach the queries here, without a render.
    this.disposePlanReaction = reaction(
      () => this.readPlan(),
      (plan) => this.sync(plan),
      {
        equals: planEquals,
        fireImmediately: true,
      },
    );
  }

  dispose() {
    clearTimeout(this.commentsPrefetchTimer);
    this.disposePlanReaction?.();
    this.disposePlanReaction = undefined;
    this.teardownObservers();
    this.plan = null;
  }

  /** The store was reset for a new file or locale: every result applies again. */
  invalidateFileScope() {
    this.forgetApplied();
  }

  /**
   * Reads one string's target, from the cache when it is there. Bulk actions use it for ticked
   * rows the list has not drawn yet, whose translations nothing else has asked for.
   */
  async loadTarget(segmentId: string) {
    const { ports, workspace } = this;
    if (
      !ports ||
      (ports.fileScopeKey !== undefined && ports.fileScopeKey !== workspace.fileScopeKey)
    ) {
      return;
    }
    const generation = workspace.fileScopeGeneration;
    const target = await ports.queryClient.fetchQuery(
      ports.targetQuery(segmentId, { enabled: true }) as FetchQueryOptions<SegmentTarget, Error>,
    );
    if (workspace.fileScopeGeneration === generation) {
      workspace.applySegmentTarget(segmentId, target);
    }
  }

  private readPlan(): SyncPlan | null {
    const { workspace } = this;
    // Read the workspace before the ports: a reaction that started without ports must
    // still track the selection, or it never runs again.
    // The all-languages grid loads its own translations: skip the per-string queries while
    // nothing else on screen reads the selected string.
    const multilingualOnly =
      workspace.showsMultilingual &&
      workspace.layout.visibleViews.every((view) => MULTILINGUAL_ONLY_VIEWS.has(view));
    const rawSelectedId = workspace.queue.selectedSegmentId;
    const selectedSegmentId = rawSelectedId
      ? (workspace.findSegmentIdByKeyOrId(rawSelectedId) ?? rawSelectedId)
      : null;
    const showsGrid = workspace.showsGrid;
    // The grid's rows are among the file's strings.
    const onScreenIds = workspace.showsFileViewFields
      ? workspace.queue.segments.map((segment) => segment.id)
      : showsGrid
        ? workspace.ui.loadSideBySideSegmentIds
        : undefined;
    const workspaceFileScopeKey = workspace.fileScopeKey;

    const ports = this.ports;
    if (!ports) {
      return null;
    }
    if (ports.fileScopeKey !== undefined && ports.fileScopeKey !== workspaceFileScopeKey) {
      return { ports, enabled: false, selectedSegmentId: null, neighbourSegmentIds: [] };
    }

    const candidateIds = onScreenIds ?? ports.adjacentSegmentIds(rawSelectedId);
    const neighbourSegmentIds = [
      ...new Set(
        candidateIds
          .map((segmentId) => workspace.findSegmentIdByKeyOrId(segmentId) ?? segmentId)
          .filter((segmentId) => segmentId.trim().length > 0),
      ),
    ];

    return {
      ports,
      enabled: ports.enabled && !multilingualOnly,
      selectedSegmentId,
      neighbourSegmentIds,
    };
  }

  private sync(plan: SyncPlan | null) {
    if (!plan) {
      this.teardownObservers();
      this.plan = null;
      return;
    }
    if (planEquals(this.plan, plan) && this.selectedTarget) {
      return;
    }

    const { ports } = plan;
    const selectedId = plan.selectedSegmentId ?? "";
    const selectedEnabled = plan.enabled && Boolean(plan.selectedSegmentId);
    const neighboursEnabled = plan.enabled && plan.neighbourSegmentIds.length > 0;
    const targetOptions = ports.targetQuery(selectedId, {
      enabled: selectedEnabled,
      priority: true,
    });
    const commentsOptions = ports.commentsQuery(selectedId, { enabled: selectedEnabled });
    const neighbourOptions = plan.neighbourSegmentIds.map((segmentId) =>
      ports.targetQuery(segmentId, { enabled: neighboursEnabled }),
    );

    this.isSyncing = true;
    try {
      if (this.client !== ports.queryClient) {
        this.teardownObservers();
      }
      this.plan = plan;
      if (!this.selectedTarget || !this.selectedComments || !this.neighbourTargets) {
        this.client = ports.queryClient;
        this.selectedTarget = new QueryObserver(ports.queryClient, targetOptions);
        this.selectedComments = new QueryObserver(ports.queryClient, commentsOptions);
        this.neighbourTargets = new QueriesObserver(
          ports.queryClient,
          neighbourOptions as QueryObserverOptions[],
        );
        // Subscribing starts any fetch the options call for.
        this.unsubscribers = [
          this.selectedTarget.subscribe(this.handleQueryUpdate),
          this.selectedComments.subscribe(this.handleQueryUpdate),
          this.neighbourTargets.subscribe(this.handleQueryUpdate),
        ];
      } else {
        this.selectedTarget.setOptions(targetOptions);
        this.selectedComments.setOptions(commentsOptions);
        this.neighbourTargets.setQueries(neighbourOptions as QueryObserverOptions[]);
      }
    } finally {
      this.isSyncing = false;
    }

    this.applyResults();
    this.prefetchNeighbourComments(plan);
  }

  /**
   * Reads the comments of the strings either side of the selection once it settles, so
   * moving to the next string shows its comments without a loading state.
   */
  private prefetchNeighbourComments(plan: SyncPlan) {
    clearTimeout(this.commentsPrefetchTimer);
    const selectedId = plan.selectedSegmentId;
    if (!plan.enabled || !selectedId) return;
    const { ports } = plan;
    this.commentsPrefetchTimer = setTimeout(() => {
      for (const segmentId of ports.adjacentSegmentIds(selectedId)) {
        if (segmentId === selectedId) continue;
        void ports.queryClient.prefetchQuery(ports.commentsQuery(segmentId, { enabled: true }));
      }
    }, NEIGHBOUR_COMMENTS_PREFETCH_DELAY_MS);
  }

  /** Observers notify outside MobX when a fetch starts or settles. */
  private readonly handleQueryUpdate = () => {
    if (!this.isSyncing) {
      this.applyResults();
    }
  };

  /** Applies every observed result in one action: data first, then loading and failure flags. */
  private readonly applyResults = action(() => {
    const plan = this.plan;
    if (!plan || !this.selectedTarget || !this.selectedComments || !this.neighbourTargets) {
      return;
    }

    const { workspace } = this;
    if (this.appliedGeneration !== workspace.fileScopeGeneration) {
      // A new file or locale: the store was reset, so every result applies again.
      this.appliedGeneration = workspace.fileScopeGeneration;
      this.forgetApplied();
    }

    this.applyNeighbourTargets(plan, this.neighbourTargets.getCurrentResult());

    const segmentId = plan.selectedSegmentId;
    if (this.loadingSegmentId && this.loadingSegmentId !== segmentId) {
      workspace.setSegmentTargetLoading(false, this.loadingSegmentId);
      workspace.setCommentsLoading(false, this.loadingSegmentId);
    }
    this.loadingSegmentId = segmentId;
    if (!segmentId) {
      return;
    }

    this.applySelectedTarget(plan, segmentId, this.selectedTarget.getCurrentResult());
    this.applySelectedComments(segmentId, this.selectedComments.getCurrentResult());
  });

  private forgetApplied() {
    this.appliedSelectedTarget = undefined;
    this.appliedComments = undefined;
    this.appliedNeighbourTargets.clear();
  }

  private applySelectedTarget(
    plan: SyncPlan,
    segmentId: string,
    result: QueryObserverResult<SegmentTarget, Error>,
  ) {
    const { workspace } = this;
    const applied = this.appliedSelectedTarget;
    if (
      result.data !== undefined &&
      (applied?.segmentId !== segmentId || applied.data !== result.data)
    ) {
      this.appliedSelectedTarget = { segmentId, data: result.data };
      // Dirty drafts keep their text: the store only takes server text for clean rows.
      workspace.applySegmentTarget(segmentId, result.data);
    }

    // Typing during a fetch hides the skeleton: the draft already has text to show.
    const isLoading =
      plan.enabled &&
      result.isFetching &&
      result.data === undefined &&
      !workspace.segments.drafts.get(segmentId)?.targetText.trim();
    workspace.setSegmentTargetLoading(isLoading, segmentId);
    if (isLoading) {
      workspace.clearSegmentTargetLoadFailed(segmentId);
    } else if (plan.enabled && isSegmentTargetQuerySettledWithoutData(result)) {
      workspace.markSegmentTargetLoadFailed(segmentId);
    }
  }

  private applySelectedComments(
    segmentId: string,
    result: QueryObserverResult<SegmentComments, Error>,
  ) {
    const { workspace } = this;
    const applied = this.appliedComments;
    if (result.data && (applied?.segmentId !== segmentId || applied.data !== result.data)) {
      this.appliedComments = { segmentId, data: result.data };
      workspace.applySegmentComments(segmentId, result.data);
    }
    workspace.setCommentsLoading(result.isFetching && !result.data, segmentId);
  }

  private applyNeighbourTargets(plan: SyncPlan, results: QueryObserverResult[]) {
    const { workspace } = this;
    const segmentIds = plan.neighbourSegmentIds;
    const applied = new Map<string, SegmentTarget>();
    segmentIds.forEach((segmentId, index) => {
      const data = results[index]?.data as SegmentTarget | undefined;
      if (data === undefined) {
        return;
      }
      applied.set(segmentId, data);
      if (this.appliedNeighbourTargets.get(segmentId) !== data) {
        workspace.applySegmentTarget(segmentId, data);
      }
    });
    // Rows that leave the window apply again if they come back, as a re-render did.
    this.appliedNeighbourTargets = applied;

    if (!plan.enabled || segmentIds.length === 0) {
      workspace.setQueueTargetLoadingSegmentIds([]);
      return;
    }

    // Track fetch-in-flight only. Draft text is filtered in `loadingSegmentIds`, so typing
    // during a fetch clears the skeleton.
    const loadingIds: string[] = [];
    const failedIds: string[] = [];
    segmentIds.forEach((segmentId, index) => {
      const result = results[index];
      if (!result) {
        return;
      }
      if (result.isFetching && result.data === undefined) {
        loadingIds.push(segmentId);
      } else if (isSegmentTargetQuerySettledWithoutData(result)) {
        failedIds.push(segmentId);
      }
    });

    workspace.setQueueTargetLoadingSegmentIds(loadingIds);
    for (const segmentId of failedIds) {
      workspace.markSegmentTargetLoadFailed(segmentId);
    }
  }

  private teardownObservers() {
    for (const unsubscribe of this.unsubscribers) {
      unsubscribe();
    }
    this.unsubscribers = [];
    // Unsubscribing the last listener destroys each observer.
    this.selectedTarget = undefined;
    this.selectedComments = undefined;
    this.neighbourTargets = undefined;
    this.client = undefined;
    this.forgetApplied();
    this.loadingSegmentId = null;
  }
}
