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
import type { ContentEditorRowSelectGesture } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import {
  compareStructural,
  computed,
  makeAutoObservable,
  reaction,
  type IReactionDisposer,
} from "mobx";

import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import {
  findSegmentIdByKeyOrIdInQueue,
  isServerQueueFilter,
  orderCatQueueSegmentsSkippedLast,
  segmentMatchesQueueFilterFromInput,
  statusFromQueueTargetStatus,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorPresenceStore } from "@/packages/content-editor/working-together/presence-store";
import type { ContentEditorEditsStore } from "@/components/content-editor/project-file/live-sync/content-editor-edits-store";
import type {
  ContentEditorFileContext,
  ContentEditorFormatCheck,
  ContentEditorQueueSegment,
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
  ContentEditorSegmentStatus,
  ContentEditorWorkspaceShell,
  ContentEditorWorkspaceState,
} from "@/packages/strings/describing-strings/string-types";
import { mapSegmentComments } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import { OpenReferenceFileStore } from "@/components/content-editor/reference-files/open-reference-file-store";
import { ContentEditorPageStore } from "@/components/content-editor/page/content-editor-page-store";

import { resolveCatFileViewCapabilities } from "./content-editor-file-view-capabilities";
import { contentEditorPageLimit } from "./content-editor-workspace-page-limit";
import {
  ContentEditorQueueHydrator,
  DEFAULT_CONTENT_EDITOR_FILE_CONTEXT,
  type ContentEditorSnapshotShell,
} from "./content-editor-queue-hydrator";
import { ContentEditorBulkActionStore } from "./store/content-editor-bulk-action-store";
import { ContentEditorIntelligenceStore } from "./store/content-editor-intelligence-store";
import { ContentEditorPanelLocaleController } from "./controllers/content-editor-panel-locale-controller";
import { ContentEditorSegmentQueryController } from "./controllers/content-editor-segment-query-controller";
import { ContentEditorQueueStore } from "./store/content-editor-queue-store";
import type { ContentEditorSegmentDraft } from "./store/content-editor-segment-draft";
import {
  ContentEditorSegmentStore,
  type ContentEditorServerCommentsSource,
} from "./store/content-editor-segment-store";
import {
  ContentEditorSegmentTargetSync,
  type ContentEditorServerTargetSource,
} from "./store/content-editor-segment-target-sync";
import { composeLazySegmentView, composeSegmentView } from "./store/content-editor-segment-view";
import { ContentEditorWorkspaceUiStore } from "./store/content-editor-workspace-ui-store";
import { ContentEditorWorkspaceViewInputsStore } from "./store/content-editor-workspace-view-inputs-store";
import {
  contentEditorLayoutDefaultPreset,
  createContentEditorLayoutPreset,
  type ContentEditorLayoutPresetId,
} from "@/packages/content-editor/arranging-panels/starting-layouts";
import {
  contentEditorVisibleViewsEqual,
  resolveContentEditorCompactVisibleViews,
} from "@/packages/content-editor/arranging-panels/visible-panels";
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";
import {
  contentEditorLayoutFamilyForFileFamily,
  selectVisibleLayoutViews,
  type ContentEditorLayoutFamily,
} from "@/packages/content-editor/arranging-panels/layout-model";

import { strictestMaxLength } from "@/packages/content-editor/translating-identical-strings/string-copies";
import { ContentEditorGroupVariantsRegistry } from "@/packages/content-editor/translating-identical-strings/group-variants-registry";
import { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
import { ContentEditorImageGenerationController } from "@/packages/content-editor/translating-images/image-generation-controller";
import { ContentEditorImageGenerationStore } from "@/packages/content-editor/translating-images/image-generation-store";
import { ContentEditorPanelLocaleStore } from "./store/content-editor-panel-locale-store";
import {
  createContentEditorGuidanceStore,
  type ContentEditorGuidanceStore,
} from "./store/content-editor-guidance-store";
import { FirstStringsStore } from "@/packages/content-editor/starting-first-strings/first-strings-store";
import {
  ContentEditorLayoutStore,
  fixedContentEditorLayoutDeps,
} from "@/packages/content-editor/arranging-panels/layout-store";

export { resolveFileContext } from "./content-editor-queue-hydrator";

export type CreateCatWorkspaceOptions = {
  /**
   * Opens every file on this starting layout and leaves this browser's saved layouts alone,
   * for demos and stories that need one arrangement.
   */
  layoutPreset?: ContentEditorLayoutPresetId;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  /** The host fetches each server filter's rows; see {@link ContentEditorQueueStore.usesServerFilter}. */
  usesServerQueueFilter?: boolean;
};

type UnsavedNavigationPrompt = {
  proceed: () => void;
};

export interface WorkspaceControllerLifecycle {
  start(): void;
  dispose(): void;
  invalidateFileScope?(): void;
}

/** State that belongs to one open file and locale, and is dropped when either changes. */
interface FileScopedStore {
  resetForFileScope(): void;
}

/** Views that list the queue's strings, which the queue toolbar filters and ticks. */
const QUEUE_LIST_VIEWS: readonly ContentEditorViewId[] = ["strings", "grid", "multilingual"];

const EMPTY_LOADING_SEGMENT_IDS: ReadonlySet<string> = new Set<string>();

function loadingSegmentIdsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left === right) {
    return true;
  }
  if (left.size !== right.size) {
    return false;
  }
  for (const id of left) {
    if (!right.has(id)) {
      return false;
    }
  }
  return true;
}

/**
 * Composes the workspace domain stores, owns cross-store derived state, and hosts the
 * controller lifecycle. Server reconciliation lives in `targets` and the queue hydrator.
 */
export class ContentEditorWorkspaceOrchestrator {
  readonly multilingualDrafts = new MultilingualDrafts();
  /** The Multilingual cell the tool panels follow, when its language is not the file's. */
  readonly panelLocale = new ContentEditorPanelLocaleStore(this.multilingualDrafts);
  readonly panelLocaleController = new ContentEditorPanelLocaleController(this);
  readonly imageGenerations = new ContentEditorImageGenerationStore();
  readonly imageGenerationController = new ContentEditorImageGenerationController(
    this.imageGenerations,
    isAiCreditExhaustedError,
  );
  readonly groupVariants = new ContentEditorGroupVariantsRegistry();
  readonly queue = new ContentEditorQueueStore();
  readonly segments = new ContentEditorSegmentStore();
  readonly intelligenceState = new ContentEditorIntelligenceStore();
  readonly bulk = new ContentEditorBulkActionStore();
  readonly page = new ContentEditorPageStore();
  /** Views and controls features add to the queue toolbar; see {@link ViewToolbarStore}. */
  readonly viewToolbar = new ViewToolbarStore();
  /** What the page hands the workspace views; see {@link ContentEditorWorkspaceViewInputsStore}. */
  readonly viewInputs = new ContentEditorWorkspaceViewInputsStore();
  /** The dockable workspace's layout; see {@link ContentEditorLayoutStore}. */
  readonly layout: ContentEditorLayoutStore;
  /** The job's reference file people have open; see {@link OpenReferenceFileStore}. */
  readonly referenceFile = new OpenReferenceFileStore();
  /** Tips seen, the layout tour and nudges; see {@link ContentEditorGuidanceStore}. */
  readonly guidance: ContentEditorGuidanceStore = createContentEditorGuidanceStore();
  /** A new translator's first steps; the workspace reports each one as it happens. */
  readonly firstStrings = new FirstStringsStore(this.guidance);
  readonly targets = new ContentEditorSegmentTargetSync({
    queue: this.queue,
    segments: this.segments,
  });
  readonly ui: ContentEditorWorkspaceUiStore;
  /**
   * Applies the selected segment's target and comment queries, and its neighbours', to the
   * stores. The lazy segment sync gives it ports; see {@link ContentEditorSegmentQueryController}.
   */
  readonly segmentQueries: ContentEditorSegmentQueryController;
  private readonly hydrator: ContentEditorQueueHydrator;
  private readonly fileScopedStores: readonly FileScopedStore[];

  /** Who else is in the open file, or null when the editor does not follow it live. */
  presence: ContentEditorPresenceStore | null = null;
  /** The person's edits on their way to the server, or null when they go over REST. */
  edits: ContentEditorEditsStore | null = null;
  jobTitle?: string;
  breadcrumbs?: string[];
  primaryActionLabel?: string;
  fileContext: ContentEditorFileContext = DEFAULT_CONTENT_EDITOR_FILE_CONTEXT;
  unsavedNavigationPrompt: UnsavedNavigationPrompt | null = null;
  /** Counts "Stay" answers, so the files list can select the open file again. */
  unsavedNavigationDismissals = 0;

  validationSequence = 0;
  reviewSequence = 0;
  fileScopeGeneration = 0;
  /** Identity of the file and locale the workspace data belongs to. */
  fileScopeKey: string | null = null;
  readonly queueViewCache = new WeakMap<ContentEditorQueueSegment, ContentEditorSegment>();
  /** Lazy views of the selected and details segments; see {@link getLazySegmentView}. */
  readonly lazySegmentViewCache = new WeakMap<ContentEditorQueueSegment, ContentEditorSegment>();
  private controllers: WorkspaceControllerLifecycle[] = [];
  private dirtyStateDisposer?: IReactionDisposer;
  private beforeUnloadHandler?: (event: BeforeUnloadEvent) => void;

  constructor(options?: CreateCatWorkspaceOptions) {
    this.layout = new ContentEditorLayoutStore(
      options?.layoutPreset ? fixedContentEditorLayoutDeps(options.layoutPreset) : undefined,
    );
    this.ui = new ContentEditorWorkspaceUiStore({
      layout: this.layout,
      showCompactSearch: () => this.showCompactSearch(),
    });
    this.segmentQueries = new ContentEditorSegmentQueryController(this);
    this.queue.filter = options?.initialQueueFilter ?? "all";
    this.queue.sort = options?.initialQueueSort ?? "file_order";
    this.queue.search = options?.initialSearch ?? "";
    this.queue.usesServerFilter = options?.usesServerQueueFilter ?? false;
    this.hydrator = new ContentEditorQueueHydrator({
      queue: this.queue,
      segments: this.segments,
      intelligence: this.intelligenceState,
      targets: this.targets,
      ui: this.ui,
      readShell: () => this.shellState,
      applyShell: (shell) => this.applySnapshotShell(shell),
    });
    this.fileScopedStores = [
      this.queue,
      this.segments,
      this.intelligenceState,
      this.bulk,
      this.targets,
      this.groupVariants,
      this.multilingualDrafts,
      this.panelLocale,
      this.imageGenerations,
    ];
    makeAutoObservable<this, "hydrator" | "fileScopedStores" | "controllers">(
      this,
      {
        hydrator: false,
        segmentQueries: false,
        panelLocaleController: false,
        imageGenerationController: false,
        fileScopedStores: false,
        controllers: false,
        queueViewCache: false,
        lazySegmentViewCache: false,
        validationSequence: false,
        reviewSequence: false,
        fileScopeGeneration: false,
        loadingSegmentIds: computed({ equals: loadingSegmentIdsEqual }),
        visibleViews: computed({ equals: contentEditorVisibleViewsEqual }),
      },
      { autoBind: true },
    );
  }

  attachPresence(presence: ContentEditorPresenceStore) {
    this.presence = presence;
    return () => this.detachPresence(presence);
  }

  private detachPresence(presence: ContentEditorPresenceStore) {
    if (this.presence === presence) this.presence = null;
  }

  attachEdits(edits: ContentEditorEditsStore) {
    this.edits = edits;
    return () => this.detachEdits(edits);
  }

  private detachEdits(edits: ContentEditorEditsStore) {
    if (this.edits === edits) this.edits = null;
  }

  attachControllers(...controllers: WorkspaceControllerLifecycle[]) {
    this.controllers = controllers;
  }

  start() {
    for (const controller of this.controllers) {
      controller.start();
    }
    this.dirtyStateDisposer?.();
    if (typeof window !== "undefined") {
      if (this.beforeUnloadHandler) {
        window.removeEventListener("beforeunload", this.beforeUnloadHandler);
      }
      const handleBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
      this.beforeUnloadHandler = handleBeforeUnload;
      this.dirtyStateDisposer = reaction(
        () => this.segments.hasDirtySegments || this.multilingualDrafts.dirty,
        (hasDirtySegments, previousHasDirtySegments) => {
          if (previousHasDirtySegments) {
            window.removeEventListener("beforeunload", handleBeforeUnload);
          }
          if (hasDirtySegments) {
            window.addEventListener("beforeunload", handleBeforeUnload);
          }
        },
        { fireImmediately: true },
      );
    }
  }

  dispose() {
    this.dirtyStateDisposer?.();
    this.dirtyStateDisposer = undefined;
    if (this.beforeUnloadHandler && typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this.beforeUnloadHandler);
      this.beforeUnloadHandler = undefined;
    }
    for (const controller of this.controllers) {
      controller.dispose();
    }
    this.segmentQueries.dispose();
    this.referenceFile.close();
    this.imageGenerationController.dispose();
  }

  /** Reads clean targets from a lazy cache. Returns a function that detaches it. */
  attachServerTargetSource(source: ContentEditorServerTargetSource) {
    return this.targets.attachSource(source);
  }

  /** Reads comments from a cache instead of copying them. Returns a function that detaches it. */
  attachServerCommentsSource(source: ContentEditorServerCommentsSource) {
    const detach = this.segments.attachCommentsSource(source);
    const unsubscribe = source.subscribe((segmentId) => this.noteCommentsChanged(segmentId));
    return () => {
      unsubscribe();
      detach();
    };
  }

  private noteCommentsChanged(segmentId: string) {
    if (!this.queue.segmentMeta.has(segmentId)) return;
    this.segments.noteCommentsChanged(segmentId);
    this.flagNeedsReviewWhenIssuesOpen(segmentId);
  }

  get isApproving() {
    return this.segments.pendingWrites.get(this.queue.selectedSegmentId) === "approve";
  }

  get isSavingDraft() {
    return this.segments.pendingWrites.get(this.queue.selectedSegmentId) === "draft";
  }

  get isLookingUpContext() {
    return this.intelligenceState.contextLoadingSegmentIds.has(this.resolvedSelectedSegmentId);
  }

  get isSegmentTargetLoading() {
    return this.segments.targetLoadingSegmentIds.has(this.queue.selectedSegmentId);
  }

  get isCommentsLoading() {
    return this.segments.commentsLoadingSegmentIds.has(this.queue.selectedSegmentId);
  }

  get canEditTranslations() {
    return this.fileContext.canEditTranslations;
  }

  get canAddComments() {
    return this.fileContext.canAddComments;
  }

  get providerKind() {
    return this.fileContext.providerKind;
  }

  get isLoadingConcordance() {
    const loadingSegmentId = this.intelligenceState.concordanceLoadingSegmentId;
    return loadingSegmentId !== null && loadingSegmentId === this.resolvedSelectedSegmentId;
  }

  get shellState(): ContentEditorWorkspaceShell {
    return {
      fileContext: this.fileContext,
      selectedSegmentId: this.queue.selectedSegmentId,
      formatChecks: this.intelligenceState.formatChecks,
      segmentFormatChecks: this.intelligenceState.segmentFormatChecks,
      intelligence: this.intelligenceState.fileIntelligence,
      segmentIntelligence: this.intelligenceState.bySegment,
      jobTitle: this.jobTitle,
      breadcrumbs: this.breadcrumbs,
      primaryActionLabel: this.primaryActionLabel,
      canEditTranslations: this.canEditTranslations,
      canAddComments: this.canAddComments,
      providerKind: this.providerKind,
    };
  }

  /** Selected id resolved from a segment key, which deep links may use instead of the id. */
  private get resolvedSelectedSegmentId() {
    return (
      this.findSegmentIdByKeyOrId(this.queue.selectedSegmentId) ?? this.queue.selectedSegmentId
    );
  }

  targetState(segmentId: string) {
    return this.targets.targetState(segmentId);
  }

  getSegmentView(segmentId: string): ContentEditorSegment | undefined {
    const meta = this.queue.segmentMeta.get(segmentId);
    if (!meta) {
      return undefined;
    }

    return composeSegmentView({
      fileContext: this.fileContext,
      meta,
      draft: this.targetState(segmentId),
      comments: this.segments.commentsOf(segmentId),
      openIssueCount: this.segments.openIssueCounts.get(segmentId),
      intelligence: this.intelligenceState.bySegment[segmentId],
    });
  }

  findSegmentIdByKeyOrId(segmentIdOrKey: string) {
    return findSegmentIdByKeyOrIdInQueue(this.queue.segments, segmentIdOrKey);
  }

  segmentHasOpenIssues(segmentId: string) {
    return this.segments.hasOpenIssues(segmentId);
  }

  matchesQueueFilter(segmentId: string, filter: ContentEditorQueueFilter) {
    const draft = this.targetState(segmentId);
    const meta = this.queue.segmentMeta.get(segmentId);
    const hasOpenIssues = this.segmentHasOpenIssues(segmentId);
    return segmentMatchesQueueFilterFromInput(
      {
        // A row whose translation has not loaded goes by the status its page reported.
        status:
          draft?.status ??
          (meta?.targetStatus
            ? statusFromQueueTargetStatus(meta.targetStatus, hasOpenIssues)
            : "pending"),
        hasOpenIssues,
        isHidden: meta?.isHidden,
        isDirty: draft?.isDirty,
      },
      filter,
    );
  }

  /**
   * The queue rows the active filter, sort and page show, in display order. Controllers
   * read it to find the next row; MobX caches it while the queue panel observes it.
   */
  get filteredQueueSegments(): ContentEditorQueueSegment[] {
    return this.filterQueueSegments(this.queue.filter, this.queue.usesServerFilter);
  }

  /** {@link filteredQueueSegments} as row views for the queue panel. */
  get queuePanelSegments(): ContentEditorSegment[] {
    return this.filteredQueueSegments.map((meta) => this.queuePanelSegmentView(meta));
  }

  private filterQueueSegments(filter: ContentEditorQueueFilter, usesServerQueueFilter: boolean) {
    let segments: ContentEditorQueueSegment[];
    const localStatusOverrides = this.targets.localStatusOverrides;

    if (usesServerQueueFilter && isServerQueueFilter(filter)) {
      // Trust the server page, but hide rows whose session-local status no longer
      // matches (skip is not persisted; approve may race ahead of refetch).
      segments =
        localStatusOverrides.size === 0
          ? this.queue.segments
          : this.queue.segments.filter(
              (meta) =>
                !localStatusOverrides.has(meta.id) || this.matchesQueueFilter(meta.id, filter),
            );
    } else if (filter === "all") {
      segments = this.queue.segments;
    } else {
      segments = this.queue.segments.filter((meta) => this.matchesQueueFilter(meta.id, filter));
    }

    const windowIds = this.queue.windowIds;
    if (this.targets.isSourceAttached() && windowIds) {
      segments = segments.filter((segment) => windowIds.has(segment.id));
    }
    return orderCatQueueSegmentsSkippedLast(segments, this.queue.sort, (meta) => {
      const draft = this.segments.drafts.get(meta.id);
      return (draft?.status ?? "pending") === "skipped";
    });
  }

  private queuePanelSegmentView(meta: ContentEditorQueueSegment): ContentEditorSegment {
    const cached = this.queueViewCache.get(meta);
    if (cached) return cached;
    // Getters intentionally defer MobX reads until the row observer renders.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const workspace = this;
    // Read mutable segment fields in the consuming observer, not while the
    // workspace builds its ordered list. Offscreen drafts stay unsubscribed.
    const view: ContentEditorSegment = {
      ...meta,
      // The file's format and patterns apply to a string that has none of its own.
      get messageFormat() {
        return meta.messageFormat ?? workspace.fileContext.messageFormat;
      },
      get placeholderPatterns() {
        return meta.placeholderPatterns ?? workspace.fileContext.placeholderPatterns;
      },
      get sourceLocale() {
        return workspace.fileContext.sourceLocale;
      },
      get targetLocale() {
        return workspace.fileContext.targetLocale;
      },
      get targetText() {
        return workspace.targetState(meta.id)?.targetText ?? "";
      },
      get status() {
        return workspace.targetState(meta.id)?.status ?? "pending";
      },
      get comments() {
        return workspace.segments.commentsOf(meta.id);
      },
      get tags() {
        return workspace.getSegmentView(meta.id)?.tags;
      },
      get hasOpenIssues() {
        return workspace.segmentHasOpenIssues(meta.id);
      },
      get contextLabel() {
        return workspace.intelligenceState.bySegment[meta.id]?.productMeaning?.trim() || undefined;
      },
      get maxLength() {
        return strictestMaxLength(
          workspace.intelligenceState.bySegment[meta.id]?.maxLength,
          meta.otherCopiesMaxLength,
        );
      },
    };
    this.queueViewCache.set(meta, view);
    return view;
  }

  /**
   * The same fields as {@link getSegmentView}, read lazily. One object per queue
   * entry, so typing in the selected string does not hand every observer of the
   * selection a new object (and re-render the whole workspace) on each keystroke.
   */
  getLazySegmentView(segmentId: string): ContentEditorSegment | undefined {
    const meta = this.queue.segmentMeta.get(segmentId);
    if (!meta) {
      return undefined;
    }

    const cached = this.lazySegmentViewCache.get(meta);
    if (cached) {
      return cached;
    }

    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const workspace = this;
    const view = composeLazySegmentView(meta, {
      fileContext: () => workspace.fileContext,
      draft: () => workspace.targetState(segmentId),
      comments: () => workspace.segments.commentsOf(segmentId),
      openIssueCount: () => workspace.segments.openIssueCounts.get(segmentId),
      intelligence: () => workspace.intelligenceState.bySegment[segmentId],
    });
    this.lazySegmentViewCache.set(meta, view);
    return view;
  }

  get selectedSegmentView(): ContentEditorSegment | undefined {
    return this.getLazySegmentView(this.resolvedSelectedSegmentId);
  }

  /** How File view shows the open file. */
  private get fileViewFamily() {
    // Views outside the workspace (the files list) can render before its inputs sync.
    const selectedSegment = this.viewInputs.inputs?.selectedSegment;
    const fileContext = this.viewInputs.inputs?.shell.fileContext ?? this.fileContext;
    return resolveCatFileViewCapabilities({
      sourcePath: selectedSegment?.sourcePath ?? fileContext.sourcePath,
      contentKind: selectedSegment?.contentKind,
      providerKind: fileContext.providerKind,
    }).family;
  }

  /**
   * The layout family of the open file, which picks the docked layout and the narrow one.
   * All Files keeps the list of strings when the selected one comes from a document: File view
   * shows one file, so it would hide the strings of the others.
   */
  get layoutFamily(): ContentEditorLayoutFamily {
    const family = this.fileViewFamily;
    const fileContext = this.viewInputs.inputs?.shell.fileContext ?? this.fileContext;
    if (family === "document" && fileContext.sourcePath === CONTENT_EDITOR_ALL_FILES_SOURCE_PATH) {
      return "strings";
    }
    return contentEditorLayoutFamilyForFileFamily(family);
  }

  /**
   * Whether the docked layout shows a view. Only wide workspaces dock their views, and the
   * layout exists once its host has mounted, so this is false on narrow screens.
   */
  isDockedViewVisible(id: ContentEditorViewId) {
    return !this.viewInputs.isCompact && this.layout.isVisible(id);
  }

  /** The narrow workspace shows the file preview in place of its tabs, as visual files dock it. */
  get compactShowsFilePane() {
    return contentEditorLayoutDefaultPreset(this.layoutFamily) === "visual";
  }

  /** The file preview is on screen: docked in the layout, or filling the narrow workspace. */
  get showsFileView() {
    return this.viewInputs.isCompact
      ? this.compactShowsFilePane
      : this.layout.isVisible("file-preview");
  }

  /**
   * The file preview has a field for every loaded string, as an Office or PDF file does. Each
   * needs its translation: without it, a translated string looks empty, and a save over it does
   * not say which version it replaces.
   */
  get showsFileViewFields() {
    return (
      this.showsFileView &&
      (this.fileViewFamily === "office-segments" || this.fileViewFamily === "pdf-segments")
    );
  }

  /**
   * Only the file preview lists the file's content: no strings list or grid is on screen
   * beside it, so the queue's search, filters and tick boxes have nothing to act on.
   */
  get showsFileViewOnly() {
    if (this.viewInputs.isCompact) {
      return this.compactShowsFilePane;
    }
    return (
      this.layout.isVisible("file-preview") &&
      !QUEUE_LIST_VIEWS.some((view) => this.layout.isVisible(view))
    );
  }

  /** Opens a tool where it is docked, or over the narrow workspace, which has no rail. */
  showTool(view: ContentEditorViewId) {
    if (this.viewInputs.isCompact) {
      this.viewInputs.setCompactTool(view);
    } else {
      this.layout.openView(view);
    }
  }

  /**
   * Shows the search box in the narrow workspace: in its AI tab, or in a sheet over a file
   * preview, which has no tabs. A wide workspace docks the box, so nothing happens there.
   */
  private showCompactSearch() {
    if (!this.viewInputs.isCompact) {
      return;
    }
    if (this.compactShowsFilePane) {
      this.viewInputs.setCompactTool("tm");
      return;
    }
    this.viewInputs.setCompactTool(null);
    this.viewInputs.showCompactPanel("ai");
  }

  /** The grid of strings is on screen; it only docks, so narrow workspaces never show it. */
  get showsGrid() {
    return this.isDockedViewVisible("grid");
  }

  /** The all-languages grid is on screen; it only docks, so narrow workspaces never show it. */
  get showsMultilingual() {
    return this.isDockedViewVisible("multilingual");
  }

  /**
   * Strings per queue page: fewer while the grid hydrates a row per string. Before the docked
   * layout opens, a wide workspace expects the strings layout's default grid.
   */
  /**
   * The wide workspace shows the grid, or will once the docked host opens the layout: until
   * then, whether the family's starting preset shows it. Saves loading a page twice.
   */
  get expectsGrid() {
    if (this.viewInputs.isCompact) {
      return false;
    }
    if (this.layout.model) {
      return this.showsGrid;
    }
    const family = this.layoutFamily;
    const starting = createContentEditorLayoutPreset(this.layout.startingPresetFor(family), family);
    return selectVisibleLayoutViews(starting).includes("grid");
  }

  get pageLimit() {
    return contentEditorPageLimit({ gridVisible: this.expectsGrid });
  }

  /**
   * The registered views on screen: the docked layout's while a wide workspace shows a
   * string, otherwise the strings list or the narrow workspace's tab. The intelligence
   * controller fetches only what these views show.
   */
  get visibleViews(): ReadonlySet<ContentEditorViewId> {
    const segment = this.intelligenceSegmentView;
    if (!this.viewInputs.isCompact && segment) {
      return new Set(this.layout.visibleViews);
    }
    return resolveContentEditorCompactVisibleViews({
      hasSelectedSegment: Boolean(segment),
      showsFilePane: this.compactShowsFilePane,
      compactPanel: this.viewInputs.compactPanel,
    });
  }

  get intelligenceSegmentView(): ContentEditorSegment | undefined {
    const segmentId =
      this.findSegmentIdByKeyOrId(this.queue.selectedSegmentId) ?? this.queue.selectedSegmentId;
    if (!segmentId) {
      return undefined;
    }

    return this.getLazySegmentView(segmentId);
  }

  get loadingSegmentIds(): ReadonlySet<string> {
    const hasSelectedLoading = this.isSegmentTargetLoading && this.queue.selectedSegmentId;
    const queueLoadingIds = this.segments.queueTargetLoadingSegmentIds;
    const pendingViewportIds = this.showsGrid
      ? this.ui.loadSideBySideSegmentIds.filter(
          (segmentId) =>
            !this.hasHydratedTarget(segmentId) &&
            !this.hasFailedTarget(segmentId) &&
            !this.segments.drafts.get(segmentId)?.targetText.trim(),
        )
      : [];

    if (!hasSelectedLoading && queueLoadingIds.size === 0 && pendingViewportIds.length === 0) {
      return EMPTY_LOADING_SEGMENT_IDS;
    }

    const ids = new Set<string>(pendingViewportIds);
    for (const segmentId of queueLoadingIds) {
      // Read drafts here so MobX recomputes when the user types during a fetch.
      if (!this.segments.drafts.get(segmentId)?.targetText.trim()) {
        ids.add(segmentId);
      }
    }
    if (hasSelectedLoading) {
      ids.add(this.queue.selectedSegmentId);
    }
    return ids;
  }

  get selectedDraft(): ContentEditorSegmentDraft | undefined {
    return this.segments.drafts.get(this.resolvedSelectedSegmentId);
  }

  reset(initialState: ContentEditorWorkspaceState, initialSegmentKeyOrId?: string | null) {
    this.hydrator.reset();
    this.targets.resetForFileScope();
    this.ingestQueue(initialState, initialSegmentKeyOrId);
  }

  /**
   * Records the open file and locale, and resets workspace data when they differ
   * from the last ones seen. The key lives here, not in a component, because the
   * workspace view can remount between two files while this store stays mounted.
   */
  syncFileScope(
    fileScopeKey: string,
    input: { sourcePath: string; sourceLocale: string; targetLocale: string },
  ) {
    const previousKey = this.fileScopeKey;
    this.fileScopeKey = fileScopeKey;
    if (previousKey !== null && previousKey !== fileScopeKey) {
      this.prepareFileScopeChange(input);
    }
  }

  /**
   * File or locale changed while the page store stays mounted. Drop the previous
   * file's queue so chrome can keep rendering, then wait for the next snapshot.
   */
  prepareFileScopeChange(input: {
    sourcePath: string;
    sourceLocale: string;
    targetLocale: string;
  }) {
    const filename = input.sourcePath.split("/").pop() ?? input.sourcePath;
    this.fileScopeGeneration += 1;
    this.reviewSequence += 1;
    this.validationSequence += 1;
    for (const store of this.fileScopedStores) {
      store.resetForFileScope();
    }
    this.hydrator.reset();
    this.fileContext = {
      sourcePath: input.sourcePath,
      filename,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      // Keep the current provider so Crowdin markdown does not flash into native document view.
      providerKind: this.fileContext.providerKind,
      canEditTranslations: true,
      canAddComments: true,
    };
    this.page.beginFileScopeChange(input.sourcePath, input.targetLocale);
    this.ui.setTranslationViewLoading(true);
    for (const controller of this.controllers) {
      controller.invalidateFileScope?.();
    }
    this.segmentQueries.invalidateFileScope();
    this.panelLocaleController.invalidateFileScope();
    this.imageGenerationController.invalidateFileScope();
  }

  isFileScopeCurrent(generation: number) {
    return this.fileScopeGeneration === generation;
  }

  hasHydratedTarget(segmentId: string) {
    return this.targets.hasHydrated(segmentId);
  }

  hasFailedTarget(segmentId: string) {
    return this.targets.hasFailed(segmentId);
  }

  markSegmentTargetLoadFailed(segmentId: string) {
    this.targets.markLoadFailed(segmentId);
  }

  clearSegmentTargetLoadFailed(segmentId: string) {
    this.segments.clearTargetLoadFailed(segmentId);
  }

  ingestQueue(
    nextInitialState: ContentEditorWorkspaceState,
    initialSegmentKeyOrId?: string | null,
  ) {
    this.hydrateFromServerSnapshot(nextInitialState, initialSegmentKeyOrId);
  }

  hasIngestedQueueSnapshot(snapshot: ContentEditorWorkspaceState | null): boolean {
    return this.hydrator.hasIngested(snapshot);
  }

  hydrateFromServerSnapshot(
    nextInitialState: ContentEditorWorkspaceState,
    initialSegmentKeyOrId?: string | null,
  ) {
    this.hydrator.hydrate(nextInitialState, initialSegmentKeyOrId);
  }

  applySegmentTarget(segmentId: string, target: ProjectFileContentEditorTranslation | null) {
    this.targets.apply(segmentId, target);
  }

  getServerTarget(segmentId: string) {
    return this.targets.getServerTarget(segmentId);
  }

  applySegmentComments(segmentId: string, comments: ProjectFileContentEditorComment[]) {
    if (!this.queue.segmentMeta.has(segmentId)) {
      return;
    }

    if (this.segments.isCommentsSourceAttached()) this.segments.noteCommentsChanged(segmentId);
    else this.segments.setComments(segmentId, mapSegmentComments(comments));
    this.flagNeedsReviewWhenIssuesOpen(segmentId);
  }

  applySegmentOpenIssueCount(segmentId: string, openIssueCount: number) {
    if (!this.queue.segmentMeta.has(segmentId)) {
      return;
    }

    this.segments.setOpenIssueCount(segmentId, openIssueCount);
    this.flagNeedsReviewWhenIssuesOpen(segmentId);
  }

  private flagNeedsReviewWhenIssuesOpen(segmentId: string) {
    const draft = this.segments.drafts.get(segmentId);
    if (
      draft &&
      this.segmentHasOpenIssues(segmentId) &&
      draft.status !== "reviewed" &&
      this.targets.localStatusOverrides.get(segmentId) !== "skipped"
    ) {
      draft.applyServerStatus("needs_review");
    }
  }

  setSegmentTargetLoading(loading: boolean, segmentId = this.queue.selectedSegmentId) {
    this.segments.setTargetLoading(segmentId, loading);
  }

  setQueueTargetLoadingSegmentIds(segmentIds: readonly string[]) {
    this.segments.setQueueTargetLoadingSegmentIds(segmentIds);
  }

  setCommentsLoading(loading: boolean, segmentId = this.queue.selectedSegmentId) {
    this.segments.setCommentsLoading(segmentId, loading);
  }

  private applySnapshotShell(shell: ContentEditorSnapshotShell) {
    // Every queue page carries the same shell. Most of the editor reads the file
    // context, so keep the current objects while they are equal: a new page must
    // not re-render the toolbar, panels and every row.
    if (!compareStructural(this.fileContext, shell.fileContext)) {
      this.fileContext = shell.fileContext;
    }
    this.jobTitle = shell.jobTitle;
    if (!compareStructural(this.breadcrumbs, shell.breadcrumbs)) {
      this.breadcrumbs = shell.breadcrumbs;
    }
    this.primaryActionLabel = shell.primaryActionLabel;
  }

  setSelectedSegmentId(segmentId: string) {
    this.queue.select(segmentId);
    this.segments.clearCommentError();
  }

  setTargetText(segmentId: string, value: string) {
    this.targets.ensureDraftForEdit(segmentId);
    this.segments.setTargetText(segmentId, value, this.queue.segmentMeta.has(segmentId));
  }

  setSegmentStatus(segmentId: string, status: ContentEditorSegmentStatus) {
    this.segments.setStatus(segmentId, status, this.queue.segmentMeta.has(segmentId));
  }

  rememberLocalStatusOverride(segmentId: string, status: ContentEditorSegmentStatus) {
    this.targets.rememberLocalStatusOverride(segmentId, status);
  }

  markSegmentSaved(segmentId: string, targetText: string, status?: ContentEditorSegmentStatus) {
    this.targets.markSaved(segmentId, targetText, status);
    this.removeFormatCheck(segmentId, `save-failed-${segmentId}`);
  }

  /**
   * Drop a segment from the local queue after a status change that no longer matches
   * the active filter (e.g. approve while filtered to Needs Review). Keeps dirty drafts.
   */
  removeQueueSegmentIfClean(segmentId: string) {
    if (!this.queue.segmentMeta.has(segmentId) || this.segments.drafts.get(segmentId)?.isDirty) {
      return false;
    }

    this.queue.remove(segmentId);
    this.segments.evict(segmentId);
    this.targets.forget(segmentId);
    return true;
  }

  beginWrite(segmentId: string, kind: "approve" | "draft") {
    return this.segments.beginWrite(segmentId, kind);
  }

  endWrite(segmentId: string) {
    this.segments.endWrite(segmentId);
  }

  setFormatChecks(segmentId: string, checks: ContentEditorFormatCheck[], isSelected: boolean) {
    this.intelligenceState.setChecks(segmentId, checks, isSelected);
  }

  setSegmentIntelligence(segmentId: string, intelligence: ContentEditorSegmentIntelligence) {
    this.intelligenceState.setSegment(segmentId, intelligence);
  }

  mergeSegmentIntelligence(segmentId: string, patch: Partial<ContentEditorSegmentIntelligence>) {
    this.intelligenceState.mergeSegment(segmentId, patch);
  }

  clearAgentContexts() {
    this.intelligenceState.clearAgentContexts();
  }

  /** Shows the server's text in a clean row again; see `ContentEditorSegmentTargetSync.releaseDraft`. */
  releaseDraft(segmentId: string) {
    return this.targets.releaseDraft(segmentId);
  }

  /** Drops a row's unsaved text and shows the server's. */
  discardDraft(segmentId: string) {
    this.removeFormatCheck(segmentId, `save-failed-${segmentId}`);
    this.targets.releaseDraft(segmentId, { evenIfDirty: true });
  }

  /** Puts text the server refused back as unsaved text, unless there is newer unsaved text. */
  restoreRefusedText(segmentId: string, text: string) {
    if (!this.queue.segmentMeta.has(segmentId) || this.segments.drafts.get(segmentId)?.isDirty) {
      return false;
    }
    this.targets.releaseDraft(segmentId);
    this.setTargetText(segmentId, text);
    return true;
  }

  addSaveFailureCheck(segmentId: string, message: string, label: string) {
    this.segments.recordFailedWrite();
    const saveFailureCheck: ContentEditorFormatCheck = {
      id: `save-failed-${segmentId}`,
      label,
      status: "fail",
      message,
      category: "qa",
    };
    const segmentChecks =
      this.intelligenceState.segmentFormatChecks[segmentId] ?? this.intelligenceState.formatChecks;
    this.setFormatChecks(
      segmentId,
      [saveFailureCheck, ...segmentChecks.filter((check) => !check.id.startsWith("save-failed-"))],
      this.queue.selectedSegmentId === segmentId,
    );
  }

  removeFormatCheck(segmentId: string, checkId: string) {
    const currentChecks =
      this.intelligenceState.segmentFormatChecks[segmentId] ?? this.intelligenceState.formatChecks;
    if (!currentChecks.some((check) => check.id === checkId)) {
      return;
    }
    const nextChecks = currentChecks.filter((check) => check.id !== checkId);
    this.setFormatChecks(segmentId, nextChecks, this.queue.selectedSegmentId === segmentId);
  }

  upsertFormatCheck(segmentId: string, check: ContentEditorFormatCheck) {
    const currentChecks =
      this.intelligenceState.segmentFormatChecks[segmentId] ?? this.intelligenceState.formatChecks;
    const nextChecks = [check, ...currentChecks.filter((item) => item.id !== check.id)];
    this.setFormatChecks(segmentId, nextChecks, this.queue.selectedSegmentId === segmentId);
  }

  revealAgentContext(segmentId: string) {
    this.intelligenceState.revealAgentContext(segmentId);
  }

  setCheckedSegmentIds(next: ReadonlySet<string>) {
    this.queue.selectAll([...next]);
  }

  toggleSegmentChecked(segmentId: string, checked: boolean) {
    this.queue.toggleChecked(segmentId, checked);
  }

  checkSegmentFromClick(segmentId: string, checked: boolean, rangeIds?: readonly string[]) {
    this.queue.checkFromClick(segmentId, checked, rangeIds);
  }

  checkSegmentFromRowGesture(
    segmentId: string,
    gesture: ContentEditorRowSelectGesture,
    rangeIds: readonly string[],
  ) {
    this.queue.checkFromRowGesture(segmentId, gesture, rangeIds);
  }

  checkSegmentForRowMenu(segmentId: string) {
    this.queue.checkForRowMenu(segmentId);
  }

  releaseRowMenu() {
    this.queue.releaseRowMenu();
  }

  selectAllVisible(segmentIds: string[]) {
    this.queue.selectAll(segmentIds);
  }

  clearChecked() {
    this.queue.clearChecked();
  }

  setSegmentsHidden(segmentIds: string[], isHidden: boolean) {
    this.queue.setHidden(segmentIds, isHidden);
  }

  setSegmentsLocked(segmentIds: string[], isLocked: boolean) {
    this.queue.setLocked(segmentIds, isLocked);
  }

  setSegmentsSourceApproved(segmentIds: string[]) {
    this.queue.setSourceApproved(segmentIds);
  }

  pruneCheckedToVisible(visibleIds: ReadonlySet<string>) {
    const next = [...this.queue.checkedSegmentIds].filter((id) => visibleIds.has(id));
    if (next.length !== this.queue.checkedSegmentIds.size) {
      this.queue.selectAll(next);
    }
  }

  /**
   * Applies a filter the workspace runs itself, and moves the selection to the first
   * matching row when the selected one no longer matches.
   */
  setQueueFilter(filter: ContentEditorQueueFilter) {
    const filtered = this.filterQueueSegments(filter, false);
    const selectionWillChange = !filtered.some(
      (segment) =>
        segment.id === this.queue.selectedSegmentId || segment.key === this.queue.selectedSegmentId,
    );

    this.queue.setFilter(filter);
    if (selectionWillChange) {
      this.setSelectedSegmentId(filtered[0]?.id ?? "");
    }
  }

  setQueueSort(sort: ContentEditorQueueSort) {
    this.queue.setSort(sort);
  }

  setQueueSearch(search: string) {
    this.queue.setSearch(search);
  }

  setSelectionMode(enabled: boolean, options?: { persist?: boolean }) {
    this.queue.setSelectionMode(enabled, { persist: options?.persist ?? true });
  }

  attemptPageNavigation(proceed: () => void) {
    if (this.segments.dirtySegmentIds.size > 0 || this.multilingualDrafts.dirty) {
      this.unsavedNavigationPrompt = { proceed };
      return;
    }

    proceed();
  }

  dismissUnsavedNavigationPrompt() {
    this.unsavedNavigationPrompt = null;
    this.unsavedNavigationDismissals += 1;
  }

  confirmUnsavedNavigation() {
    const proceed = this.unsavedNavigationPrompt?.proceed;
    this.multilingualDrafts.clear();
    this.imageGenerationController.cancelAll();
    this.unsavedNavigationPrompt = null;
    proceed?.();
  }

  clearCommentPostError() {
    this.segments.clearCommentError();
  }

  beginValidation(): number {
    this.validationSequence += 1;
    this.intelligenceState.setValidating(true);
    return this.validationSequence;
  }

  isValidationCurrent(sequence: number): boolean {
    return this.validationSequence === sequence;
  }

  completeValidation(sequence: number): void {
    if (this.isValidationCurrent(sequence)) {
      this.intelligenceState.setValidating(false);
    }
  }

  beginReview(options?: { includeAi?: boolean; showFormatChecksLoading?: boolean }): number {
    this.reviewSequence += 1;
    if (options?.includeAi) {
      this.intelligenceState.setGeneratingAiRecommendation(true);
    }
    if (options?.showFormatChecksLoading) {
      this.intelligenceState.setRunningFormatChecks(true);
    }
    return this.reviewSequence;
  }

  isReviewCurrent(sequence: number): boolean {
    return this.reviewSequence === sequence;
  }

  beginConcordanceLoad(segmentId: string) {
    this.intelligenceState.beginConcordanceLoad(segmentId);
  }

  endConcordanceLoad(segmentId: string) {
    this.intelligenceState.endConcordanceLoad(segmentId);
  }

  beginContextLookup(segmentId: string) {
    this.intelligenceState.beginContextLookup(segmentId);
  }

  endContextLookup(segmentId: string) {
    this.intelligenceState.endContextLookup(segmentId);
  }

  setVisualContextLoading(loading: boolean) {
    this.intelligenceState.setLoadingVisualContext(loading);
  }

  setFormatCheckLoading(segmentId: string, loading: boolean) {
    this.intelligenceState.setFormatCheckLoading(segmentId, loading);
  }

  clearFormatCheckLoading() {
    this.intelligenceState.clearFormatCheckLoading();
  }

  setReviewPhaseLoading(sequence: number, phase: "ai" | "formatChecks", loading: boolean): void {
    if (!this.isReviewCurrent(sequence)) {
      return;
    }

    switch (phase) {
      case "ai":
        this.intelligenceState.setGeneratingAiRecommendation(loading);
        break;
      case "formatChecks":
        this.intelligenceState.setRunningFormatChecks(loading);
        break;
    }
  }

  beginCommentPost() {
    this.segments.beginPostComment();
  }

  endCommentPost() {
    this.segments.endPostComment();
  }

  beginCommentResolve(commentId: string) {
    this.segments.beginResolveComment(commentId);
  }

  endCommentResolve() {
    this.segments.endResolveComment();
  }

  failComment(message: string) {
    this.segments.failComment(message);
  }
}

export function createCatWorkspace(
  initialState: ContentEditorWorkspaceState,
  initialSegmentKeyOrId?: string | null,
  options?: CreateCatWorkspaceOptions,
) {
  const workspace = new ContentEditorWorkspaceOrchestrator(options);
  workspace.reset(initialState, initialSegmentKeyOrId);
  return workspace;
}
