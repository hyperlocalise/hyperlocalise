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
import type { ContentEditorImageEditInput } from "@/packages/content-editor/editing-images/image-edit-drawing";
import type { ContentEditorMultilingualConfig } from "@/components/content-editor/multilingual/content-editor-multilingual-config";
import type { ContentEditorVisualContext } from "@/packages/strings/describing-strings/visual-context";
import type {
  ContentEditorVisualContextPreviewLoader,
  ContentEditorVisualContextVideoLoader,
} from "@/packages/content-editor/previewing-strings/preview-loaders";
import type { ProjectCaptureVideo } from "@/packages/screenshots/describing-screenshots/capture";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryConcept,
  ContentEditorGlossaryTerm,
  ContentEditorSegment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentIntelligence,
  ContentEditorSegmentStatus,
  ContentEditorTranslationMemoryFragment,
  ContentEditorTranslationMemoryMatch,
  ContentEditorWorkspaceShell,
} from "@/packages/strings/describing-strings/string-types";
import type {
  ContentEditorFileSaveOptions,
  ContentEditorFileSaveResult,
} from "@/packages/content-editor/working-together/file-save";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type {
  CatNearbyStringsResponse,
  CatStringScreenshotsResponse,
} from "@/lib/go-svc/go-svc-cat-api";
import type { QaMqmFormValues } from "@/packages/qa/reviewing-findings/qa-mqm-error-form";

export interface ContentEditorAiRecommendationResult {
  aiSuggestion: string;
  aiReasoning?: string;
  formatChecks?: ContentEditorFormatCheck[];
}

export interface ContentEditorSegmentConcordanceResult {
  glossaryTerms: ContentEditorGlossaryTerm[];
  glossaryConcepts?: ContentEditorGlossaryConcept[];
  translationMemoryMatches: ContentEditorTranslationMemoryMatch[];
  translationMemoryFragments?: ContentEditorTranslationMemoryFragment[];
}

export type ContentEditorSegmentVisualContextResult = ContentEditorVisualContext;

/** What a bulk approve did with the ticked rows. */
export type ContentEditorBulkApproveResult = {
  approved: number;
  /** Rows with no translation, which are never approved. */
  untranslated: number;
  locked: number;
  /** Rows whose save was refused, such as by a QA check the project marks must fix. */
  failed: number;
  /** Rows never tried, because the person stopped. They stay ticked. */
  stopped?: number;
};

/** Called as rows are saved, when they take more than one request. */
export type ContentEditorBulkProgressListener = (completed: number, total: number) => void;

/**
 * Saves one change to many rows. It tells the person when it fails, then rejects, so the rows
 * stay ticked.
 */
export type ContentEditorBulkRowsHandler = (
  segmentIds: string[],
  options?: { onProgress?: ContentEditorBulkProgressListener },
) => void | Promise<void>;

export interface ContentEditorWorkspaceNavigation {
  onSelectSegment: (segmentId: string) => void;
  onPreviousSegment: () => void;
  onNextSegment: () => void;
  /** Jumps within the loaded queue; does not page in more strings. */
  onPreviousUntranslatedSegment?: () => void;
  onNextUntranslatedSegment?: () => void;
  onReviewInSequence: () => void;
}

/** An AI image edit as the editor prepared it: the request and the images it sends. */
export interface ContentEditorWorkspaceEditing {
  onTargetChange: (segmentId: string, value: string) => void;
  onUseAiSuggestion: (segmentId: string) => void;
  onUseTmMatch: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => void;
  onTreatAsImage?: (segmentId: string, treatAsImage: boolean) => void | Promise<void>;
  onTreatAsVideo?: (segmentId: string, treatAsVideo: boolean) => void | Promise<void>;
  onSetMaxLength?: (segmentId: string, maxLength: number | null) => void | Promise<void>;
  onRegenerateImage?: (
    segmentId: string,
    options?: { instructions?: string; force?: boolean },
  ) => void | Promise<void>;
  /** Runs a targeted AI edit (markup, comment, erase, remove background) on the segment's image. */
  onEditImage?: (segmentId: string, input: ContentEditorImageEditInput) => Promise<void>;
  onUploadImage?: (
    segmentId: string,
    file: File,
    options?: ContentEditorFileSaveOptions,
  ) => void | Promise<void | ContentEditorFileSaveResult>;
  onUploadVisualContext?: (
    segmentId: string,
    file: File,
    onSent?: SentBytes,
  ) => void | Promise<void | ContentEditorVisualContext>;
}

export interface ContentEditorWorkspaceReview {
  onApprove: (
    segmentId: string,
    targetText: string,
    options?: {
      deferQueueRefresh?: boolean;
      formatChecks?: readonly ContentEditorFormatCheck[];
    },
  ) => void | ContentEditorSegmentStatus | Promise<void | ContentEditorSegmentStatus>;
  onSaveDraft?: (
    segmentId: string,
    targetText: string,
    options?: { formatChecks?: readonly ContentEditorFormatCheck[] },
  ) => void | ContentEditorSegmentStatus | Promise<void | ContentEditorSegmentStatus>;
  onAddComment?: (
    segmentId: string,
    input: ContentEditorSegmentCommentInput,
  ) => void | Promise<void>;
  onAddToIssueSheet?: (
    segmentId: string,
    options?: { onQueryCreated?: () => void },
  ) => void | Promise<void>;
  onResolveComment?: (
    segmentId: string,
    commentId: string,
    /** The language of the comment's thread, when not the file's (a Multilingual cell). */
    options?: { targetLocale?: string },
  ) => void | Promise<void>;
  onAskQuestion: (segmentId: string, options?: { forceRefresh?: boolean }) => void | Promise<void>;
  onReviewWithAi: (segmentId: string) => void | Promise<void>;
  onExplainGuideline?: (segmentId: string, check: ContentEditorFormatCheck) => void | Promise<void>;
  /** Marks an MQM error on the saved translation in the latest scored QA scan (native projects). */
  onMarkMqmError?: (segmentId: string, values: QaMqmFormValues) => Promise<void>;
  onSkip: (segmentId: string) => void;
  /** Called once a bulk approve ends, with its counts when the rows were approved one by one. */
  onBulkApproveComplete?: (result?: ContentEditorBulkApproveResult) => void | Promise<void>;
  onBulkApprove?: (segmentIds: string[]) => void | Promise<void>;
  onBulkSkip?: (segmentIds: string[]) => void | Promise<void>;
  onBulkHide?: ContentEditorBulkRowsHandler;
  onBulkUnhide?: ContentEditorBulkRowsHandler;
  onSetLocked?: (segmentIds: string[], isLocked: boolean) => void | Promise<void>;
  onBulkLock?: ContentEditorBulkRowsHandler;
  onBulkUnlock?: ContentEditorBulkRowsHandler;
  /** Approves the ticked strings' source text, in projects that review it before translation. */
  onBulkApproveSource?: ContentEditorBulkRowsHandler;
  /** Opens the task dialog for the ticked strings (native projects). */
  onCreateKeyTask?: (segmentIds: string[], onSaved: () => void) => void;
  /** Opens the tag dialog for the ticked strings (native projects). */
  onEditKeyTags?: (segmentIds: string[], onSaved: () => void) => void;
  /** Opens the character limit dialog for the ticked strings (native projects). */
  onEditKeyLimits?: (segmentIds: string[], onSaved: () => void) => void;
  /** Asks which comments on the ticked strings to delete (native projects). */
  onDeleteComments?: (segmentIds: string[], onDeleted: () => void) => void;
}

export type ContentEditorStringScreenshots = {
  /** What the answers depend on besides the strings, such as the project and the branch. */
  scope: readonly (string | null)[];
  /** Loads up to 50 strings at a time. */
  load: (segmentIds: string[], signal: AbortSignal) => Promise<CatStringScreenshotsResponse>;
};

export type ContentEditorNearbyStrings = {
  /** What the answers depend on besides the strings, such as the language and the branch. */
  scope: readonly (string | null)[];
  /** Loads the strings around up to 50 strings at a time. */
  load: (segmentIds: string[], signal: AbortSignal) => Promise<CatNearbyStringsResponse>;
};

export interface ContentEditorWorkspaceServices {
  validateFormat?: (
    segment: ContentEditorSegment,
    value: string,
    glossaryTerms?: ContentEditorGlossaryTerm[],
    options?: { signal?: AbortSignal },
  ) => Promise<ContentEditorFormatCheck[]>;
  /**
   * Synchronously resolves server-batched QA checks (returned on `POST /targets` with
   * `includeQa: true`) against the current locale policy, accepted dictionary words, glossary
   * terms, and cached scan findings. Returns `null` when the target has no server QA checks.
   */
  resolveServerTargetQaChecks?: (
    segment: ContentEditorSegment,
    target: {
      text: string;
      qaChecks?: readonly ContentEditorFormatCheck[];
      qaSkippedModes?: readonly string[];
    },
    glossaryTerms?: ContentEditorGlossaryTerm[],
  ) => ContentEditorFormatCheck[] | null;
  runQaChecks?: (
    segment: ContentEditorSegment,
    value: string,
  ) => Promise<ContentEditorFormatCheck[]>;
  /** Background guideline review for the selected segment. Not part of the fast QA pass. */
  runGuidelineCheck?: (
    segment: ContentEditorSegment,
    value: string,
    options?: { signal?: AbortSignal },
  ) => Promise<ContentEditorFormatCheck[]>;
  /**
   * The AI grammar check of the selected segment, which in Chinese and Japanese also reads the
   * spelling. Null when there is no answer: what a scan found stays.
   */
  runGrammarCheck?: (
    segment: ContentEditorSegment,
    value: string,
    options?: { signal?: AbortSignal },
  ) => Promise<ContentEditorFormatCheck[] | null>;
  /**
   * Finds a translation that is still that of a close memory match. `savedOrigin` is who wrote the
   * text, when it is the saved one.
   */
  checkUneditedMatch?: (
    segment: ContentEditorSegment,
    value: string,
    matches: readonly ContentEditorTranslationMemoryMatch[],
    savedOrigin: TranslationOrigin | undefined,
  ) => ContentEditorFormatCheck | null;
  /** On-demand Luna explanation for a classifier guideline finding. */
  runGuidelineExplain?: (
    segment: ContentEditorSegment,
    value: string,
    check: ContentEditorFormatCheck,
    options?: { signal?: AbortSignal },
  ) => Promise<ContentEditorFormatCheck[]>;
  lookupSegmentContext?: (
    segment: ContentEditorSegment,
    options?: { cachedOnly?: boolean; forceRefresh?: boolean },
  ) => Promise<string | null>;
  lookupSegmentConcordance?: (
    segment: ContentEditorSegment,
  ) => Promise<ContentEditorSegmentConcordanceResult>;
  /**
   * The glossary terms of a string from live sync, for when the server cannot be reached. They leave
   * out what only `lookupSegmentConcordance` knows, such as a term's status, and are null for a
   * string that is not synced. A new function means that a term changed on the server.
   */
  lookupSyncedGlossaryTerms?: (segment: ContentEditorSegment) => ContentEditorGlossaryTerm[] | null;
  lookupSegmentVisualContext?: (
    segment: ContentEditorSegment,
  ) => Promise<ContentEditorSegmentVisualContextResult>;
  /** The first screenshot of each string, for the list's screenshot column. Native projects only. */
  stringScreenshots?: ContentEditorStringScreenshots;
  /** The strings before and after each string in its file, for a filtered list. Native projects only. */
  nearbyStrings?: ContentEditorNearbyStrings;
  /**
   * Downloads the sanitized bundle of a ready HTML capture revision, for the rendered preview.
   * Native projects only.
   */
  loadVisualContextPreview?: (
    revisionId: string,
    options?: { signal?: AbortSignal },
  ) => Promise<Blob>;
  /**
   * Loads a ready video capture revision, with links that expire. Native projects only.
   */
  loadVisualContextVideo?: (
    revisionId: string,
    targetLocale: string,
  ) => Promise<ProjectCaptureVideo>;
  generateAiRecommendation?: (
    segment: ContentEditorSegment,
    targetText: string,
    intelligence?: ContentEditorSegmentIntelligence,
    options?: {
      /** The segment's source text only needs translating, which Lara can do. */
      acceptsMachineTranslation?: boolean;
      /** Changes a passage that is already translated, which is billed as AI tokens. */
      rewrite?: boolean;
    },
  ) => Promise<ContentEditorAiRecommendationResult>;
}

export interface ContentEditorWorkspaceDependencies {
  navigation: ContentEditorWorkspaceNavigation;
  editing: ContentEditorWorkspaceEditing;
  review: ContentEditorWorkspaceReview;
  services?: ContentEditorWorkspaceServices;
}

export type PartialCatWorkspaceDependencies = {
  navigation?: Partial<ContentEditorWorkspaceNavigation>;
  editing?: Partial<ContentEditorWorkspaceEditing>;
  review?: Partial<ContentEditorWorkspaceReview>;
  services?: ContentEditorWorkspaceServices;
};

export type { ContentEditorWorkspaceShell };

export interface ContentEditorWorkspaceViewProps {
  multilingual?: ContentEditorMultilingualConfig;
  shell: ContentEditorWorkspaceShell;
  queueSegments: ContentEditorSegment[];
  selectedSegment: ContentEditorSegment | null;
  dependencies: ContentEditorWorkspaceDependencies;
  canLookupContext?: boolean;
  canUseAiRecommendation?: boolean;
  showVisualContext?: boolean;
  className?: string;
  queueSearch?: string;
  isQueueFetchingPage?: boolean;
  /** Shows skeleton rows while search/filter results are pending. */
  isQueueListLoading?: boolean;
  /** Blocks bulk actions until the queue snapshot is ready. */
  isQueueDataPending?: boolean;
  /** @deprecated Use isQueueListLoading or isQueueDataPending. */
  isQueueLoading?: boolean;
  queuePagination?: {
    offset: number;
    limit: number;
    returnedCount: number;
    totalCount: number;
    hasMore: boolean;
    wordCount?: number;
  } | null;
  hasMoreQueue?: boolean;
  onLoadMoreQueue?: () => boolean | void;
  isImageBusy?: boolean;
  /** Narrower than isImageBusy: only true while a target image is being generated. */
  isImageGenerating?: boolean;
  /** Segment whose target image is currently generating; progress is scoped to this id. */
  generatingImageSegmentId?: string;
  isMaxLengthSaving?: boolean;
  queueFilter?: ContentEditorQueueFilter;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  /** Empties the search; offered by an empty list. */
  onClearQueueSearch?: () => void;
  /** Turns off the filters and tags and keeps the search; offered by an empty list. */
  onClearQueueFilters?: () => void;
  /** Looks for the search in comments instead; offered by an empty list. */
  onSearchQueueComments?: () => void;
  buildSegmentShareUrl?: (segment: ContentEditorSegment) => string | null;
  organizationSlug?: string;
  projectId?: string;
  nativeIssuesEnabled?: boolean;
  /** The job the editor was opened from, when it has files for people to read. */
  referenceFilesJobId?: string | null;
  referenceFileCount?: number;
  onReloadConcordance?: (segmentId: string) => void;
  /** Loads an HTML capture revision for the rendered preview, through the intelligence controller. */
  onLoadVisualContextPreview?: ContentEditorVisualContextPreviewLoader;
  /** Loads a video capture revision for the player; undefined where the project has none. */
  onLoadVisualContextVideo?: ContentEditorVisualContextVideoLoader;
}

export const noopCatDependencies: ContentEditorWorkspaceDependencies = {
  navigation: {
    onSelectSegment: () => undefined,
    onPreviousSegment: () => undefined,
    onNextSegment: () => undefined,
    onReviewInSequence: () => undefined,
  },
  editing: {
    onTargetChange: () => undefined,
    onUseAiSuggestion: () => undefined,
    onUseTmMatch: () => undefined,
  },
  review: {
    onApprove: () => undefined,
    onAskQuestion: () => undefined,
    onReviewWithAi: () => undefined,
    onSkip: () => undefined,
  },
};
