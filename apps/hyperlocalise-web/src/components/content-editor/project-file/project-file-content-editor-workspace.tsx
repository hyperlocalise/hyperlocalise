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
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { sharedMaxLength } from "@/packages/strings/describing-strings/shared-max-length";
import type { SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { useRecountContentEditorFile } from "@/components/content-editor/file-progress/content-editor-file-counts";
import { ContentEditorFileProgressBar } from "@/components/content-editor/file-progress/content-editor-file-progress-bar";
import {
  ContentEditorCommentThreadsProvider,
  type ContentEditorCommentChanging,
  type ContentEditorThreadFollowing,
} from "@/packages/content-editor/commenting-on-strings/comment-threads-context";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useStringCommentMentions } from "./use-string-comment-mentions";
import { invalidateContentEditorBrazePushQueries } from "@/components/content-editor/page/content-editor-braze-push-queries";
import { invalidateContentEditorGoogleDrivePushQueries } from "@/components/content-editor/page/content-editor-google-drive-push-queries";
import { invalidateContentEditorIntercomPushQueries } from "@/components/content-editor/page/content-editor-intercom-push-queries";
import { invalidateContentEditorSanityPushQueries } from "@/components/content-editor/page/content-editor-sanity-push-queries";

import {
  NativeTargetProvider,
  useNativeTargetBatcher,
} from "./content-editor-native-target-context";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { useSyncedLanguage } from "@/lib/harmonia/use-synced-language";
import { invalidateContentEditorTargets } from "./live-sync/content-editor-live-registry";
import { parseProjectFileCatSegmentTargetQueryKey } from "./content-editor-segment-target-key";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";
import { ContentEditorRefusedSaves } from "@/packages/content-editor/working-together/refused-saves";
import { ContentEditorKeyTaskDialog } from "./content-editor-key-task-dialog";
import {
  ContentEditorFailures,
  failureReason,
  type ContentEditorFailure,
} from "@/packages/content-editor/showing-failures/failures";
import { toastKeyTranslationJobProblem } from "./key-translation-job-toast";
import { useKeyTranslationJobRefresh } from "./use-key-translation-job-refresh";
import { ContentEditorDeleteCommentsDialog } from "./content-editor-delete-comments-dialog";
import { ContentEditorKeyLimitDialog } from "./content-editor-key-limit-dialog";
import { ContentEditorKeyTagsDialog } from "./content-editor-key-tags-dialog";
import {
  ContentEditorKeyDetailsEditingContext,
  ContentEditorKeyTagFilterContext,
  type ContentEditorKeyDetailsEditing,
} from "@/packages/content-editor/describing-keys/key-details";
import { DictationProvider } from "@/components/content-editor/dictation/dictation-provider";
import { SmallAiCostsProvider } from "@/components/ai-cost/small-ai-costs-provider";
import { ContentEditorRepositoryMissingContext } from "@/packages/content-editor/describing-keys/find-context-button";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@workos-inc/authkit-nextjs/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useProjectLivePreview } from "@/components/content-editor/live-preview/live-preview-context";
import { Box } from "@/components/ui/layout/box";
import { nothingFoundMessages } from "@/components/ui/nothing-found.messages";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { useStableValue } from "@/hooks/use-stable-value";
import { readApiError, readApiResponseError } from "@/lib/api-error";
import {
  ContentEditorTmSearchContext,
  type ContentEditorTmSearch,
} from "@/packages/content-editor/reusing-translations/tm-search-context";
import { contentEditorImportDialogMessages } from "@/packages/content-editor/importing-and-exporting/import-dialog.messages";
import { postCatBilingualImport } from "@/lib/projects/content-editor/content-editor-bilingual-import";
import type {
  TranslationImportProtections,
  TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { apiClient } from "@/lib/api-client-instance";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { mapCatConcordanceForAiRecommendation } from "@/lib/translation/content-editor-recommendation-mapper";
import { uploadNativeVisualContextScreenshot } from "@/lib/translation/upload-native-visual-context";
import { AiFeaturesUpgradeHrefProvider } from "@/lib/billing/ai-features-upgrade-href";
import {
  ContentEditorSourceReviewContext,
  type ContentEditorSourceReview,
} from "@/packages/strings/describing-strings/source-review";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";
import {
  ContentEditorSourceTextEditingContext,
  type ContentEditorSourceTextEditing,
} from "@/packages/content-editor/changing-strings/source-text-editor";
import { contentEditorSourceTextEditorMessages } from "@/packages/content-editor/changing-strings/source-text-editor.messages";
import { ContentEditorSegmentEditsProvider } from "@/packages/content-editor/changing-strings/split-and-join";
import {
  ContentEditorSavedVersionsContext,
  type ContentEditorSavedVersions,
} from "@/components/content-editor/changes/content-editor-saved-versions-context";
import {
  ContentEditorStringQuestionsContext,
  type ContentEditorStringQuestions,
} from "@/components/content-editor/intelligence/content-editor-string-questions-context";
import { ContentEditorSegmentSendBackProvider } from "@/packages/content-editor/changing-strings/send-back";
import { buildAvailablePlansHref } from "@/lib/billing/plan-usage";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { useCopyWholeTranslation } from "./use-copy-whole-translation";
import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";
import { useJobReferenceFiles } from "@/components/content-editor/reference-files/use-job-reference-files";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useProjectLocaleProgressQuery } from "@/lib/projects/use-project-locale-progress";
import { goSvcErrorMessage, isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import { isSearchPatternTooSlow } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { cn } from "@/lib/primitives/cn";
import { createProjectQaReportClient } from "@/lib/qa/qa-report-client";
import {
  aiChecksSpelling,
  runsAiProofreading,
  DEFAULT_QA_POLICY,
  qaCheckLevelForLocale,
  qaPolicyForLocale,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import { applyEditorQaPolicy } from "@/lib/qa/editor-qa-policy";
import type { ContentEditorWorkspaceServices } from "@/components/content-editor/shared/dependencies";
import { fetchEditorGrammarChecks, type GrammarAnswerCache } from "./content-editor-grammar-checks";
import { uneditedMatchFormatCheck } from "./content-editor-unedited-match";
import {
  mergeLiveAndScanFormatChecks,
  withoutAcceptedSpelling,
} from "@/lib/qa/merge-format-checks";
import {
  createSpellcheckPhraseMatcher,
  createUnspacedSpellcheckWordMatcher,
  createSpellcheckWordMatcher,
} from "@/lib/spellcheck-dictionary/accepted-words";
import {
  fetchEditorGuidelineChecks,
  fetchEditorGuidelineExplain,
  qaSaveBlockingChecks,
} from "@/components/content-editor/project-file/content-editor-guideline-checks";
import { contentEditorGrammarCheckMessages } from "@/packages/content-editor/showing-checks/grammar-checks.messages";
import { GuidelineChecksLeft } from "./guideline-checks-left";
import { GuidelineLimitProvider } from "@/packages/content-editor/showing-checks/guideline-limit-context";
import { contentEditorGuidelineCheckMessages } from "@/packages/content-editor/showing-checks/guideline-checks.messages";

import {
  resolveAvailableCatQueueFilters,
  resolveAvailableCatQueueSorts,
  isServerQueueFilter,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import {
  advancedQueueFilterRequestParam,
  besideChosenQuickFilter,
  withIncludedTag,
  type ContentEditorAdvancedQueueFilter,
  serializeAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  buildContentEditorReplaceBody,
  resolveContentEditorFindReplaceScopes,
  withFindPatternError,
} from "@/components/content-editor/queue/content-editor-find-replace";
import type {
  ContentEditorFindReplaceHandlers,
  ContentEditorFindReplaceInput,
} from "@/packages/content-editor/replacing-text/find-replace";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { glossaryFormatChecksForSegment } from "@/packages/content-editor/using-glossaries/glossary-checks";
import { buildCatSegmentShareUrl } from "@/packages/strings/describing-strings/share-link";
import type { ContentEditorMultilingualConfig } from "@/components/content-editor/multilingual/content-editor-multilingual-config";
import type {
  ContentEditorBulkApproveResult,
  ContentEditorBulkProgressListener,
  ContentEditorNearbyStrings,
  ContentEditorStringScreenshots,
} from "@/components/content-editor/shared/dependencies";
import { refreshStringScreenshots } from "@/components/content-editor/side-by-side/use-string-screenshots";
import type {
  ContentEditorContentKind,
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorSegment,
  ContentEditorSegmentCommentInput,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";
import {
  canUseGoSvcCat,
  isContentEditorGroupingAvailable,
  isExternalTmsContentEditorProject,
  isNativeContentEditorFile,
  type ContentEditorProjectSource,
} from "@/components/content-editor/shared/content-editor-native-project";
import { ContentEditorGroupingView } from "../groups/content-editor-grouping-view";
import type { ContentEditorGroupingController } from "../groups/content-editor-grouping-context";
import type { ContentEditorGroupVariantSaveInput } from "@/packages/content-editor/translating-identical-strings/group-variants-controller";
import { useContentEditorGroupingMode } from "../groups/use-content-editor-grouping-mode";
import { isGroupTranslationDivergent } from "@/packages/strings/describing-strings/repeat-count";
import { strictestMaxLength } from "@/packages/content-editor/translating-identical-strings/string-copies";
import { groupMessages } from "../groups/content-editor-groups.messages";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { isCatDocumentFileViewSegmentId } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";
import {
  attemptCatPageNavigation,
  type ContentEditorPageNavigationGuard,
  type ContentEditorPageNavigationGuardRef,
} from "@/components/content-editor/workspace/content-editor-page-navigation-guard";
import { CONTENT_EDITOR_GRID_PAGE_LIMIT } from "@/components/content-editor/workspace/content-editor-workspace-page-limit";

import {
  isFileBackedCatSegment,
  resolveCatLinkedIssueTranslationKeyId,
} from "@/packages/content-editor/linking-queries/linkable-strings";
import {
  ContentEditorLinkedIssuesDialog,
  type ContentEditorLinkedIssueSegmentContext,
} from "@/components/content-editor/issues/content-editor-linked-issues-dialog";

import {
  createContentEditorLoadingWorkspaceState,
  narrowToLinkedSegment,
  projectFileCatToWorkspaceState,
  resolveCatFileIdentity,
} from "./project-file-content-editor-mapper";
import {
  isParseBackDocumentPath,
  saveDocumentCopyAndDrafts,
  type DocumentParseBackResult,
} from "./content-editor-document-parse-back";
import type { CatDocumentParseBackResponse } from "@/lib/go-svc/go-svc-cat-document.types";
import {
  ContentEditorStaleFileError,
  storedFileIdFromAssetSrc,
  type ContentEditorFileSaveOptions,
  type ContentEditorFileSaveResult,
} from "@/packages/content-editor/working-together/file-save";
import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import { projectFileCatWorkspaceMessages } from "./project-file-content-editor-workspace.messages";
import { buildSaveQaReport } from "./content-editor-save-qa-report";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";
import { useContentEditorQaSaveOverride } from "./content-editor-qa-save-override-dialog";
import {
  CAT_SEGMENT_SPELLING_MODE,
  fetchCatSegmentValidation,
  type StrayTextAllowance,
} from "./project-file-content-editor-validation";
import { useProjectSpellcheckDictionary } from "./spellcheck-dictionary-context";
import { SpellcheckDictionaryProvider } from "@/packages/content-editor/showing-checks/spellcheck-dictionary";
import { useCatScanFindings } from "./use-cat-scan-findings";
import { contentEditorMqmErrorSectionMessages as mqmErrorSectionMessages } from "@/packages/content-editor/showing-checks/mark-error-section.messages";
import {
  qaMqmAnnotationBody,
  type QaMqmFormValues,
} from "@/packages/qa/reviewing-findings/qa-mqm-error-form";
import { qaMqmMessages } from "@/packages/qa/reviewing-findings/qa-mqm.messages";
import {
  useContentEditorMutations,
  type ContentEditorSegmentFileIdentity,
} from "./use-content-editor-mutations";
import { useContentEditorLinkedSegmentSeek } from "./use-content-editor-linked-segment-seek";
import { useContentEditorSegmentQuery } from "./use-content-editor-segment-query";
import { useContentEditorWorkspaceQuerySync } from "./use-content-editor-workspace-query-sync";
import { contentEditorLastStringStorageKey } from "../workspace/last-string-storage";
import { ContentEditorTaskScopeProvider } from "../shared/content-editor-task-scope-context";
import { projectFileCatApiMessages } from "./project-file-content-editor-api.messages";
import { downloadProjectFileContentEditorExport } from "./project-file-content-editor-export";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";

const DOCUMENT_PARSE_BACK_LISTED_KEYS = 5;

function initialTargetLocale(targetLocales: string[], highlightLocale: string | null) {
  if (highlightLocale && targetLocales.includes(highlightLocale)) {
    return highlightLocale;
  }

  return targetLocales[0] ?? "";
}

function toServerQueueFilterForExport(filter: ContentEditorQueueFilter) {
  return isServerQueueFilter(filter) ? filter : "all";
}

/** The message for a refused MQM error: why the latest scan cannot take it, or a retry hint. */
function mqmErrorFailureMessage(error: unknown) {
  const code = error instanceof GoSvcClientError ? error.code : null;
  if (code === "qa_scan_not_found") return mqmErrorSectionMessages.scanNotFound;
  if (code === "qa_scan_not_scored") return mqmErrorSectionMessages.scanNotScored;
  if (code === "qa_segment_not_scanned") return mqmErrorSectionMessages.segmentNotScanned;
  return qaMqmMessages.annotateFailed;
}

export function ProjectFileContentEditorWorkspace({
  organizationSlug,
  projectId,
  projectSource,
  sourceLocale,
  sourcePath,
  externalResourceId = null,
  resourceType,
  targetLocale: targetLocaleProp,
  targetLocales,
  onOpenTranslationLocale,
  highlightLocale = null,
  repositoryScope = null,
  canLookupFreshContext = true,
  isRepositoryMissing = false,
  initialSegmentKey = null,
  initialQueueFilter = "all",
  initialQueueSort = "file_order",
  initialSearch = "",
  initialQueueFilterQualifier,
  initialQueueAdvanced,
  jobId = null,
  sourcePathsFilter = null,
  branch = null,
  layout = "default",
  className,
  pageNavigationGuardRef,
  canWriteDictionaries = false,
  taskScoped = false,
  taskAiSuggestionAllowed = false,
  taskCanFindReplace = false,
  canReviewQaFindings = false,
  canImportTranslations = false,
}: {
  organizationSlug: string;
  projectId: string;
  projectSource?: ContentEditorProjectSource;
  sourceLocale: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale?: string;
  targetLocales?: string[];
  onOpenTranslationLocale?: (locale: string, segmentKey: string) => void;
  highlightLocale?: string | null;
  /** Repositories String Context searches; null searches the project's repositories. */
  repositoryScope?: { provider: "github" | "gitlab" | "bitbucket"; fullName: string }[] | null;
  canLookupFreshContext?: boolean;
  /** The project has no code repository, so the button for lookups says to connect one. */
  isRepositoryMissing?: boolean;
  initialSegmentKey?: string | null;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  /**
   * The job whose page the editor was opened from, for the files that go with it. The strings of a
   * job made of strings open in the project's editor, which gets the job in its filter.
   */
  jobId?: string | null;
  sourcePathsFilter?: string | null;
  branch?: string | null;
  layout?: "default" | "fullscreen";
  className?: string;
  pageNavigationGuardRef?: ContentEditorPageNavigationGuardRef;
  canWriteDictionaries?: boolean;
  /**
   * The person is here through a task they own and not through the project's team (a vendor,
   * or a member given a task outside their teams). They may read, save, comment, look up
   * memory and glossary matches, see history and attached screenshots, and download. Everything
   * about the project itself is closed to them, so it is neither asked for nor offered.
   */
  taskScoped?: boolean;
  /** For someone here through a task: whether their role runs AI actions. */
  taskAiSuggestionAllowed?: boolean;
  /** For someone here through a task: whether their role may find and replace. */
  taskCanFindReplace?: boolean;
  /** Whether the person's role may review QA findings and mark MQM errors. */
  canReviewQaFindings?: boolean;
  /** Whether the person's role may import a bilingual file. */
  canImportTranslations?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const followKeyTranslationJob = useKeyTranslationJobRefresh({
    organizationSlug,
    projectId,
    goSvcClient,
    onJobEnded: (jobId, job) =>
      toastKeyTranslationJobProblem(intl, jobId, job, () =>
        attemptCatPageNavigation(resolvedPageNavigationGuardRef, () =>
          router.push(
            `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}`,
          ),
        ),
      ),
  });
  const isExternalProject = isExternalTmsContentEditorProject({
    projectId,
    projectSource,
  });
  const catGoSvcClient = canUseGoSvcCat({
    projectId,
    projectSource,
    externalResourceId,
  })
    ? goSvcClient
    : undefined;
  const nativeTargetBatcher = useNativeTargetBatcher({
    client: goSvcClient,
    organizationSlug,
    projectId,
    enabled: Boolean(catGoSvcClient),
  });
  // A save writes a row's target query, and imports and bulk actions invalidate them. Either way
  // the server now holds something newer than the queue page that primed the batcher.
  useEffect(() => {
    if (!nativeTargetBatcher) return;
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated") return;
      if (!parseProjectFileCatSegmentTargetQueryKey(event.query.queryKey)) return;
      const { action } = event;
      if (action.type === "invalidate" || (action.type === "success" && action.manual)) {
        nativeTargetBatcher.forgetPrimed();
      }
    });
  }, [nativeTargetBatcher, queryClient]);
  const qaPolicyQuery = useQuery({
    queryKey: ["project-qa-reports", organizationSlug, projectId],
    queryFn: () =>
      createProjectQaReportClient(goSvcClient).listReports({
        param: { organizationSlug, projectId },
      }),
    enabled: Boolean(organizationSlug && projectId) && !isExternalProject && !taskScoped,
    staleTime: 30_000,
  });
  // The project settings page shares this query, so a change there shows here on return.
  const editorBehaviorQuery = useQuery({
    queryKey: ["project-content-editor-behavior", organizationSlug, projectId],
    queryFn: async () =>
      (await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
    enabled: Boolean(organizationSlug && projectId && catGoSvcClient) && !taskScoped,
    staleTime: 30_000,
  });
  const editorBehavior = editorBehaviorQuery.data;
  const aiFeaturesAccess = useAiFeaturesAccess(editorBehavior?.aiDisabledBy ?? null);
  // Someone here through a task is offered only the AI suggestion, and no plans.
  const aiFeaturesAllowed = aiFeaturesAccess.status === "allowed" && !taskScoped;
  // They cannot read the workspace's plan, so their role decides whether it is offered and the
  // service refuses a suggestion the plan does not include.
  const aiSuggestionAllowed = taskScoped
    ? taskAiSuggestionAllowed && aiFeaturesAccess.status !== "switched_off"
    : aiFeaturesAllowed;
  const upgradePlanHref =
    aiFeaturesAccess.status === "denied" && !taskScoped
      ? { organizationSlug, href: buildAvailablePlansHref(organizationSlug) }
      : null;
  const [openedSegmentKey, setOpenedSegmentKey] = useState<string | null>(null);
  const [linkedIssuesOpen, setLinkedIssuesOpen] = useState(false);
  const [linkedIssuesSegment, setLinkedIssuesSegment] =
    useState<ContentEditorLinkedIssueSegmentContext | null>(null);
  const internalPageNavigationGuardRef = useRef<ContentEditorPageNavigationGuard | null>(null);
  const resolvedPageNavigationGuardRef = pageNavigationGuardRef ?? internalPageNavigationGuardRef;
  const retainedSegmentIdentityRef = useRef<
    ((externalStringId: string) => ContentEditorSegmentFileIdentity | undefined) | null
  >(null);
  // Most files open on the grid; the workspace reports the layout's real page size.
  const [pageLimit, setPageLimit] = useState(CONTENT_EDITOR_GRID_PAGE_LIMIT);
  const [targetLocaleState, setTargetLocaleState] = useState(
    () => targetLocaleProp ?? initialTargetLocale(targetLocales ?? [], highlightLocale),
  );

  useEffect(() => {
    if (targetLocaleProp) {
      setTargetLocaleState(targetLocaleProp);
      return;
    }

    setTargetLocaleState((current) => {
      const locales = targetLocales ?? [];
      if (current && locales.includes(current)) {
        return current;
      }

      return initialTargetLocale(locales, highlightLocale);
    });
  }, [highlightLocale, targetLocaleProp, targetLocales]);

  const targetLocale = targetLocaleProp ?? targetLocaleState;
  const syncedLanguage = useSyncedLanguage({
    projectId,
    locale: targetLocale.trim(),
    enabled: !isExternalProject && !taskScoped,
  });
  const spellcheckDictionary = useProjectSpellcheckDictionary({
    organizationSlug,
    projectId,
    locale: targetLocale,
    canWriteDictionaries,
    enabled: !taskScoped,
    synced: syncedLanguage,
  });
  const showLocaleSelector = !targetLocaleProp && (targetLocales?.length ?? 0) > 0;
  const [failures] = useState(() => new ContentEditorFailures());
  const [refusedSaves] = useState(() => new ContentEditorRefusedSaves());
  // Decided before the queue loads so the grouped flag never flips the queue key mid-load.
  // A task owner groups identical strings within the task's file only: the group scope below
  // is this file, and the service refuses a wider one for them.
  const groupingSupported =
    Boolean(catGoSvcClient) && isContentEditorGroupingAvailable({ provider: null }, sourcePath);
  const groupingMode = useContentEditorGroupingMode({
    client: goSvcClient,
    organizationSlug,
    projectId,
    enabled: groupingSupported,
    readsProjectDefault: !taskScoped,
    initialSegmentKey,
    navigationGuardRef: resolvedPageNavigationGuardRef,
  });
  const isGrouped = groupingSupported && groupingMode.view === "grouped";
  const groupSourcePaths = useMemo(
    () =>
      sourcePathsFilter
        ?.split(",")
        .map((path) => path.trim())
        .filter(Boolean),
    [sourcePathsFilter],
  );

  const {
    contentEditorQuery,
    keepsRows,
    contentEditorFile,
    search,
    setSearch,
    queueFilter,
    setQueueFilter,
    queueSort,
    setQueueSort,
    queueFilterQualifier,
    setQueueFilterQualifier,
    queueAdvanced,
    setQueueAdvanced,
    listAdvanced,
    debouncedSearch,
    isSearchPending,
    pagination,
    loadNextPage,
    loadNextSeekPage,
    findNextUntranslated,
    queueIdentity,
    isFetchingPage,
    queueSync,
    liveSync,
    rowsCanMove,
    baseQueryKey,
  } = useContentEditorSegmentQuery({
    organizationSlug,
    projectId,
    sourcePath,
    externalResourceId,
    resourceType,
    targetLocale,
    enabled: Boolean(targetLocale) && groupingMode.ready,
    initialQueueFilter,
    initialQueueSort,
    // A link to a string opens with its key in the search box, so the list shows that string.
    initialSearch: initialSegmentKey ?? initialSearch,
    initialQueueFilterQualifier,
    initialQueueAdvanced,
    pageLimit,
    goSvcClient: catGoSvcClient,
    onQueueTargets: nativeTargetBatcher?.prime,
    projectSource,
    sourcePaths: sourcePathsFilter,
    grouped: isGrouped,
    branch,
  });
  const harmoniaReads = useHarmoniaReads();
  const harmoniaUserId = harmoniaReads?.owner.userId ?? "";
  const harmoniaUserName = harmoniaReads?.userName;
  const liveRows = contentEditorFile?.segments;
  // A list that is narrowed or merged has fewer rows than its files have strings.
  const liveStringCount =
    rowsCanMove || isGrouped || pagination?.isTotalPartial ? undefined : pagination?.totalCount;
  const liveCanEdit = contentEditorFile?.canEditTranslations ?? false;
  const liveCanApprove = contentEditorFile?.canApproveTranslations ?? false;
  const liveCanManage = contentEditorFile?.canManageStrings ?? false;
  useLayoutEffect(() => {
    liveSync?.configure({
      organizationSlug,
      projectId,
      branch: resolvedProjectBranchName(branch),
      targetLocale,
      fileIdentity: { sourcePath, externalResourceId, resourceType },
      rows: liveRows ?? [],
      queryKey: baseQueryKey,
      rowsCanMove,
      grouped: isGrouped,
      stringCount: liveStringCount,
      viewer: {
        userId: harmoniaUserId,
        userName: harmoniaUserName,
        taskScoped,
        canEdit: liveCanEdit,
        canApprove: liveCanApprove,
        canManage: liveCanManage,
      },
    });
  }, [
    baseQueryKey,
    branch,
    externalResourceId,
    harmoniaUserId,
    harmoniaUserName,
    isGrouped,
    liveCanApprove,
    liveCanEdit,
    liveCanManage,
    liveRows,
    liveStringCount,
    liveSync,
    organizationSlug,
    projectId,
    resourceType,
    rowsCanMove,
    sourcePath,
    targetLocale,
    taskScoped,
  ]);
  // Row translations are cached without going stale, but teammates and agents change them
  // outside this page. Opening a file (or another locale of it) marks them stale, so rows read
  // again as they mount instead of showing what was cached on a past visit. A layout effect
  // runs before the rows' own effects subscribe them, so each row fetches once.
  // With live reads, the feed brings the open file's rows up to date instead.
  useLayoutEffect(() => {
    if (liveSync) {
      liveSync.opened();
      return;
    }
    void queryClient.invalidateQueries({
      queryKey: ["project-file-content-editor-segment-target", organizationSlug, projectId],
    });
  }, [
    liveSync,
    queryClient,
    organizationSlug,
    projectId,
    sourcePath,
    externalResourceId,
    targetLocale,
    branch,
  ]);
  // The project's QA rules. Someone here through a task cannot read the project's QA settings,
  // so the service sends them with the queue: their saves meet the same rules as everyone's.
  // Stable while the rules stay the same: a new reference on every queue page would give
  // validateFormat a new identity and re-run QA on every visible row.
  const qaPolicy: QaCheckPolicy = useStableValue(
    (taskScoped
      ? (contentEditorFile?.qaChecks as QaCheckPolicy | undefined)
      : qaPolicyQuery.data?.settings.checks) ?? DEFAULT_QA_POLICY,
  );
  const taskScope = useMemo(() => ({ taskScoped }), [taskScoped]);

  // Another file or language starts without what went wrong in the last one.
  useEffect(() => () => failures.reset(), [failures, sourcePath, targetLocale]);

  // Said once for each list read: it is asked for again until the server answers.
  const keptRowsError = keepsRows ? contentEditorQuery.error : null;
  const keptRowsRead = `${queueIdentity}:${contentEditorQuery.dataUpdatedAt}`;
  const toldKeptRowsRead = useRef<string | null>(null);
  const keptRowsFailure = useRef<ContentEditorFailure | null>(null);
  useEffect(() => {
    if (!keptRowsError) {
      // The list was read after all.
      if (keptRowsFailure.current && failures.page === keptRowsFailure.current) {
        failures.clearPage();
      }
      keptRowsFailure.current = null;
      return;
    }
    if (toldKeptRowsRead.current === keptRowsRead) return;
    toldKeptRowsRead.current = keptRowsRead;
    keptRowsFailure.current = {
      title: intl.formatMessage(projectFileCatWorkspaceMessages.refreshFailed),
      reason: keptRowsError.message,
    };
    failures.showOnPage(keptRowsFailure.current);
  }, [failures, intl, keptRowsError, keptRowsRead]);

  const isListReady =
    contentEditorQuery.isSuccess &&
    !contentEditorQuery.isPlaceholderData &&
    !isFetchingPage &&
    !isSearchPending;
  // A link to a string opens it wherever it is in the file, even when its filter hides it.
  const linkSeek = useContentEditorLinkedSegmentSeek({
    failures,
    linkKey: openedSegmentKey ? null : initialSegmentKey,
    scopeIdentity: `${projectId}\0${sourcePath}\0${targetLocale ?? ""}`,
    segments: contentEditorFile?.segments,
    ready: isListReady,
    hasMore: Boolean(pagination?.hasMore),
    loadNextPage: loadNextSeekPage,
    queueFilter,
    search,
    queueFilterQualifier,
    queueAdvanced,
    setQueueFilter,
    setSearch,
    setQueueFilterQualifier,
    setQueueAdvanced,
  });

  // While the search is the key of the string a link (or Open translation) opened, the list shows
  // that string alone, not the other strings whose key or text contains it. Clearing or changing
  // the search shows them again.
  // A string found but not by its key search (a legacy HTML key) opens in the whole list.
  const linkedSearchKey =
    openedSegmentKey ??
    (linkSeek.settled
      ? linkSeek.foundKey && linkSeek.linkSearch === linkSeek.foundKey
        ? linkSeek.foundKey
        : null
      : initialSegmentKey);
  const linkedSearchActive = Boolean(linkedSearchKey) && search.trim() === linkedSearchKey?.trim();
  const linkedOnlySegment = linkedSearchActive ? linkedSearchKey : null;
  // Without a link, the file opens on the string that was open last in it, in this language.
  const { user } = useAuth();
  const lastString = {
    storageKey: contentEditorLastStringStorageKey(user?.id ?? "anonymous"),
    place: JSON.stringify([
      organizationSlug,
      projectId,
      resolvedProjectBranchName(branch),
      sourcePath,
      externalResourceId,
      sourcePathsFilter,
      // Taking the job out of the filter later does not make it another place.
      jobId ?? initialQueueAdvanced?.jobId ?? null,
      targetLocale,
    ]),
    list: JSON.stringify([
      queueFilter,
      queueSort,
      search.trim(),
      queueFilterQualifier ?? null,
      serializeAdvancedQueueFilter(listAdvanced) ?? null,
      isGrouped,
    ]),
    opensLink: linkedSearchActive,
    isOpeningLink: !linkSeek.settled,
    // A page read now would cancel the read that replaces this browser's copy of the list.
    isListReady: isListReady && !contentEditorQuery.isFetching,
    hasMoreRows: Boolean(pagination?.hasMore),
    loadMoreRows: loadNextSeekPage,
  };
  // Once the person leaves the link's string, the link is no longer in the address, so a reload
  // keeps their own search instead of opening the string again.
  const leftSegmentLink =
    Boolean(initialSegmentKey) &&
    (Boolean(openedSegmentKey) ||
      (linkSeek.settled && (!linkSeek.foundKey || search.trim() !== linkSeek.linkSearch.trim())));

  useContentEditorWorkspaceQuerySync({
    queueFilter,
    queueSort,
    search,
    debouncedSearch,
    queueFilterQualifier,
    queueAdvanced: listAdvanced,
    dropSegmentLink: leftSegmentLink,
  });

  const [isExporting, setIsExporting] = useState(false);
  const [isImportingBilingualFile, setIsImportingBilingualFile] = useState(false);

  const isNativeProject = !isExternalProject && isNativeContentEditorFile(contentEditorFile);
  // The job the editor opened on, also after "Show all strings" takes it out of the filter.
  const [openedFromJobId] = useState(jobId ?? initialQueueAdvanced?.jobId ?? null);
  const referenceFilesQuery = useJobReferenceFiles(
    organizationSlug,
    isNativeProject ? openedFromJobId : null,
  );
  const hasReferenceFiles =
    referenceFilesQuery.isLoadingError || (referenceFilesQuery.data?.length ?? 0) > 0;
  const handleDownloadFilteredView = useCallback(
    async (format: ContentEditorFilteredExportFormat) => {
      if (!targetLocale || isExporting) {
        return;
      }

      setIsExporting(true);
      failures.clearPage();
      try {
        const { exported, truncated } = await downloadProjectFileContentEditorExport({
          goSvcClient,
          organizationSlug,
          projectId,
          sourcePath,
          targetLocale,
          sourceLocale,
          format,
          search: debouncedSearch,
          queueFilter: toServerQueueFilterForExport(queueFilter),
          queueSort,
          queueFilterQualifier,
          queueAdvanced: listAdvanced,
          externalResourceId,
          resourceType,
          sourcePaths: sourcePathsFilter,
          batchNativeTargets: isNativeProject,
          // The list shows the linked string alone: export only it, not every search match.
          onlySegment: linkedOnlySegment,
          branch,
          intl,
        });
        if (truncated) {
          failures.showOnPage({
            title: intl.formatMessage(projectFileCatApiMessages.filteredExportIncomplete),
            reason: intl.formatMessage(projectFileCatApiMessages.filteredExportTruncated, {
              count: exported,
            }),
          });
        }
      } catch (error) {
        // The dialog is closed by now, so nothing else says that no file came.
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatApiMessages.failedToExportQueue),
          reason: failureReason(error),
        });
      } finally {
        setIsExporting(false);
      }
    },
    [
      branch,
      goSvcClient,
      debouncedSearch,
      externalResourceId,
      failures,
      intl,
      isExporting,
      linkedOnlySegment,
      isNativeProject,
      organizationSlug,
      projectId,
      queueFilter,
      queueSort,
      queueFilterQualifier,
      listAdvanced,
      resourceType,
      sourceLocale,
      sourcePath,
      sourcePathsFilter,
      targetLocale,
    ],
  );

  const wholeTranslation = useCopyWholeTranslation({
    failures,
    sourceFileUrl:
      contentEditorFile?.documentView?.sourceAssetUrl ??
      contentEditorFile?.filePreview?.sourceAssetUrl,
    goSvcClient,
    organizationSlug,
    projectId,
    sourcePath,
    targetLocale,
    sourceLocale,
    externalResourceId,
    resourceType,
    batchNativeTargets: isNativeProject,
    branch,
  });

  const handleImportBilingualFile = useCallback(
    async (
      file: File,
      status: TranslationImportStatus,
      protections?: TranslationImportProtections,
      onSent?: SentBytes,
    ) => {
      if (!targetLocale) {
        throw new Error(intl.formatMessage(contentEditorImportDialogMessages.importFailed));
      }
      setIsImportingBilingualFile(true);
      try {
        const result = await postCatBilingualImport(goSvcClient, {
          organizationSlug,
          projectId,
          sourcePath,
          locale: targetLocale,
          file,
          fallbackMessage: intl.formatMessage(contentEditorImportDialogMessages.importFailed),
          branch,
          status,
          protections,
          onSent,
        });
        // An import changes translations the editor cannot name; the list keeps its rows in place.
        await Promise.all([
          queueSync.refreshAfterUnknownChanges(),
          invalidateContentEditorTargets(queryClient, { organizationSlug, projectId }),
          queryClient.invalidateQueries({
            queryKey: ["project-files", organizationSlug, projectId],
          }),
          queryClient.invalidateQueries({
            queryKey: ["project-file-progress", organizationSlug, projectId],
          }),
        ]);
        return result;
      } finally {
        setIsImportingBilingualFile(false);
      }
    },
    [
      branch,
      goSvcClient,
      intl,
      organizationSlug,
      projectId,
      queryClient,
      queueSync,
      sourcePath,
      targetLocale,
    ],
  );
  const availableQueueFilters = useMemo(
    () =>
      // Offered only where source text is reviewed. Kept until the setting loads, so that a link
      // to these strings opens them.
      resolveAvailableCatQueueFilters(contentEditorFile?.provider?.kind).filter(
        (filter) =>
          filter !== "source_review" ||
          editorBehavior === undefined ||
          editorBehavior.sourceReviewRequired,
      ),
    [contentEditorFile?.provider?.kind, editorBehavior],
  );
  const availableQueueSorts = useMemo(
    () => resolveAvailableCatQueueSorts(contentEditorFile?.provider?.kind),
    [contentEditorFile?.provider?.kind],
  );

  useEffect(() => {
    if (!contentEditorFile) {
      return;
    }

    if (availableQueueFilters.includes(queueFilter)) {
      return;
    }

    setQueueFilter("all");
    setQueueFilterQualifier(undefined);
    setQueueAdvanced(undefined);
  }, [
    availableQueueFilters,
    contentEditorFile,
    queueFilter,
    setQueueAdvanced,
    setQueueFilter,
    setQueueFilterQualifier,
  ]);

  useEffect(() => {
    if (!contentEditorFile) {
      return;
    }

    if (availableQueueSorts.includes(queueSort)) {
      return;
    }

    setQueueSort("file_order");
  }, [availableQueueSorts, contentEditorFile, queueSort, setQueueSort]);

  const recountFile = useRecountContentEditorFile(organizationSlug, projectId);
  const {
    saveTranslation,
    postComment,
    resolveComment,
    uploadCommentImage,
    listFollowedThreads,
    setThreadFollowed,
    editComment,
    deleteComment,
    regenerateImage,
    editImage,
    uploadImage,
    treatAsImage,
    treatAsVideo,
    setStringsHidden,
    setStringsLocked,
    approveSourceText,
    undoSourceApproval,
    isSavingSourceReview,
    setMaxLength,
    setMaxLengths,
    deleteComments,
    isSavingMaxLength,
    setSourceText,
    isSavingSourceText,
    editSegments,
    isEditingSegments,
    sendBack,
    isSendingBack,
    setTags,
    setDesignUrl,
    setKeyContext,
    isSavingKeyDetails,
    isImageBusy,
    isImageGenerating,
    generatingImageSegmentId,
  } = useContentEditorMutations({
    organizationSlug,
    projectId,
    projectSource,
    sourcePath,
    targetLocale,
    contentEditorFile,
    retainedSegmentIdentityRef,
    queueSync,
    goSvcClient: catGoSvcClient,
    branch,
    groupScope: isGrouped
      ? {
          sourcePath,
          ...(groupSourcePaths?.length ? { sourcePaths: groupSourcePaths } : {}),
        }
      : null,
    liveSync,
    refusedSaves,
    failures,
    onTranslationSaved: recountFile,
    onApprovalSynced: () => {
      invalidateContentEditorIntercomPushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorSanityPushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorBrazePushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorGoogleDrivePushQueries(queryClient, organizationSlug, projectId);
    },
  });

  const narrowedFile = useMemo(
    () =>
      contentEditorFile && linkedOnlySegment
        ? narrowToLinkedSegment(contentEditorFile, linkedOnlySegment)
        : contentEditorFile,
    [contentEditorFile, linkedOnlySegment],
  );
  const isNarrowedToLinkedSegment = Boolean(narrowedFile && narrowedFile !== contentEditorFile);
  // The narrowed list is one row: no more pages to read, and the count is that row.
  const queuePagination = useMemo(
    () =>
      isNarrowedToLinkedSegment && pagination
        ? {
            ...pagination,
            offset: 0,
            returnedCount: 1,
            totalCount: 1,
            hasMore: false,
            wordCount: undefined,
          }
        : pagination,
    [isNarrowedToLinkedSegment, pagination],
  );
  const workspaceState = useMemo(() => {
    if (!narrowedFile) {
      return null;
    }

    return projectFileCatToWorkspaceState(narrowedFile, sourceLocale, intl);
  }, [narrowedFile, intl, sourceLocale]);
  const fileMessageFormat = contentEditorFile?.messageFormat;
  // Each queue page or refetch rebuilds this array. Keep one reference while it is equal,
  // or validateFormat changes identity and QA re-runs for every loaded row.
  const filePlaceholderPatterns = useStableValue(contentEditorFile?.placeholderPatterns);

  const glossaryTermsForQaGate = useCallback(
    async (sourceText: string, targetLocale: string): Promise<ContentEditorGlossaryTerm[]> => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.concordance.$post({
        param: { organizationSlug, projectId },
        json: {
          sourceLocale,
          targetLocale,
          sourceText,
        },
      });
      if (response.status !== 200) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.qaValidationRequired));
      }
      const body = await response.json();
      return body.concordance.glossaryTerms;
    },
    [intl, organizationSlug, projectId, sourceLocale],
  );
  const loadStrayTextAllowance = useCallback(
    async (sourceText: string, targetLocale: string): Promise<StrayTextAllowance> => {
      const [glossaryTerms, guidance] = await Promise.all([
        glossaryTermsForQaGate(sourceText, targetLocale),
        goSvcClient.guidelines.getEditorGuidance(organizationSlug, projectId),
      ]);
      return {
        allowedTerms: glossaryTerms.filter((term) => !term.forbidden).map((term) => term.target),
        instructions: guidance.styleGuide,
      };
    },
    [glossaryTermsForQaGate, goSvcClient, organizationSlug, projectId],
  );

  const validateFormat = useCallback(
    async (
      segment: ContentEditorSegment,
      value: string,
      glossaryTerms: ContentEditorGlossaryTerm[] = [],
      options?: { signal?: AbortSignal },
    ) => {
      const validation = await fetchCatSegmentValidation(
        {
          sourceText: segment.sourceText,
          targetText: value,
          sourcePath: segment.sourcePath?.trim() || sourcePath,
          targetLocale: segment.targetLocale,
          maxLength: segment.maxLength,
          messageFormat: segment.messageFormat ?? fileMessageFormat,
          placeholderPatterns: segment.placeholderPatterns ?? filePlaceholderPatterns,
          acceptedWords: spellcheckDictionary.acceptedWords,
          caseSensitiveWords: spellcheckDictionary.caseSensitiveWords,
          signal: options?.signal,
          intl,
          policy: qaPolicy,
          loadStrayTextAllowance: () =>
            loadStrayTextAllowance(segment.sourceText, segment.targetLocale),
        },
        goSvcClient,
      );

      if (!validation.ok) {
        if (validation.error.code === "aborted") {
          const abortError = new Error("Segment validation aborted.");
          abortError.name = "AbortError";
          throw abortError;
        }

        return [
          {
            id: "validation-unavailable",
            label: intl.formatMessage(projectFileCatWorkspaceMessages.validationUnavailableLabel),
            status: "warn" as const,
            message: validation.error.message,
            category: "qa" as const,
          },
          ...applyEditorQaPolicy(
            glossaryFormatChecksForSegment(segment.sourceText, value, glossaryTerms, intl),
            qaPolicyForLocale(qaPolicy, segment.targetLocale),
          ),
        ];
      }

      return [
        ...validation.value,
        ...applyEditorQaPolicy(
          glossaryFormatChecksForSegment(segment.sourceText, value, glossaryTerms, intl),
          qaPolicyForLocale(qaPolicy, segment.targetLocale),
        ),
      ];
    },
    [
      fileMessageFormat,
      filePlaceholderPatterns,
      goSvcClient,
      intl,
      qaPolicy,
      sourcePath,
      loadStrayTextAllowance,
      spellcheckDictionary.acceptedWords,
      spellcheckDictionary.caseSensitiveWords,
    ],
  );

  const runGuidelineCheck = useCallback(
    async (segment: ContentEditorSegment, value: string, options?: { signal?: AbortSignal }) =>
      fetchEditorGuidelineChecks(
        {
          organizationSlug,
          projectId,
          sourceLocale,
          sourceText: segment.sourceText,
          targetText: value,
          targetLocale: segment.targetLocale,
          segmentId: segment.id,
          label: intl.formatMessage(contentEditorGuidelineCheckMessages.label),
          limitMessage: intl.formatMessage(contentEditorGuidelineCheckMessages.limitReached),
          severity: qaCheckLevelForLocale(qaPolicy.guideline, segment.targetLocale).severity,
          signal: options?.signal,
        },
        goSvcClient,
      ),
    [goSvcClient, intl, organizationSlug, projectId, qaPolicy.guideline, sourceLocale],
  );
  const runGuidelineExplain = useCallback(
    async (
      segment: ContentEditorSegment,
      value: string,
      check: ContentEditorFormatCheck,
      options?: { signal?: AbortSignal },
    ) =>
      fetchEditorGuidelineExplain(
        {
          organizationSlug,
          projectId,
          sourceLocale,
          sourceText: segment.sourceText,
          targetText: value,
          targetLocale: segment.targetLocale,
          segmentId: segment.id,
          label: intl.formatMessage(contentEditorGuidelineCheckMessages.label),
          checkId: check.id,
          passageId: check.passageId,
          severity: qaCheckLevelForLocale(qaPolicy.guideline, segment.targetLocale).severity,
          signal: options?.signal,
        },
        goSvcClient,
      ),
    [goSvcClient, intl, organizationSlug, projectId, qaPolicy.guideline, sourceLocale],
  );
  const router = useRouter();
  const [keyTask, setKeyTask] = useState<{ stringIds: string[]; onSaved: () => void } | null>(null);
  // Whole-file and image rows have no translation key, so they can't join a key job or carry tags.
  const keyStringIds = useCallback(
    (segmentIds: string[]) =>
      segmentIds.filter(
        (segmentId) =>
          resolveCatLinkedIssueTranslationKeyId({
            isNativeProject: true,
            segmentId,
            contentKind: contentEditorFile?.segments.find(
              (item) => item.externalStringId === segmentId,
            )?.contentKind,
          }) != null,
      ),
    [contentEditorFile],
  );
  const openKeyTaskDialog = useCallback(
    (segmentIds: string[], onSaved: () => void) => {
      const stringIds = keyStringIds(segmentIds);
      if (stringIds.length === 0) {
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.noTaskStringsTitle),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.noTaskStrings),
        });
        return;
      }
      setKeyTask({ stringIds, onSaved });
    },
    [failures, intl, keyStringIds],
  );
  const [keyTags, setKeyTags] = useState<{ stringIds: string[]; onSaved: () => void } | null>(null);
  const openKeyTagsDialog = useCallback(
    (segmentIds: string[], onSaved: () => void) => {
      const stringIds = keyStringIds(segmentIds);
      if (stringIds.length === 0) {
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.noTagStringsTitle),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.noTagStrings),
        });
        return;
      }
      setKeyTags({ stringIds, onSaved });
    },
    [failures, intl, keyStringIds],
  );
  const [keyLimits, setKeyLimits] = useState<{
    stringIds: string[];
    sharedLimit: number | null;
    canRemove: boolean;
    onSaved: () => void;
  } | null>(null);
  const openKeyLimitDialog = useCallback(
    (segmentIds: string[], onSaved: () => void) => {
      const stringIds = keyStringIds(segmentIds);
      if (stringIds.length === 0) {
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.noLimitStringsTitle),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.noLimitStrings),
        });
        return;
      }
      const ticked = new Set(stringIds);
      const strings = (contentEditorFile?.segments ?? []).filter((segment) =>
        ticked.has(segment.externalStringId),
      );
      setKeyLimits({
        stringIds,
        sharedLimit: strings.length === ticked.size ? sharedMaxLength(strings) : null,
        // A ticked string that is not loaded may have a limit.
        canRemove:
          strings.length < ticked.size ||
          strings.some((segment) => segment.maxLength || segment.otherCopiesMaxLength),
        onSaved,
      });
    },
    [contentEditorFile, failures, intl, keyStringIds],
  );
  const [commentDeletion, setCommentDeletion] = useState<{
    stringIds: string[];
    onDeleted: () => void;
  } | null>(null);
  const openDeleteCommentsDialog = useCallback(
    (segmentIds: string[], onDeleted: () => void) => {
      const stringIds = keyStringIds(segmentIds);
      if (stringIds.length === 0) {
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.noCommentStringsTitle),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.noCommentStrings),
        });
        return;
      }
      setCommentDeletion({ stringIds, onDeleted });
    },
    [failures, intl, keyStringIds],
  );
  const { confirmQaSaveOverride, qaSaveOverrideDialog } = useContentEditorQaSaveOverride();
  const collectQaSaveFailures = useCallback(
    async (
      segment: {
        sourceText: string;
        sourcePath?: string | null;
        maxLength?: number | null;
        otherCopiesMaxLength?: number | null;
        messageFormat?: MessageFormat | null;
        placeholderPatterns?: readonly string[] | null;
      },
      locale: string,
      value: string,
      formatChecks?: readonly ContentEditorFormatCheck[],
    ): Promise<ContentEditorFormatCheck[]> => {
      if (!isNativeProject) return [];
      // Without a network nothing can be checked here. The save waits in the browser, and go-svc
      // checks it before it writes anything.
      if (liveSync && !navigator.onLine) return [];
      // Someone here through a task cannot read the project's QA settings (and `refetch` would
      // ask for them even with the query off), so the gate uses the rules sent with the queue.
      let policy: QaCheckPolicy = qaPolicy;
      if (!taskScoped) {
        const policyResult = await qaPolicyQuery.refetch();
        if (!policyResult.isSuccess || !policyResult.data) {
          throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.qaValidationRequired));
        }
        policy = policyResult.data.settings.checks;
      }
      policy = qaPolicyForLocale(policy, locale);
      const validation = await fetchCatSegmentValidation(
        {
          sourceText: segment.sourceText,
          targetText: value,
          sourcePath: segment.sourcePath ?? sourcePath,
          targetLocale: locale,
          // A save on a merged row writes every copy, so the strictest limit decides.
          maxLength: strictestMaxLength(segment.maxLength, segment.otherCopiesMaxLength),
          messageFormat: segment.messageFormat ?? fileMessageFormat,
          placeholderPatterns: segment.placeholderPatterns ?? filePlaceholderPatterns,
          acceptedWords: spellcheckDictionary.acceptedWords,
          caseSensitiveWords: spellcheckDictionary.caseSensitiveWords,
          intl,
          policy,
          loadStrayTextAllowance: () => loadStrayTextAllowance(segment.sourceText, locale),
        },
        goSvcClient,
      );
      if (!validation.ok) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.qaValidationRequired));
      }
      const glossarySetting = policy.glossary_violation;
      const glossaryTerms =
        glossarySetting.enabled &&
        glossarySetting.severity === "error" &&
        segment.sourceText.trim() &&
        value.trim()
          ? await glossaryTermsForQaGate(segment.sourceText, locale)
          : [];
      return qaSaveBlockingChecks(
        [
          ...validation.value,
          ...applyEditorQaPolicy(
            glossaryFormatChecksForSegment(segment.sourceText, value, glossaryTerms, intl),
            policy,
          ),
        ],
        formatChecks,
        { text: value, locale, guideline: policy.guideline },
      );
    },
    [
      liveSync,
      fileMessageFormat,
      filePlaceholderPatterns,
      goSvcClient,
      glossaryTermsForQaGate,
      intl,
      isNativeProject,
      qaPolicy,
      qaPolicyQuery,
      sourcePath,
      loadStrayTextAllowance,
      spellcheckDictionary.acceptedWords,
      spellcheckDictionary.caseSensitiveWords,
      taskScoped,
    ],
  );
  /** Bulk and batch writes pass `allowOverride: false` so they never open one dialog per row. */
  const resolveQaSaveFailures = useCallback(
    async (
      failures: readonly ContentEditorFormatCheck[],
      { allowOverride = true }: { allowOverride?: boolean } = {},
    ): Promise<TranslationSaveQaReport> => {
      if (failures.length === 0) return buildSaveQaReport([], false);
      const mustFix = failures.filter((check) => check.mustFix);
      if (mustFix.length > 0) {
        // A must-fix check has no save-anyway: only fixing the translation clears it.
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.qaMustFixSave, {
            checks: intl.formatList(new Set(mustFix.map((check) => check.label)), { type: "unit" }),
          }),
        );
      }
      if (allowOverride && (await confirmQaSaveOverride(failures))) {
        return buildSaveQaReport(failures, true);
      }
      throw new Error(
        intl.formatMessage(projectFileCatWorkspaceMessages.qaBlockedSave, {
          checks: intl.formatList(new Set(failures.map((check) => check.label)), { type: "unit" }),
        }),
      );
    },
    [confirmQaSaveOverride, intl],
  );
  const assertQaSaveAllowed = useCallback(
    async (
      segment: Parameters<typeof collectQaSaveFailures>[0],
      locale: string,
      value: string,
      formatChecks?: readonly ContentEditorFormatCheck[],
      options?: { allowOverride?: boolean },
    ) => {
      const failures = await collectQaSaveFailures(segment, locale, value, formatChecks);
      return resolveQaSaveFailures(failures, options);
    },
    [collectQaSaveFailures, resolveQaSaveFailures],
  );
  useLayoutEffect(
    () =>
      liveSync?.attachSaveCheck(({ segment, sourcePath, targetLocale, text, reportedChecks }) =>
        assertQaSaveAllowed(
          contentEditorFile?.segments.find(
            (entry) => entry.externalStringId === segment.externalStringId,
          ) ?? { ...segment, sourcePath },
          targetLocale,
          text,
          reportedChecks,
        ),
      ),
    [assertQaSaveAllowed, contentEditorFile, liveSync],
  );
  // A row whose strings came to differ can still be saved as one here: the person has been shown
  // the other text, and the server refuses to replace any that they have not.
  useLayoutEffect(
    () =>
      refusedSaves.attachSave(
        async (
          { sourcePath: cellSourcePath, targetLocale: locale, segmentId },
          { text, approve, reportedChecks },
        ) => {
          const segment = contentEditorFile?.segments.find(
            (entry) => entry.externalStringId === segmentId,
          );
          const qa = segment
            ? await assertQaSaveAllowed(segment, locale, text, reportedChecks)
            : undefined;
          try {
            await saveTranslation({
              externalStringId: segmentId,
              targetLocale: locale,
              text,
              approve: isNativeProject ? approve : undefined,
              qa,
              ...(segment
                ? {}
                : {
                    fileIdentity: {
                      sourcePath: cellSourcePath,
                      externalResourceId: undefined,
                      resourceType: undefined,
                    },
                  }),
            });
            return true;
          } catch (error) {
            if (error instanceof ContentEditorStaleTranslationError) return false;
            throw error;
          }
        },
        (segmentId) => void queueSync.refreshRows([segmentId]).catch(() => undefined),
      ),
    [
      assertQaSaveAllowed,
      contentEditorFile,
      isNativeProject,
      queueSync,
      refusedSaves,
      saveTranslation,
    ],
  );
  const assertSingleTargetSaveAllowed = useCallback(
    (segment: { occurrenceCount?: number; divergentLocales?: string[] }, locale: string) => {
      if (isGrouped && isGroupTranslationDivergent(segment, locale)) {
        throw new Error(intl.formatMessage(groupMessages.divergentSaveBlocked));
      }
    },
    [intl, isGrouped],
  );
  const acceptsWord = useMemo(() => {
    const accepted = {
      words: spellcheckDictionary.acceptedWords,
      caseSensitiveWords: spellcheckDictionary.caseSensitiveWords,
    };
    const isAcceptedWord = createSpellcheckWordMatcher(accepted);
    const isInAcceptedPhrase = createSpellcheckPhraseMatcher(accepted);
    // Chinese and Japanese have no spaces to find a word by.
    const isInAcceptedWord = aiChecksSpelling(targetLocale)
      ? createUnspacedSpellcheckWordMatcher(accepted)
      : null;
    return (word: string, text: string) =>
      isAcceptedWord(word) || (isInAcceptedWord ?? isInAcceptedPhrase)(word, text);
  }, [spellcheckDictionary.acceptedWords, spellcheckDictionary.caseSensitiveWords, targetLocale]);
  const [grammarAnswers] = useState<GrammarAnswerCache>(() => new Map());
  const runGrammarCheck = useCallback(
    (segment: ContentEditorSegment, value: string, options?: { signal?: AbortSignal }) =>
      fetchEditorGrammarChecks({
        organizationSlug,
        projectId,
        segment,
        value,
        policy: qaPolicy,
        acceptsWord,
        limitMessage: intl.formatMessage(contentEditorGrammarCheckMessages.limitReached),
        cache: grammarAnswers,
        signal: options?.signal,
      }),
    [acceptsWord, grammarAnswers, intl, organizationSlug, projectId, qaPolicy],
  );

  const checkUneditedMatch = useCallback<
    NonNullable<ContentEditorWorkspaceServices["checkUneditedMatch"]>
  >(
    (segment, value, matches, savedOrigin) =>
      uneditedMatchFormatCheck({ segment, value, matches, savedOrigin, policy: qaPolicy }),
    [qaPolicy],
  );

  const { getScanChecks, runQaChecks } = useCatScanFindings({
    organizationSlug,
    projectId,
    sourcePath,
    targetLocale,
    enabled: isNativeProject && !taskScoped,
    acceptsWord,
  });

  const resolveServerTargetQaChecks = useCallback(
    (
      segment: ContentEditorSegment,
      target: {
        text: string;
        qaChecks?: readonly ContentEditorFormatCheck[];
        qaSkippedModes?: readonly string[];
      },
      glossaryTerms: ContentEditorGlossaryTerm[] = [],
    ): ContentEditorFormatCheck[] | null => {
      // The server checked the row's own string only. Where another copy has a limit, check the
      // text here, against the strictest one.
      if (!target.qaChecks || segment.otherCopiesMaxLength) {
        return null;
      }

      const skippedModes = new Set(target.qaSkippedModes ?? []);
      const filteredChecks = withoutAcceptedSpelling(
        skippedModes.has(CAT_SEGMENT_SPELLING_MODE)
          ? target.qaChecks.filter((check) => check.category !== "spelling")
          : target.qaChecks,
        target.text,
        acceptsWord,
      );

      const localePolicy = qaPolicyForLocale(qaPolicy, segment.targetLocale);
      const liveChecks = [
        ...applyEditorQaPolicy(filteredChecks, localePolicy),
        ...applyEditorQaPolicy(
          glossaryFormatChecksForSegment(segment.sourceText, target.text, glossaryTerms, intl),
          localePolicy,
        ),
      ];
      const scanChecks = !taskScoped && getScanChecks ? getScanChecks(segment, target.text) : [];
      return mergeLiveAndScanFormatChecks(liveChecks, scanChecks);
    },
    [acceptsWord, getScanChecks, intl, qaPolicy, taskScoped],
  );
  // Missing means go-svc did not say: it still refuses what it must.
  const canManageStrings = contentEditorFile?.canManageStrings !== false;
  const canHideNativeStrings =
    isNativeProject &&
    canManageStrings &&
    !taskScoped &&
    Boolean(
      contentEditorFile?.segments.some((segment) => !isFileBackedCatSegment(segment.contentKind)),
    );

  const handleApprove = useCallback(
    async (
      segmentId: string,
      targetText: string,
      options?: {
        deferQueueRefresh?: boolean;
        formatChecks?: readonly ContentEditorFormatCheck[];
      },
    ) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }

      const segment = contentEditorFile.segments.find(
        (entry) => entry.externalStringId === segmentId,
      );
      if (
        isFileBackedCatSegment(segment?.contentKind) ||
        isCatDocumentFileViewSegmentId(segmentId, contentEditorFile.documentView)
      ) {
        const statusFallback = intl.formatMessage(
          segment?.contentKind === "video_file"
            ? projectFileCatWorkspaceMessages.failedToApproveVideo
            : projectFileCatWorkspaceMessages.failedToApproveImage,
        );
        if (isNativeProject) {
          try {
            await goSvcClient.cat.updateImageStatus(
              organizationSlug,
              projectId,
              {
                sourcePath,
                targetLocale,
                status: "approved",
              },
              withCatBranch(branch),
            );
            invalidateContentEditorIntercomPushQueries(queryClient, organizationSlug, projectId);
            invalidateContentEditorSanityPushQueries(queryClient, organizationSlug, projectId);
            invalidateContentEditorBrazePushQueries(queryClient, organizationSlug, projectId);
            invalidateContentEditorGoogleDrivePushQueries(queryClient, organizationSlug, projectId);
            return "reviewed" as const;
          } catch (error) {
            if (!isCatDeferredToApp(error)) {
              throw new Error(goSvcErrorMessage(error, statusFallback));
            }
          }
        }

        const response = await apiClient.api.orgs[":organizationSlug"].projects[
          ":projectId"
        ].files.detail.cat.images.status.$patch({
          param: { organizationSlug, projectId },
          query: withCatBranch(branch).query ?? {},
          json: {
            sourcePath,
            targetLocale,
            status: "approved",
          },
        });
        if (response.status !== 200) {
          throw new Error(await readApiError(response, statusFallback));
        }
        invalidateContentEditorIntercomPushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorSanityPushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorBrazePushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorGoogleDrivePushQueries(queryClient, organizationSlug, projectId);
        return "reviewed" as const;
      }

      let qa: TranslationSaveQaReport | undefined;
      if (segment) {
        assertSingleTargetSaveAllowed(segment, targetLocale);
        // Only bulk approve defers the queue refresh.
        qa = await assertQaSaveAllowed(segment, targetLocale, targetText, options?.formatChecks, {
          allowOverride: !options?.deferQueueRefresh,
        });
      }
      const translation = await saveTranslation({
        externalStringId: segmentId,
        text: targetText,
        approve: isNativeProject ? true : undefined,
        deferQueueRefresh: options?.deferQueueRefresh,
        qa,
      });
      if (translation.isApproved) {
        invalidateContentEditorIntercomPushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorSanityPushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorBrazePushQueries(queryClient, organizationSlug, projectId);
        invalidateContentEditorGoogleDrivePushQueries(queryClient, organizationSlug, projectId);
        return "reviewed";
      }
      return "needs_review";
    },
    [
      assertQaSaveAllowed,
      assertSingleTargetSaveAllowed,
      branch,
      contentEditorFile?.canEditTranslations,
      contentEditorFile?.documentView,
      contentEditorFile?.segments,
      goSvcClient,
      intl,
      isNativeProject,
      organizationSlug,
      projectId,
      queryClient,
      saveTranslation,
      sourcePath,
      targetLocale,
    ],
  );

  // Each approve already updated its row in the queue, so only push targets need refreshing.
  const handleBulkApproveComplete = useCallback(
    (result?: ContentEditorBulkApproveResult) => {
      invalidateContentEditorIntercomPushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorSanityPushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorBrazePushQueries(queryClient, organizationSlug, projectId);
      invalidateContentEditorGoogleDrivePushQueries(queryClient, organizationSlug, projectId);
      if (!result) return;
      failures.clearPage();
      if (result.stopped) {
        failures.results.tellOnPage(
          intl.formatMessage(projectFileCatWorkspaceMessages.bulkApproveStopped, result),
        );
        return;
      }
      if (result.untranslated + result.locked + result.failed === 0) {
        failures.results.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.bulkApproveDone, result),
        });
      } else {
        failures.showOnPage({
          title: intl.formatMessage(projectFileCatWorkspaceMessages.bulkApproveIncomplete),
          reason: intl.formatMessage(projectFileCatWorkspaceMessages.bulkApprovePartial, result),
        });
      }
    },
    [failures, intl, organizationSlug, projectId, queryClient],
  );

  const isKeyedDocumentFileView = (segmentId: string) =>
    isNativeProject &&
    isParseBackDocumentPath(sourcePath) &&
    isCatDocumentFileViewSegmentId(segmentId, contentEditorFile?.documentView) &&
    Boolean(contentEditorFile?.segments.some((segment) => segment.contentKind !== "document"));

  const reportDocumentDrafts = (result: DocumentParseBackResult) => {
    const notSaved = [
      ...result.unmapped.map((entry) => entry.key),
      ...result.failed.map((entry) => entry.key),
    ];
    if (notSaved.length > 0) {
      failures.showOnPage({
        title: intl.formatMessage(projectFileCatWorkspaceMessages.documentDraftsNotSaved, {
          count: notSaved.length,
        }),
        reason: intl.formatMessage(projectFileCatWorkspaceMessages.documentDraftsNotSavedDetail, {
          keys: notSaved.slice(0, DOCUMENT_PARSE_BACK_LISTED_KEYS).join(", "),
        }),
      });
    }
    if (result.saved > 0) {
      failures.results.showOnPage({
        title: intl.formatMessage(projectFileCatWorkspaceMessages.documentDraftsSaved, {
          count: result.saved,
        }),
      });
    }
  };

  /** Saves the file, and for a document written from its strings, the strings it changes. */
  const saveTranslatedFile = async (
    segmentId: string,
    file: File,
    options: ContentEditorFileSaveOptions = {},
  ): Promise<ContentEditorFileSaveResult> => {
    if (!isKeyedDocumentFileView(segmentId)) {
      const saved = await uploadImage({
        externalStringId: segmentId,
        file,
        baseFileId:
          storedFileIdFromAssetSrc(options.shownSrc) ??
          // A document with no saved copy is shown as written from its strings.
          (isCatDocumentFileViewSegmentId(segmentId, contentEditorFile?.documentView) &&
          options.shownSrc === contentEditorFile?.documentView?.targetAssetUrl
            ? ""
            : undefined),
        onSent: options.onSent,
      });
      return { targetAssetUrl: saved.imageVariant?.targetAssetUrl };
    }

    failures.clearPage();
    // No base: the strings are compared one by one, so two people can save different paragraphs.
    const text = await file.text();
    const uploadCopy = (copy: string) =>
      uploadImage({
        externalStringId: segmentId,
        file: new File([copy], file.name, { type: file.type }),
        onSent: options.onSent,
      });
    const compare = (keepMine?: boolean) =>
      goSvcClient.cat.parseBackDocument(
        organizationSlug,
        projectId,
        {
          sourcePath,
          targetLocale,
          content: text,
          baseContent: options.baseContent,
          openedContent: options.openedContent,
          keepMine,
        },
        withCatBranch(branch),
      );
    let parsed: CatDocumentParseBackResponse;
    try {
      parsed = await compare(options.keepMine);
    } catch (error) {
      const isUnreadable =
        error instanceof GoSvcClientError && error.code === "document_parse_failed";
      if (options.baseContent !== undefined && !isUnreadable) {
        // Nothing was compared, so saving the copy could put back text someone else changed.
        throw error;
      }
      await uploadCopy(text);
      failures.showOnPage({
        title: intl.formatMessage(projectFileCatWorkspaceMessages.documentSegmentsNotUpdated),
        reason: intl.formatMessage(projectFileCatWorkspaceMessages.documentParseBackFailed),
      });
      return { hasUnsavedParagraphs: true };
    }

    const result = await saveDocumentCopyAndDrafts({
      text,
      parsed,
      compareAgain: options.baseContent === undefined ? undefined : () => compare(),
      uploadCopy,
      saveDraft: (externalStringId, targetText, baseVersion) => {
        options.onStringSave?.(externalStringId, targetText);
        return handleSaveDraft(externalStringId, targetText, {
          allowQaOverride: false,
          baseVersion,
          requireAnswer: true,
        });
      },
    });
    reportDocumentDrafts(result);
    if (result.conflicts > 0) {
      throw new ContentEditorStaleFileError(
        intl.formatMessage(contentEditorStaleFileNoticeMessages.paragraphsChanged, {
          count: result.conflicts,
        }),
        {
          theirsSrc: contentEditorFile?.documentView?.targetAssetUrl ?? null,
          paragraphCount: result.conflicts,
        },
      );
    }
    const [failed] = result.failed;
    if (options.keepMine && failed) {
      // The copy now has the other person's text, so the draft is the only place with this one.
      throw new Error(failed.message);
    }
    return { hasUnsavedParagraphs: failed !== undefined };
  };

  const handleSaveDraft = useCallback(
    async (
      segmentId: string,
      targetText: string,
      options?: {
        formatChecks?: readonly ContentEditorFormatCheck[];
        allowQaOverride?: boolean;
        baseVersion?: number;
        requireAnswer?: boolean;
      },
    ) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }

      const segment = contentEditorFile.segments.find(
        (entry) => entry.externalStringId === segmentId,
      );
      let qa: TranslationSaveQaReport | undefined;
      if (segment) {
        assertSingleTargetSaveAllowed(segment, targetLocale);
        qa = await assertQaSaveAllowed(segment, targetLocale, targetText, options?.formatChecks, {
          allowOverride: options?.allowQaOverride,
        });
      }
      await saveTranslation({
        externalStringId: segmentId,
        text: targetText,
        approve: false,
        qa,
        baseVersion: options?.baseVersion,
        requireAnswer: options?.requireAnswer,
      });
      return "needs_review" as const;
    },
    [
      assertQaSaveAllowed,
      assertSingleTargetSaveAllowed,
      contentEditorFile,
      intl,
      saveTranslation,
      targetLocale,
    ],
  );

  const handleAddComment = useCallback(
    async (segmentId: string, input: ContentEditorSegmentCommentInput) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.cannotPostComments));
      }

      await postComment({
        externalStringId: segmentId,
        text: input.text,
        type: input.type,
        issueType: input.issueType,
        parentCommentId: input.parentCommentId,
        mentionedUserIds: input.mentionedUserIds,
        ...(input.targetLocale ? { targetLocale: input.targetLocale } : {}),
      });
    },
    [contentEditorFile?.canEditTranslations, intl, postComment],
  );

  const canEditFile = Boolean(contentEditorFile?.canEditTranslations);
  // A native thread can be in another language than the file's, so go-svc checks its rights.
  const canAttemptResolve = isNativeProject || canEditFile;

  const handleResolveComment = useCallback(
    async (segmentId: string, commentId: string, options?: { targetLocale?: string }) => {
      if (!canAttemptResolve) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.cannotResolveIssues));
      }

      await resolveComment({
        externalStringId: segmentId,
        externalCommentId: commentId,
        ...(options?.targetLocale ? { targetLocale: options.targetLocale } : {}),
      });
    },
    [canAttemptResolve, intl, resolveComment],
  );

  const handleReopenComment = useCallback(
    async (segmentId: string, commentId: string, options?: { targetLocale?: string }) => {
      await resolveComment({
        externalStringId: segmentId,
        externalCommentId: commentId,
        reopen: true,
        ...(options?.targetLocale ? { targetLocale: options.targetLocale } : {}),
      });
    },
    [resolveComment],
  );

  const commentMentions = useStringCommentMentions(organizationSlug, projectId);
  const currentUser = useOptionalAppShellSession()?.currentUser;
  const commentWriter = useMemo(
    () =>
      currentUser
        ? { userId: currentUser.id, name: currentUser.name, avatarUrl: currentUser.avatarUrl }
        : null,
    [currentUser],
  );
  const uploadCommentImageRef = useRef(uploadCommentImage);
  uploadCommentImageRef.current = uploadCommentImage;
  const followThreadsRef = useRef({ listFollowedThreads, setThreadFollowed });
  followThreadsRef.current = { listFollowedThreads, setThreadFollowed };
  const threadFollowing = useMemo<ContentEditorThreadFollowing>(
    () => ({
      list: (segmentId, options) =>
        followThreadsRef.current.listFollowedThreads(segmentId, options?.targetLocale),
      set: (segmentId, commentId, following, options) =>
        followThreadsRef.current.setThreadFollowed({
          externalStringId: segmentId,
          externalCommentId: commentId,
          following,
          ...options,
        }),
    }),
    [],
  );
  const changeCommentsRef = useRef({ editComment, deleteComment });
  changeCommentsRef.current = { editComment, deleteComment };
  const commentChanging = useMemo<ContentEditorCommentChanging>(
    () => ({
      edit: (segmentId, commentId, input, options) =>
        changeCommentsRef.current.editComment({
          externalStringId: segmentId,
          externalCommentId: commentId,
          ...input,
          ...options,
        }),
      delete: (segmentId, commentId, onDeleted, options) =>
        changeCommentsRef.current.deleteComment({
          externalStringId: segmentId,
          externalCommentId: commentId,
          onDeleted,
          ...options,
        }),
    }),
    [],
  );
  const commentThreads = useMemo(
    () =>
      isNativeProject
        ? {
            writer: commentWriter,
            mentions: commentMentions,
            imagesFor: (segmentId: string, options?: { targetLocale?: string }) => ({
              upload: (image: File) =>
                uploadCommentImageRef.current(image, { externalStringId: segmentId, ...options }),
            }),
            onReopenComment: handleReopenComment,
            following: threadFollowing,
            changing: commentChanging,
            // A go-svc that does not send the flag yet still refuses what it must.
            canResolve: (comment: { canResolve?: boolean }) =>
              !taskScoped && (comment.canResolve ?? canEditFile),
          }
        : null,
    [
      canEditFile,
      commentChanging,
      commentMentions,
      commentWriter,
      handleReopenComment,
      isNativeProject,
      taskScoped,
      threadFollowing,
    ],
  );

  const handleSetStringsHidden = useCallback(
    async (
      segmentIds: string[],
      isHidden: boolean,
      onProgress?: ContentEditorBulkProgressListener,
    ) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }

      const externalStringIds = isNativeProject
        ? segmentIds.filter((segmentId) => {
            const segment = contentEditorFile.segments.find(
              (item) => item.externalStringId === segmentId,
            );
            return (
              resolveCatLinkedIssueTranslationKeyId({
                isNativeProject: true,
                segmentId,
                contentKind: segment?.contentKind,
              }) != null
            );
          })
        : segmentIds;
      if (externalStringIds.length === 0) {
        return;
      }

      await setStringsHidden({
        externalStringIds,
        isHidden,
        onProgress,
      });
    },
    [
      contentEditorFile?.canEditTranslations,
      contentEditorFile?.segments,
      intl,
      isNativeProject,
      setStringsHidden,
    ],
  );

  const handleSetStringsLocked = useCallback(
    async (
      segmentIds: string[],
      isLocked: boolean,
      onProgress?: ContentEditorBulkProgressListener,
    ) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }

      if (segmentIds.length === 0) {
        return;
      }

      await setStringsLocked({
        externalStringIds: segmentIds,
        isLocked,
        onProgress,
      });
    },
    [contentEditorFile?.canEditTranslations, intl, setStringsLocked],
  );

  /** Runs a bulk hide or lock, then says how many of the ticked strings it changed. */
  const reportBulkChange = async (
    segmentIds: readonly string[],
    isChanged: (segment: {
      isHidden?: boolean;
      isLocked?: boolean;
      contentKind?: ContentEditorContentKind;
    }) => boolean,
    doneMessage: MessageDescriptor,
    save: (onProgress: ContentEditorBulkProgressListener) => Promise<void>,
    onProgress?: ContentEditorBulkProgressListener,
  ) => {
    failures.clearPage();
    let saved = { completed: 0, total: segmentIds.length };
    // Counted before saving, because the save shows the new state on the rows at once.
    const ticked = new Set(segmentIds);
    const count =
      contentEditorFile?.segments.filter(
        (segment) => ticked.has(segment.externalStringId) && isChanged(segment),
      ).length ?? 0;
    try {
      await save((completed, total) => {
        saved = { completed, total };
        onProgress?.(completed, total);
      });
      failures.results.showOnPage({ title: intl.formatMessage(doneMessage, { count }) });
    } catch (error) {
      const title = intl.formatMessage(projectFileCatWorkspaceMessages.bulkChangeFailed);
      const reason = failureReason(error);
      failures.showOnPage(
        saved.completed > 0
          ? {
              title: reason || title,
              // Saved in batches: the ones before the failure are kept.
              reason: intl.formatMessage(
                projectFileCatWorkspaceMessages.bulkChangePartlySaved,
                saved,
              ),
            }
          : { title, reason },
      );
      throw error;
    }
  };

  const handleSetMaxLength = useCallback(
    async (segmentId: string, maxLength: number | null) => {
      if (!contentEditorFile?.canEditTranslations || !isNativeProject) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }

      await setMaxLength({
        externalStringId: segmentId,
        maxLength,
      });
    },
    [contentEditorFile?.canEditTranslations, intl, isNativeProject, setMaxLength],
  );

  /** Approves source text, then says how many strings it changed, with a way back. */
  const approveSource = useCallback(
    async (segmentIds: string[], onProgress?: ContentEditorBulkProgressListener) => {
      const [onlyId] = segmentIds;
      const show = (failure: ContentEditorFailure) =>
        segmentIds.length === 1 && onlyId
          ? failures.showOnString(onlyId, failure)
          : failures.showOnPage(failure);
      const failed = (error: unknown) =>
        show({
          title: intl.formatMessage(contentEditorSourceReviewMessages.failed),
          reason: failureReason(error),
        });
      failures.clearPage();
      if (onlyId) failures.clearString(onlyId);
      try {
        const { approvals, changedIds } = await approveSourceText({
          externalStringIds: segmentIds,
          onProgress,
        });
        const count = approvals.reduce(
          (total, approval) => total + approval.externalStringIds.length,
          0,
        );
        const undo =
          approvals.length > 0
            ? {
                action: {
                  label: intl.formatMessage(contentEditorSourceReviewMessages.undo),
                  onClick: () =>
                    void undoSourceApproval({ rowIds: segmentIds, approvals }).catch(failed),
                },
              }
            : undefined;
        if (changedIds.length > 0) {
          const approved = intl.formatMessage(contentEditorSourceReviewMessages.approved, {
            count,
          });
          const changed = intl.formatMessage(contentEditorSourceReviewMessages.changedMeanwhile, {
            count: changedIds.length,
          });
          show({
            title: intl.formatMessage(contentEditorSourceReviewMessages.incomplete),
            reason: count > 0 ? `${changed} ${approved}` : changed,
            ...undo,
          });
          return;
        }
        failures.results.showOnStrings(segmentIds, {
          title: intl.formatMessage(contentEditorSourceReviewMessages.approved, { count }),
          ...undo,
        });
      } catch (error) {
        failed(error);
        throw error;
      }
    },
    [approveSourceText, failures, intl, undoSourceApproval],
  );
  // Someone turned the review on while this editor was open: its strings say so before the setting.
  const reviewStartedMeanwhile =
    editorBehavior?.sourceReviewRequired === false &&
    Boolean(contentEditorFile?.segments.some((segment) => segment.sourceReviewPending));
  useEffect(() => {
    if (!reviewStartedMeanwhile) return;
    void queryClient.invalidateQueries({
      queryKey: ["project-content-editor-behavior", organizationSlug, projectId],
    });
  }, [organizationSlug, projectId, queryClient, reviewStartedMeanwhile]);
  const canReviewSource = Boolean(
    editorBehavior?.sourceReviewRequired &&
    editorBehavior.canReviewSource &&
    isNativeProject &&
    catGoSvcClient,
  );
  const sourceReview = useMemo<ContentEditorSourceReview | null>(
    () =>
      canReviewSource
        ? {
            isPending: isSavingSourceReview,
            // The person has been told when it fails.
            approve: (segmentIds) => approveSource(segmentIds).catch(() => undefined),
          }
        : null,
    [approveSource, canReviewSource, isSavingSourceReview],
  );

  const sourceTextEditing = useMemo<ContentEditorSourceTextEditing | null>(
    () =>
      // A merged row stands for several strings, and an edit would change only one of them.
      editorBehavior?.canEditSourceText && isNativeProject && !isGrouped
        ? {
            canEdit: true,
            offerSmallFix: editorBehavior.approvedTranslationsOnSourceChange === "needs_review",
            isSaving: isSavingSourceText,
            onSave: async ({ segmentId, sourceText, keepApproved }) => {
              await setSourceText({ externalStringId: segmentId, sourceText, keepApproved });
              failures.results.showOnString(segmentId, {
                title: intl.formatMessage(contentEditorSourceTextEditorMessages.saved),
              });
            },
          }
        : null,
    [editorBehavior, failures, intl, isGrouped, isNativeProject, isSavingSourceText, setSourceText],
  );

  const livePreview = useProjectLivePreview({
    client: goSvcClient,
    organizationSlug,
    projectId,
    sites: isNativeProject ? editorBehavior?.livePreviewUrls : undefined,
  });

  // Split and join change the file's strings in every language, so they need edit rights on all
  // of them (go-svc checks), and a merged row stands for several strings.
  const canEditSegments = Boolean(
    contentEditorFile?.canEditTranslations && isNativeProject && !isGrouped && catGoSvcClient,
  );

  // A merged row stands for several strings, and an edit would change only one of them.
  const canEditKeyDetails = Boolean(editorBehavior?.canEditKeyDetails && isNativeProject);
  // A limit holds in every language, and deleting comments takes them from everyone, so both are
  // for people who manage the strings.
  const canManageTickedStrings = Boolean(
    contentEditorFile && isNativeProject && canManageStrings && !taskScoped && catGoSvcClient,
  );
  // The filter menu sets the qualifier and the other fields after this.
  const showQuickFilter = useCallback(
    (filter: ContentEditorQueueFilter) => {
      setQueueFilter(filter);
      setQueueFilterQualifier(undefined);
      setQueueAdvanced(besideChosenQuickFilter);
    },
    [setQueueAdvanced, setQueueFilter, setQueueFilterQualifier],
  );
  const filterByKeyTag = useCallback(
    (tag: string) => setQueueAdvanced((current) => withIncludedTag(current, tag)),
    [setQueueAdvanced],
  );
  const keyDetailsEditing = useMemo<ContentEditorKeyDetailsEditing | null>(
    () =>
      canEditKeyDetails
        ? {
            isSaving: isSavingKeyDetails,
            canEditSegment: (segmentId) => {
              const segment = contentEditorFile?.segments.find(
                (item) => item.externalStringId === segmentId,
              );
              if (!segment) {
                return false;
              }
              // A merged row stands for several strings, and an edit would change only one of them.
              return !isGrouped || (segment.occurrenceCount ?? 1) <= 1;
            },
            onSetTags: async ({ segmentIds, addTags, removeTags }) => {
              await setTags({ externalStringIds: segmentIds, addTags, removeTags });
            },
            onSetDesignUrl: async ({ segmentId, designUrl }) => {
              await setDesignUrl({ externalStringId: segmentId, designUrl });
            },
            onSetContext: async ({ segmentId, context }) => {
              await setKeyContext({ externalStringId: segmentId, context });
            },
          }
        : null,
    [
      canEditKeyDetails,
      contentEditorFile,
      isGrouped,
      isSavingKeyDetails,
      setDesignUrl,
      setKeyContext,
      setTags,
    ],
  );

  const canMarkMqmErrors =
    isNativeProject &&
    !taskScoped &&
    canReviewQaFindings &&
    qaPolicyQuery.data?.settings.scoring?.enabled === true;
  const handleMarkMqmError = useCallback(
    async (segmentId: string, values: QaMqmFormValues) => {
      const segment = contentEditorFile?.segments.find(
        (item) => item.externalStringId === segmentId,
      );
      const translationKeyId = segment
        ? resolveCatLinkedIssueTranslationKeyId({
            isNativeProject,
            segmentId,
            contentKind: segment.contentKind,
          })
        : null;
      if (!translationKeyId) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.segmentNotFound));
      }
      try {
        await goSvcClient.qaReport.project.annotateTranslation(organizationSlug, projectId, {
          translationKeyId,
          targetLocale,
          ...qaMqmAnnotationBody(values),
        });
      } catch (error) {
        throw new Error(intl.formatMessage(mqmErrorFailureMessage(error)), { cause: error });
      }
      failures.results.showOnString(segmentId, {
        title: intl.formatMessage(qaMqmMessages.errorAdded),
      });
      await Promise.all(
        [
          "project-qa-reports",
          "workspace-qa-findings",
          "workspace-qa-reports",
          "cat-qa-scan-findings",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key, organizationSlug] })),
      );
    },
    [
      contentEditorFile?.segments,
      failures,
      goSvcClient,
      intl,
      isNativeProject,
      organizationSlug,
      projectId,
      queryClient,
      targetLocale,
    ],
  );

  const handleAddToIssueSheet = useCallback(
    async (segmentId: string, options?: { onQueryCreated?: () => void }) => {
      const segment = contentEditorFile?.segments.find(
        (item) => item.externalStringId === segmentId,
      );
      if (!segment) {
        throw new Error(intl.formatMessage(projectFileCatWorkspaceMessages.segmentNotFound));
      }

      const translationKeyId = resolveCatLinkedIssueTranslationKeyId({
        isNativeProject,
        segmentId,
        contentKind: segment.contentKind,
      });
      setLinkedIssuesSegment({
        segmentId,
        segmentKey: segment.key,
        sourceText: segment.sourceText,
        translationKeyId,
        targetLocale,
        sourcePath,
        onQueryCreated: options?.onQueryCreated,
      });
      setLinkedIssuesOpen(true);
    },
    [contentEditorFile?.segments, intl, isNativeProject, sourcePath, targetLocale],
  );

  const buildSegmentShareUrl = useCallback((segment: ContentEditorSegment) => {
    if (typeof window === "undefined") {
      return null;
    }

    return buildCatSegmentShareUrl({
      baseUrl: window.location.href,
      segmentId: segment.id,
      segmentKey: segment.key,
    });
  }, []);

  const lookupSegmentContext = useCallback(
    async (
      segment: ContentEditorSegment,
      options?: { cachedOnly?: boolean; forceRefresh?: boolean },
    ): Promise<string | null> => {
      const contextFallback = intl.formatMessage(
        projectFileCatWorkspaceMessages.failedToLookUpContext,
      );
      // go-svc answers cached lookups for one repository; several repositories go to the app,
      // which joins their answers.
      const singleRepository = repositoryScope?.length === 1 ? repositoryScope[0] : null;
      if (options?.cachedOnly && !options.forceRefresh && isNativeProject && singleRepository) {
        try {
          const body = await goSvcClient.cat.stringContext(organizationSlug, projectId, {
            sourcePath,
            repositoryFullName:
              singleRepository.provider === "github"
                ? singleRepository.fullName
                : `${singleRepository.provider}:${singleRepository.fullName}`,
            ...(branch ? { branchName: branch } : {}),
            key: segment.key,
            text: segment.sourceText,
            context: segment.contextLabel ?? null,
            cachedOnly: true,
          });
          return body.stringContext.summary;
        } catch (error) {
          if (!isCatDeferredToApp(error)) {
            throw new Error(goSvcErrorMessage(error, contextFallback));
          }
        }
      }

      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files[
        "string-context"
      ].$post({
        param: { organizationSlug, projectId },
        json: {
          sourcePath,
          ...(repositoryScope?.length ? { repositories: repositoryScope } : {}),
          ...(branch ? { branchName: branch } : {}),
          key: segment.key,
          text: segment.sourceText,
          context: segment.contextLabel ?? null,
          ...(options?.cachedOnly ? { cachedOnly: true } : {}),
          ...(options?.forceRefresh ? { forceRefresh: true } : {}),
        },
      });

      if (response.status !== 200) {
        throw new Error(await readApiError(response, contextFallback));
      }

      const body = await response.json();
      return body.stringContext.summary;
    },
    [
      branch,
      goSvcClient,
      intl,
      isNativeProject,
      organizationSlug,
      projectId,
      repositoryScope,
      sourcePath,
    ],
  );

  const lookupSegmentConcordance = useCallback(
    async (segment: ContentEditorSegment) => {
      const concordanceFallback = intl.formatMessage(
        projectFileCatWorkspaceMessages.failedToSearchConcordance,
      );
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.concordance.$post({
        param: { organizationSlug, projectId },
        json: {
          sourceLocale: segment.sourceLocale,
          targetLocale: segment.targetLocale,
          sourceText: segment.sourceText,
          // A memory unit from this same string and context is an in-context (101%) match.
          key: segment.key || undefined,
          context: segment.contextLabel || undefined,
        },
      });

      if (response.status !== 200) {
        throw await readApiResponseError(response, concordanceFallback);
      }

      const body = await response.json();
      return body.concordance;
    },
    [intl, organizationSlug, projectId],
  );

  // Browsing the memory by free text is for the project's members, not a task's owner, and
  // go-svc serves it for native projects only.
  const tmSearch = useMemo<ContentEditorTmSearch | null>(
    () =>
      taskScoped || !targetLocale || !isNativeProject || !catGoSvcClient
        ? null
        : {
            sourceLocale,
            targetLocale,
            search: async ({ query, scope, signal }) => {
              return catGoSvcClient.cat.concordanceSearch(
                organizationSlug,
                projectId,
                { sourceLocale, targetLocale, query, scope },
                { signal },
              );
            },
          },
    [
      catGoSvcClient,
      isNativeProject,
      organizationSlug,
      projectId,
      sourceLocale,
      targetLocale,
      taskScoped,
    ],
  );

  // Rendered HTML previews are native captures. The bundle is downloaded from storage with a
  // short-lived link go-svc signs for anyone who can read the project.
  const loadVisualContextPreview = useCallback(
    async (revisionId: string, options?: { signal?: AbortSignal }) => {
      const { preview } = await goSvcClient.cat.visualContextPreview(
        organizationSlug,
        projectId,
        revisionId,
        { signal: options?.signal },
      );
      const response = await fetch(preview.bundleUrl, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: options?.signal,
      });
      if (!response.ok) {
        throw new Error(`Preview bundle download failed with ${response.status}`);
      }
      return response.blob();
    },
    [goSvcClient, organizationSlug, projectId],
  );

  const loadVisualContextVideo = useCallback(
    async (revisionId: string, videoTargetLocale: string) => {
      const { video } = await goSvcClient.cat.visualContextVideo(
        organizationSlug,
        projectId,
        revisionId,
        videoTargetLocale ? { targetLocale: videoTargetLocale } : {},
      );
      return video;
    },
    [goSvcClient, organizationSlug, projectId],
  );

  const lookupSegmentVisualContext = useCallback(
    async (segment: ContentEditorSegment) => {
      if (!contentEditorFile?.provider?.kind || contentEditorFile.provider.kind === "native") {
        try {
          const body = await goSvcClient.cat.visualContext(
            organizationSlug,
            projectId,
            {
              sourcePath,
              externalStringId: segment.id,
            },
            withCatBranch(branch),
          );
          return body.visualContext;
        } catch (error) {
          throw new Error(
            goSvcErrorMessage(
              error,
              intl.formatMessage(projectFileCatWorkspaceMessages.failedToLoadVisualContext),
            ),
          );
        }
      }

      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat["visual-context"].$post({
        param: { organizationSlug, projectId },
        json: {
          sourcePath,
          externalStringId: segment.id,
        },
      });

      if (response.status !== 200) {
        throw new Error(
          await readApiError(
            response,
            intl.formatMessage(projectFileCatWorkspaceMessages.failedToLoadVisualContext),
          ),
        );
      }

      const body = await response.json();
      return body.visualContext;
    },
    [
      branch,
      contentEditorFile?.provider?.kind,
      goSvcClient,
      intl,
      organizationSlug,
      projectId,
      sourcePath,
    ],
  );

  const generateAiRecommendation = useCallback(
    async (
      segment: ContentEditorSegment,
      targetText: string,
      intelligence?: ContentEditorSegmentIntelligence,
      options?: { acceptsMachineTranslation?: boolean; rewrite?: boolean },
    ) => {
      const concordancePayload =
        intelligence &&
        (intelligence.glossaryTerms.length > 0 ||
          (intelligence.translationMemoryMatches?.length ?? 0) > 0)
          ? mapCatConcordanceForAiRecommendation(
              {
                glossaryTerms: intelligence.glossaryTerms ?? [],
                translationMemoryMatches: intelligence.translationMemoryMatches ?? [],
              },
              segment.targetLocale,
            )
          : {};

      const recommendationSourcePath =
        segment.sourcePath?.trim() || intelligence?.filePath?.trim() || sourcePath;

      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.cat.recommendation.$post({
        param: { organizationSlug, projectId },
        json: {
          sourcePath: recommendationSourcePath,
          targetLocale,
          sourceLocale: segment.sourceLocale,
          displayLocale: intl.locale,
          key: segment.key,
          sourceText: segment.sourceText,
          targetText,
          context: segment.contextLabel ?? intelligence?.productMeaning ?? null,
          agentContext: intelligence?.agentContext ?? null,
          maxLength: segment.maxLength,
          acceptsMachineTranslation: options?.acceptsMachineTranslation,
          rewrite: options?.rewrite,
          ...concordancePayload,
        },
      });

      if (response.status !== 200) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(projectFileCatWorkspaceMessages.failedToGenerateRecommendation),
        );
      }

      const body = await response.json();
      return body.recommendation;
    },
    [intl, organizationSlug, projectId, sourcePath, targetLocale],
  );

  const localeProgressQuery = useProjectLocaleProgressQuery(organizationSlug, projectId, {
    enabled: (targetLocales?.length ?? 0) > 1,
    branch,
  });
  const localeProgress = useMemo(
    () =>
      localeProgressQuery.data
        ? new Map(
            localeProgressQuery.data.map((row) => [
              row.locale,
              { translated: row.translationProgress, approved: row.approvalProgress },
            ]),
          )
        : undefined,
    [localeProgressQuery.data],
  );

  const multilingual = useMemo(
    () => ({
      organizationSlug,
      projectId,
      sourcePath,
      sourceLocale,
      targetLocales:
        targetLocaleProp && !onOpenTranslationLocale
          ? [targetLocale]
          : [...new Set([targetLocale, ...(targetLocales ?? [])].filter(Boolean))],
      ...resolveCatFileIdentity({ externalResourceId, resourceType, contentEditorFile }),
      identities: new Map(
        contentEditorFile?.segments.map((segment) => [segment.externalStringId, segment]),
      ),
      canEdit: Boolean(contentEditorFile?.canEditTranslations),
      canReplaceApproved: !isNativeProject || contentEditorFile?.canApproveTranslations !== false,
      localeProgress,
      onSaveTranslation: async (
        segment: ContentEditorSegment,
        locale: string,
        text: string,
        formatChecks?: readonly ContentEditorFormatCheck[],
      ) => {
        if (!contentEditorFile?.canEditTranslations) {
          throw new Error(
            intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
          );
        }
        assertSingleTargetSaveAllowed(segment, locale);
        const qa = await assertQaSaveAllowed(segment, locale, text, formatChecks);
        // A plural form only another language uses is not in this queue: it is saved to the
        // file of the `other` form that lists it.
        const inQueue = contentEditorFile.segments.some(
          (entry) => entry.externalStringId === segment.id,
        );
        const listedOn = inQueue
          ? undefined
          : contentEditorFile.segments.find((entry) =>
              entry.otherLocalePluralForms?.some((form) => form.externalStringId === segment.id),
            );
        await saveTranslation({
          externalStringId: segment.id,
          targetLocale: locale,
          text,
          approve: isNativeProject ? false : undefined,
          qa,
          ...(listedOn?.sourcePath
            ? {
                fileIdentity: {
                  sourcePath: listedOn.sourcePath,
                  externalResourceId: listedOn.externalResourceId,
                  resourceType: listedOn.resourceType,
                },
              }
            : {}),
        });
      },
      ...(isNativeProject && aiFeaturesAllowed && contentEditorFile?.canEditTranslations
        ? {
            onRegenerateImage: async (
              segment: ContentEditorSegment,
              locale: string,
              options?: { force?: boolean; signal?: AbortSignal },
            ) => {
              await regenerateImage({
                externalStringId: segment.id,
                targetLocale: locale,
                force: options?.force,
                signal: options?.signal,
              });
            },
            onEditImage: async (
              segment: ContentEditorSegment,
              locale: string,
              edit: Parameters<NonNullable<ContentEditorMultilingualConfig["onEditImage"]>>[2],
            ) => {
              await editImage({ externalStringId: segment.id, targetLocale: locale, ...edit });
            },
          }
        : {}),
      onOpenTranslation: (segment: ContentEditorSegment, locale: string) => {
        setOpenedSegmentKey(segment.key);
        setSearch(segment.key);
        setQueueFilter("all");
        setQueueFilterQualifier(undefined);
        // A key job's scope stays; the search finds the string within it, hidden or not.
        setQueueAdvanced((current) =>
          current?.jobId
            ? {
                jobId: current.jobId,
                ...(segment.isHidden ? { visibility: "hidden" as const } : {}),
              }
            : undefined,
        );
        if (onOpenTranslationLocale) {
          onOpenTranslationLocale(locale, segment.key);
        } else {
          setTargetLocaleState(locale);
        }
      },
    }),
    [
      intl,
      saveTranslation,
      regenerateImage,
      editImage,
      aiFeaturesAllowed,
      assertQaSaveAllowed,
      assertSingleTargetSaveAllowed,
      isNativeProject,
      organizationSlug,
      projectId,
      sourcePath,
      sourceLocale,
      targetLocaleProp,
      onOpenTranslationLocale,
      targetLocale,
      targetLocales,
      externalResourceId,
      resourceType,
      contentEditorFile,
      localeProgress,
      setSearch,
      setQueueFilter,
      setQueueFilterQualifier,
      setQueueAdvanced,
    ],
  );

  const saveGroupVariant = useCallback(
    async ({
      segment,
      locale,
      occurrences,
      text,
      approve,
      seenTexts,
      formatChecks,
    }: ContentEditorGroupVariantSaveInput) => {
      if (!contentEditorFile?.canEditTranslations) {
        throw new Error(
          intl.formatMessage(projectFileCatWorkspaceMessages.cannotWriteTranslations),
        );
      }
      const [representative] = occurrences;
      if (!representative) return;
      const failures: ContentEditorFormatCheck[] = [];
      for (const occurrence of occurrences) {
        failures.push(
          ...(await collectQaSaveFailures(
            {
              sourceText: segment.sourceText,
              sourcePath: occurrence.sourcePath,
              maxLength: occurrence.maxLength,
              messageFormat: segment.messageFormat,
              placeholderPatterns: segment.placeholderPatterns,
            },
            locale,
            text,
            formatChecks,
          )),
        );
      }
      const qa = await resolveQaSaveFailures(failures);
      await saveTranslation({
        externalStringId: representative.id,
        targetLocale: locale,
        text,
        approve,
        qa,
        variant: {
          sourcePath: representative.sourcePath,
          occurrenceIds: occurrences.map((occurrence) => occurrence.id),
          seenTexts,
          rowId: segment.id,
        },
      });
    },
    [
      collectQaSaveFailures,
      contentEditorFile?.canEditTranslations,
      intl,
      resolveQaSaveFailures,
      saveTranslation,
    ],
  );
  const canEditTranslations = Boolean(contentEditorFile?.canEditTranslations);
  const canApproveTranslations = contentEditorFile?.canApproveTranslations !== false;
  // Send back is a review decision on one string in go-svc: a merged row stands for several.
  const canSendBack = Boolean(
    contentEditorFile?.canApproveTranslations && isNativeProject && !isGrouped && catGoSvcClient,
  );
  // Queries is closed to someone here through a task, so they ask, and read the answers, in Key
  // details. Everyone else keeps the Queries panel.
  const stringQuestions = useMemo<ContentEditorStringQuestions | null>(() => {
    if (!taskScoped || !isNativeProject || !catGoSvcClient || !targetLocale) {
      return null;
    }
    const options = withCatBranch(branch);
    return {
      scope: [organizationSlug, projectId, branch, sourcePath, targetLocale],
      load: (segmentId, signal) =>
        catGoSvcClient.cat.segmentQuestions(
          organizationSlug,
          projectId,
          segmentId,
          { sourcePath, targetLocale },
          { ...options, signal },
        ),
      ask: async (segmentId, text) => {
        const { question } = await catGoSvcClient.cat.askQuestion(
          organizationSlug,
          projectId,
          segmentId,
          { sourcePath, targetLocale, text },
          options,
        );
        return question;
      },
    };
  }, [
    branch,
    catGoSvcClient,
    isNativeProject,
    organizationSlug,
    projectId,
    sourcePath,
    targetLocale,
    taskScoped,
  ]);
  const savedVersions = useMemo<ContentEditorSavedVersions | null>(
    () =>
      isNativeProject && catGoSvcClient
        ? {
            client: catGoSvcClient,
            organizationSlug,
            projectId,
            sourcePath,
            branch,
          }
        : null,
    [branch, catGoSvcClient, isNativeProject, organizationSlug, projectId, sourcePath],
  );
  const stringScreenshots = useMemo<ContentEditorStringScreenshots | undefined>(
    () =>
      isNativeProject && catGoSvcClient
        ? {
            scope: [organizationSlug, projectId, branch, sourcePath],
            load: (externalStringIds, signal) =>
              catGoSvcClient.cat.stringScreenshots(
                organizationSlug,
                projectId,
                { sourcePath, externalStringIds },
                { ...withCatBranch(branch), signal },
              ),
          }
        : undefined,
    [branch, catGoSvcClient, isNativeProject, organizationSlug, projectId, sourcePath],
  );
  const nearbyStrings = useMemo<ContentEditorNearbyStrings | undefined>(
    () =>
      isNativeProject && catGoSvcClient && targetLocale
        ? {
            scope: [organizationSlug, projectId, branch, sourcePath, targetLocale],
            load: (externalStringIds, signal) =>
              catGoSvcClient.cat.nearbyStrings(
                organizationSlug,
                projectId,
                { sourcePath, targetLocale, externalStringIds },
                { ...withCatBranch(branch), signal },
              ),
          }
        : undefined,
    [
      branch,
      catGoSvcClient,
      isNativeProject,
      organizationSlug,
      projectId,
      sourcePath,
      targetLocale,
    ],
  );
  const refreshAfterReplace = useCallback(
    () =>
      // Replace changes translations across the queue's scope; the list keeps its rows in place.
      Promise.all([
        queueSync.refreshAfterUnknownChanges(),
        invalidateContentEditorTargets(queryClient, { organizationSlug, projectId }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-progress", organizationSlug, projectId],
        }),
      ]),
    [organizationSlug, projectId, queryClient, queueSync],
  );
  // Find and replace runs in go-svc over the queue's scope, so it needs the native editor there.
  // Translators change strings one at a time: no find and replace, and no shortcut for it.
  const canFindReplace = taskScoped
    ? taskCanFindReplace
    : editorBehavior !== undefined && editorBehavior.canFindReplace !== false;
  const findReplace = useMemo<ContentEditorFindReplaceHandlers | undefined>(() => {
    if (!canFindReplace || !isNativeProject || !catGoSvcClient || !targetLocale) {
      return undefined;
    }
    const client = catGoSvcClient;
    const body = (input: ContentEditorFindReplaceInput) =>
      buildContentEditorReplaceBody(input, {
        sourcePath,
        targetLocale,
        sourcePaths: sourcePathsFilter,
        search: debouncedSearch,
        queueFilter: toServerQueueFilterForExport(queueFilter),
        queueFilterQualifier,
        queueAdvanced: advancedQueueFilterRequestParam(listAdvanced) ?? undefined,
      });
    const options = withCatBranch(branch);
    return {
      scopes: resolveContentEditorFindReplaceScopes({ sourcePath, taskScoped }),
      preview: (input) =>
        withFindPatternError(
          client.cat.previewReplace(organizationSlug, projectId, body(input), options),
        ),
      apply: async (input, externalStringIds) => {
        const result = await withFindPatternError(
          client.cat.applyReplace(
            organizationSlug,
            projectId,
            { ...body(input), externalStringIds },
            options,
          ),
        );
        await refreshAfterReplace();
        return result;
      },
      undo: async (operationId) => {
        // The file and language let a task-scoped person undo their own replace.
        await client.cat.undoOperation(organizationSlug, projectId, operationId, {
          ...options,
          query: { ...options.query, sourcePath, targetLocale },
        });
        await refreshAfterReplace();
      },
    };
  }, [
    branch,
    canFindReplace,
    catGoSvcClient,
    debouncedSearch,
    isNativeProject,
    organizationSlug,
    projectId,
    listAdvanced,
    queueFilter,
    queueFilterQualifier,
    refreshAfterReplace,
    sourcePath,
    sourcePathsFilter,
    targetLocale,
    taskScoped,
  ]);
  const showGroupingControls =
    groupingSupported && (!contentEditorFile || isNativeContentEditorFile(contentEditorFile));
  const taskHistory = useMemo(
    () =>
      taskScoped ? { client: goSvcClient, organizationSlug, projectId, sourcePath } : undefined,
    [goSvcClient, organizationSlug, projectId, sourcePath, taskScoped],
  );
  const grouping = useMemo<ContentEditorGroupingController | null>(
    () =>
      showGroupingControls
        ? {
            view: groupingMode.view,
            preference: groupingMode.preference,
            changeView: groupingMode.changeView,
            client: goSvcClient,
            organizationSlug,
            projectId,
            sourcePath,
            ...(sourcePathsFilter ? { sourcePaths: sourcePathsFilter } : {}),
            branch,
            canEdit: canEditTranslations,
            canApprove: canApproveTranslations,
            saveVariant: saveGroupVariant,
          }
        : null,
    [
      branch,
      canApproveTranslations,
      canEditTranslations,
      goSvcClient,
      groupingMode.changeView,
      groupingMode.preference,
      groupingMode.view,
      organizationSlug,
      projectId,
      saveGroupVariant,
      showGroupingControls,
      sourcePath,
      sourcePathsFilter,
    ],
  );

  if (showLocaleSelector && (targetLocales?.length ?? 0) === 0) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...projectFileCatWorkspaceMessages.noTargetLocales} />
      </TypographyP>
    );
  }

  const isFullscreen = layout === "fullscreen";

  const isQueueLoading =
    (contentEditorQuery.isLoading || !groupingMode.ready) && !contentEditorFile;
  const isQueueDataPending =
    isSearchPending || isQueueLoading || contentEditorQuery.isPlaceholderData;
  const isQueueListLoading = isQueueLoading;
  const isTranslationViewLoading = isQueueLoading;

  if (contentEditorQuery.isError && !keepsRows) {
    return (
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        alignY="center"
        alignX="center"
        spacing="1u"
        padding="2u"
        textTone="critical"
      >
        <WarningCircleIcon className="size-4" />
        <TypographyP size="small">
          {contentEditorQuery.error instanceof Error
            ? contentEditorQuery.error.message
            : intl.formatMessage(projectFileCatWorkspaceMessages.failedToLoadWorkspace)}
        </TypographyP>
        {/* The search box is not on this screen, so without a way back the person is stuck here. */}
        {isSearchPatternTooSlow(contentEditorQuery.error) ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setSearch("")}>
            <FormattedMessage {...nothingFoundMessages.clearSearch} />
          </Button>
        ) : null}
      </Box>
    );
  }

  const workspaceForRender =
    workspaceState ??
    (isTranslationViewLoading
      ? createContentEditorLoadingWorkspaceState({
          sourcePath,
          sourceLocale,
          targetLocale,
        })
      : null);
  if (!workspaceForRender) {
    return null;
  }

  return (
    <ContentEditorTaskScopeProvider value={taskScope}>
      <ContentEditorCommentThreadsProvider value={commentThreads}>
        <NativeTargetProvider
          loader={isNativeProject ? nativeTargetBatcher : null}
          liveSync={liveSync}
          refusedSaves={refusedSaves}
          failures={failures}
        >
          <SpellcheckDictionaryProvider value={spellcheckDictionary}>
            <ContentEditorRepositoryMissingContext value={isRepositoryMissing}>
              <SmallAiCostsProvider
                organizationSlug={organizationSlug}
                enabled={aiSuggestionAllowed && !taskScoped}
                locale={targetLocale}
              >
                <DictationProvider
                  client={aiSuggestionAllowed && isNativeProject ? catGoSvcClient : null}
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  sourcePath={sourcePath}
                >
                  <div
                    className={cn(
                      isFullscreen ? "flex h-full min-h-0 flex-1 flex-col gap-3" : "space-y-3",
                      className,
                    )}
                  >
                    {showLocaleSelector ? (
                      <div className="flex w-full flex-col gap-1.5 sm:max-w-44">
                        <TypographyP
                          size="xxsmall"
                          weight="medium"
                          tone="subtle"
                          capitalization="uppercase"
                        >
                          <FormattedMessage
                            {...projectFileCatWorkspaceMessages.targetLocaleLabel}
                          />
                        </TypographyP>
                        <Select
                          value={targetLocale}
                          onValueChange={(value) => {
                            if (!value || value === targetLocale) {
                              return;
                            }

                            attemptCatPageNavigation(resolvedPageNavigationGuardRef, () => {
                              setTargetLocaleState(value);
                            });
                          }}
                        >
                          <SelectTrigger
                            aria-label={intl.formatMessage(
                              projectFileCatWorkspaceMessages.targetLocaleLabel,
                            )}
                            width="full"
                            textSize="xsmall"
                          >
                            <SelectValue
                              placeholder={intl.formatMessage(
                                projectFileCatWorkspaceMessages.selectLocalePlaceholder,
                              )}
                            />
                          </SelectTrigger>
                          <SelectContent align="start" alignItemWithTrigger={false} width="content">
                            {(targetLocales ?? []).map((locale) => (
                              <SelectItem
                                key={locale}
                                value={locale}
                                label={formatLocaleOptionLabel(intl, locale)}
                              >
                                <Text tagName="span" lineClamp={1} size="inherit">
                                  <Language locale={locale} show="name" />
                                </Text>
                                <Text tagName="span" font="mono" tone="subtle" size="inherit">
                                  <FormattedMessage
                                    {...projectFileCatWorkspaceMessages.localeCodeInParens}
                                    values={{ locale: <Language locale={locale} show="code" /> }}
                                  />
                                </Text>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}

                    <ContentEditorGroupingView
                      grouping={grouping}
                      historyWithoutGrouping={taskHistory}
                      targetLocale={targetLocale}
                    >
                      <ContentEditorSavedVersionsContext.Provider value={savedVersions}>
                        <ContentEditorTmSearchContext.Provider value={tmSearch}>
                          <ContentEditorSegmentEditsProvider
                            enabled={canEditSegments}
                            fileSourcePath={sourcePath}
                            isPending={isEditingSegments}
                            onEdit={editSegments}
                          >
                            <ContentEditorSegmentSendBackProvider
                              enabled={canSendBack}
                              isPending={isSendingBack}
                              onSendBack={sendBack}
                            >
                              <ContentEditorSourceReviewContext.Provider value={sourceReview}>
                                <ContentEditorSourceTextEditingContext.Provider
                                  value={sourceTextEditing}
                                >
                                  <ContentEditorKeyDetailsEditingContext.Provider
                                    value={keyDetailsEditing}
                                  >
                                    <ContentEditorStringQuestionsContext.Provider
                                      value={stringQuestions}
                                    >
                                      <ContentEditorKeyTagFilterContext.Provider
                                        value={isNativeProject ? filterByKeyTag : null}
                                      >
                                        <GuidelineLimitProvider
                                          value={
                                            taskScoped ? null : (
                                              <GuidelineChecksLeft
                                                organizationSlug={organizationSlug}
                                              />
                                            )
                                          }
                                        >
                                          <AiFeaturesUpgradeHrefProvider value={upgradePlanHref}>
                                            <ContentEditorWorkspaceContainer
                                              multilingual={multilingual}
                                              livePreview={livePreview}
                                              initialState={workspaceForRender}
                                              queueSnapshot={workspaceState}
                                              fileScopeKey={`${sourcePath}:${externalResourceId ?? "source-path"}:${targetLocale}`}
                                              lastString={lastString}
                                              pageNavigationGuardRef={
                                                resolvedPageNavigationGuardRef
                                              }
                                              lazySegment={{
                                                organizationSlug,
                                                projectId,
                                                sourcePath,
                                                targetLocale,
                                                externalResourceId,
                                                resourceType,
                                                contentEditorFile,
                                                retainedSegmentIdentityRef,
                                                enabled: Boolean(contentEditorFile),
                                              }}
                                              className="min-h-0 flex-1"
                                              navigation={{}}
                                              editing={
                                                taskScoped
                                                  ? {}
                                                  : {
                                                      onTreatAsImage: async (
                                                        segmentId,
                                                        nextTreatAsImage,
                                                      ) => {
                                                        await treatAsImage({
                                                          externalStringId: segmentId,
                                                          treatAsImage: nextTreatAsImage,
                                                        });
                                                      },
                                                      ...(isNativeProject
                                                        ? {
                                                            onTreatAsVideo: async (
                                                              segmentId: string,
                                                              nextTreatAsVideo: boolean,
                                                            ) => {
                                                              await treatAsVideo({
                                                                externalStringId: segmentId,
                                                                treatAsVideo: nextTreatAsVideo,
                                                              });
                                                            },
                                                            ...(aiFeaturesAllowed
                                                              ? {
                                                                  onRegenerateImage: async (
                                                                    segmentId,
                                                                    options,
                                                                  ) => {
                                                                    await regenerateImage({
                                                                      externalStringId: segmentId,
                                                                      instructions:
                                                                        options?.instructions,
                                                                      force: options?.force,
                                                                    });
                                                                  },
                                                                  onEditImage: async (
                                                                    segmentId,
                                                                    edit,
                                                                  ) => {
                                                                    await editImage({
                                                                      externalStringId: segmentId,
                                                                      targetLocale,
                                                                      ...edit,
                                                                    });
                                                                  },
                                                                }
                                                              : {}),
                                                            ...(canManageStrings
                                                              ? {
                                                                  onSetMaxLength:
                                                                    handleSetMaxLength,
                                                                }
                                                              : {}),
                                                          }
                                                        : {}),
                                                      onUploadImage: saveTranslatedFile,
                                                      ...(!contentEditorFile?.provider?.kind ||
                                                      contentEditorFile.provider.kind === "native"
                                                        ? {
                                                            onUploadVisualContext: async (
                                                              segmentId: string,
                                                              file: File,
                                                              onSent?: SentBytes,
                                                            ) => {
                                                              const visualContext =
                                                                await uploadNativeVisualContextScreenshot(
                                                                  {
                                                                    client: goSvcClient,
                                                                    organizationSlug,
                                                                    projectId,
                                                                    sourcePath,
                                                                    externalStringId: segmentId,
                                                                    file,
                                                                    onSent,
                                                                    ...(branch ? { branch } : {}),
                                                                  },
                                                                );
                                                              void refreshStringScreenshots(
                                                                queryClient,
                                                              );
                                                              return visualContext;
                                                            },
                                                          }
                                                        : {}),
                                                    }
                                              }
                                              services={{
                                                validateFormat,
                                                resolveServerTargetQaChecks,
                                                runQaChecks: taskScoped ? undefined : runQaChecks,
                                                runGuidelineCheck:
                                                  isNativeProject &&
                                                  qaCheckLevelForLocale(
                                                    qaPolicy.guideline,
                                                    targetLocale,
                                                  ).enabled &&
                                                  !taskScoped
                                                    ? runGuidelineCheck
                                                    : undefined,
                                                runGuidelineExplain:
                                                  isNativeProject &&
                                                  qaCheckLevelForLocale(
                                                    qaPolicy.guideline,
                                                    targetLocale,
                                                  ).enabled &&
                                                  !taskScoped
                                                    ? runGuidelineExplain
                                                    : undefined,
                                                checkUneditedMatch:
                                                  isNativeProject &&
                                                  qaCheckLevelForLocale(
                                                    qaPolicy.unedited_match,
                                                    targetLocale,
                                                  ).enabled
                                                    ? checkUneditedMatch
                                                    : undefined,
                                                runGrammarCheck:
                                                  isNativeProject &&
                                                  aiFeaturesAllowed &&
                                                  runsAiProofreading(qaPolicy, targetLocale)
                                                    ? runGrammarCheck
                                                    : undefined,
                                                lookupSegmentConcordance,
                                                lookupSyncedGlossaryTerms:
                                                  syncedLanguage?.lookupTerms,
                                                lookupSegmentContext: taskScoped
                                                  ? undefined
                                                  : lookupSegmentContext,
                                                lookupSegmentVisualContext,
                                                stringScreenshots,
                                                nearbyStrings,
                                                loadVisualContextPreview:
                                                  isNativeProject && !taskScoped
                                                    ? loadVisualContextPreview
                                                    : undefined,
                                                loadVisualContextVideo:
                                                  isNativeProject && !taskScoped
                                                    ? loadVisualContextVideo
                                                    : undefined,
                                                generateAiRecommendation: aiSuggestionAllowed
                                                  ? generateAiRecommendation
                                                  : undefined,
                                              }}
                                              review={{
                                                onApprove: handleApprove,
                                                onBulkApproveComplete: handleBulkApproveComplete,
                                                onSaveDraft: isNativeProject
                                                  ? handleSaveDraft
                                                  : undefined,
                                                onAddComment: handleAddComment,
                                                onAddToIssueSheet: taskScoped
                                                  ? undefined
                                                  : handleAddToIssueSheet,
                                                onMarkMqmError: canMarkMqmErrors
                                                  ? handleMarkMqmError
                                                  : undefined,
                                                onResolveComment:
                                                  isNativeProject ||
                                                  contentEditorFile?.provider?.kind === "crowdin"
                                                    ? handleResolveComment
                                                    : undefined,
                                                ...(canHideNativeStrings ||
                                                contentEditorFile?.provider?.kind === "crowdin"
                                                  ? {
                                                      onBulkHide: (segmentIds, options) =>
                                                        reportBulkChange(
                                                          segmentIds,
                                                          (segment) =>
                                                            !segment.isHidden &&
                                                            !isFileBackedCatSegment(
                                                              segment.contentKind,
                                                            ),
                                                          projectFileCatWorkspaceMessages.stringsHidden,
                                                          (onProgress) =>
                                                            handleSetStringsHidden(
                                                              segmentIds,
                                                              true,
                                                              onProgress,
                                                            ),
                                                          options?.onProgress,
                                                        ),
                                                      onBulkUnhide: (segmentIds, options) =>
                                                        reportBulkChange(
                                                          segmentIds,
                                                          (segment) => Boolean(segment.isHidden),
                                                          projectFileCatWorkspaceMessages.stringsUnhidden,
                                                          (onProgress) =>
                                                            handleSetStringsHidden(
                                                              segmentIds,
                                                              false,
                                                              onProgress,
                                                            ),
                                                          options?.onProgress,
                                                        ),
                                                    }
                                                  : {}),
                                                ...(taskScoped || !canManageStrings
                                                  ? {}
                                                  : {
                                                      onSetLocked: handleSetStringsLocked,
                                                      onBulkLock: (segmentIds, options) =>
                                                        reportBulkChange(
                                                          segmentIds,
                                                          (segment) => !segment.isLocked,
                                                          projectFileCatWorkspaceMessages.stringsLocked,
                                                          (onProgress) =>
                                                            handleSetStringsLocked(
                                                              segmentIds,
                                                              true,
                                                              onProgress,
                                                            ),
                                                          options?.onProgress,
                                                        ),
                                                      onBulkUnlock: (segmentIds, options) =>
                                                        reportBulkChange(
                                                          segmentIds,
                                                          (segment) => Boolean(segment.isLocked),
                                                          projectFileCatWorkspaceMessages.stringsUnlocked,
                                                          (onProgress) =>
                                                            handleSetStringsLocked(
                                                              segmentIds,
                                                              false,
                                                              onProgress,
                                                            ),
                                                          options?.onProgress,
                                                        ),
                                                    }),
                                                ...(isNativeProject &&
                                                contentEditorFile?.canEditTranslations &&
                                                !taskScoped
                                                  ? {
                                                      onCreateKeyTask: openKeyTaskDialog,
                                                    }
                                                  : {}),
                                                ...(canReviewSource
                                                  ? {
                                                      onBulkApproveSource: (segmentIds, options) =>
                                                        approveSource(
                                                          segmentIds,
                                                          options?.onProgress,
                                                        ),
                                                    }
                                                  : {}),
                                                ...(canEditKeyDetails
                                                  ? { onEditKeyTags: openKeyTagsDialog }
                                                  : {}),
                                                ...(canManageTickedStrings
                                                  ? {
                                                      onEditKeyLimits: openKeyLimitDialog,
                                                      onDeleteComments: openDeleteCommentsDialog,
                                                    }
                                                  : {}),
                                              }}
                                              initialSegmentKeyOrId={
                                                openedSegmentKey ?? initialSegmentKey
                                              }
                                              buildSegmentShareUrl={buildSegmentShareUrl}
                                              queueSearch={search}
                                              onQueueSearchChange={setSearch}
                                              queueFilter={queueFilter}
                                              onQueueFilterChange={showQuickFilter}
                                              availableQueueFilters={availableQueueFilters}
                                              queueSort={queueSort}
                                              onQueueSortChange={setQueueSort}
                                              availableQueueSorts={availableQueueSorts}
                                              queueFilterQualifier={queueFilterQualifier}
                                              onQueueFilterQualifierChange={setQueueFilterQualifier}
                                              queueAdvanced={queueAdvanced}
                                              onQueueAdvancedChange={setQueueAdvanced}
                                              isQueueSearchPending={
                                                isSearchPending || contentEditorQuery.isFetching
                                              }
                                              isQueueFetchingPage={isFetchingPage}
                                              isQueueListLoading={isQueueListLoading}
                                              isQueueDataPending={isQueueDataPending}
                                              isTranslationViewLoading={isTranslationViewLoading}
                                              isImageBusy={isImageBusy}
                                              isImageGenerating={isImageGenerating}
                                              generatingImageSegmentId={generatingImageSegmentId}
                                              isMaxLengthSaving={isSavingMaxLength}
                                              queuePagination={queuePagination}
                                              onLoadMoreQueue={loadNextPage}
                                              queueIdentity={queueIdentity}
                                              findNextUntranslated={findNextUntranslated}
                                              hasMoreQueue={queuePagination?.hasMore ?? false}
                                              canLookupFreshContext={
                                                aiFeaturesAllowed && canLookupFreshContext
                                              }
                                              onPageLimitChange={setPageLimit}
                                              nativeIssuesEnabled={isNativeProject && !taskScoped}
                                              referenceFilesJobId={
                                                hasReferenceFiles ? openedFromJobId : null
                                              }
                                              referenceFileCount={referenceFilesQuery.data?.length}
                                              onDownloadFilteredView={handleDownloadFilteredView}
                                              isDownloadingFilteredView={isExporting}
                                              onCopyTranslation={
                                                targetLocale &&
                                                !isContentEditorAllFilesSourcePath(sourcePath)
                                                  ? wholeTranslation.copy
                                                  : undefined
                                              }
                                              copyTranslationProgress={wholeTranslation.progress}
                                              onImportBilingualFile={
                                                isNativeProject &&
                                                canEditTranslations &&
                                                canImportTranslations &&
                                                !taskScoped
                                                  ? handleImportBilingualFile
                                                  : undefined
                                              }
                                              isImportingBilingualFile={isImportingBilingualFile}
                                              findReplace={findReplace}
                                            />
                                          </AiFeaturesUpgradeHrefProvider>
                                        </GuidelineLimitProvider>
                                      </ContentEditorKeyTagFilterContext.Provider>
                                    </ContentEditorStringQuestionsContext.Provider>
                                  </ContentEditorKeyDetailsEditingContext.Provider>
                                </ContentEditorSourceTextEditingContext.Provider>
                              </ContentEditorSourceReviewContext.Provider>
                            </ContentEditorSegmentSendBackProvider>
                          </ContentEditorSegmentEditsProvider>
                        </ContentEditorTmSearchContext.Provider>
                      </ContentEditorSavedVersionsContext.Provider>
                    </ContentEditorGroupingView>
                    <ContentEditorFileProgressBar
                      scope={{
                        organizationSlug,
                        projectId,
                        sourcePath,
                        externalResourceId,
                        resourceType,
                        targetLocale,
                        sourcePaths: sourcePathsFilter,
                        branch,
                        jobId: queueAdvanced?.jobId,
                        taskScoped,
                        isNativeProject,
                        catGoSvcClient,
                      }}
                      queueFilter={queueFilter}
                      hasQualifier={queueFilterQualifier !== undefined}
                      availableQueueFilters={availableQueueFilters}
                      onQueueFilterChange={showQuickFilter}
                    />
                    <ContentEditorLinkedIssuesDialog
                      open={linkedIssuesOpen}
                      onOpenChange={setLinkedIssuesOpen}
                      organizationSlug={organizationSlug}
                      projectId={projectId}
                      segment={linkedIssuesSegment}
                    />
                    {canManageTickedStrings ? (
                      <ContentEditorDeleteCommentsDialog
                        open={commentDeletion != null}
                        onOpenChange={(open) => {
                          if (!open) {
                            setCommentDeletion(null);
                          }
                        }}
                        stringCount={commentDeletion?.stringIds.length ?? 0}
                        language={formatLocaleDisplayName(intl, targetLocale)}
                        onDelete={async (onlyResolved, onProgress) => {
                          if (!commentDeletion) {
                            return;
                          }
                          const { stringIds, onDeleted } = commentDeletion;
                          const { deletedCount } = await deleteComments({
                            externalStringIds: stringIds,
                            onlyResolved,
                            onProgress,
                          });
                          onDeleted();
                          const nothingDeleted = onlyResolved
                            ? projectFileCatWorkspaceMessages.noResolvedCommentsToDelete
                            : projectFileCatWorkspaceMessages.noCommentsToDelete;
                          failures.results.showOnStrings(stringIds, {
                            title: intl.formatMessage(
                              deletedCount > 0
                                ? projectFileCatWorkspaceMessages.commentsDeleted
                                : nothingDeleted,
                              { count: deletedCount },
                            ),
                          });
                        }}
                      />
                    ) : null}
                    {canManageTickedStrings ? (
                      <ContentEditorKeyLimitDialog
                        open={keyLimits != null}
                        onOpenChange={(open) => {
                          if (!open) {
                            setKeyLimits(null);
                          }
                        }}
                        stringCount={keyLimits?.stringIds.length ?? 0}
                        sharedLimit={keyLimits?.sharedLimit ?? null}
                        canRemove={keyLimits?.canRemove ?? false}
                        onSave={async (maxLength, onProgress) => {
                          if (!keyLimits) {
                            return;
                          }
                          const { stringIds, onSaved } = keyLimits;
                          await setMaxLengths({
                            externalStringIds: stringIds,
                            maxLength,
                            onProgress,
                          });
                          onSaved();
                          failures.results.showOnStrings(stringIds, {
                            title:
                              maxLength === null
                                ? intl.formatMessage(projectFileCatWorkspaceMessages.limitRemoved, {
                                    count: stringIds.length,
                                  })
                                : intl.formatMessage(projectFileCatWorkspaceMessages.limitSaved, {
                                    count: stringIds.length,
                                    limit: maxLength,
                                  }),
                          });
                        }}
                      />
                    ) : null}
                    {canEditKeyDetails ? (
                      <ContentEditorKeyTagsDialog
                        open={keyTags != null}
                        onOpenChange={(open) => {
                          if (!open) {
                            setKeyTags(null);
                          }
                        }}
                        stringCount={keyTags?.stringIds.length ?? 0}
                        onSave={async ({ addTags, removeTags }, onProgress) => {
                          if (!keyTags) {
                            return;
                          }
                          const { updatedCount } = await setTags({
                            externalStringIds: keyTags.stringIds,
                            addTags,
                            removeTags,
                            onProgress,
                          });
                          keyTags.onSaved();
                          failures.results.showOnStrings(keyTags.stringIds, {
                            title: intl.formatMessage(projectFileCatWorkspaceMessages.tagsSaved, {
                              count: updatedCount,
                            }),
                          });
                        }}
                      />
                    ) : null}
                    {isNativeProject ? (
                      <ContentEditorKeyTaskDialog
                        open={keyTask != null}
                        onOpenChange={(open) => {
                          if (!open) {
                            setKeyTask(null);
                          }
                        }}
                        organizationSlug={organizationSlug}
                        projectId={projectId}
                        sourceLocale={sourceLocale}
                        targetLocales={targetLocales ?? []}
                        defaultLocale={targetLocale}
                        stringIds={keyTask?.stringIds ?? []}
                        onSaved={keyTask?.onSaved}
                        onAiTranslationStarted={followKeyTranslationJob}
                        onOpenTask={(href) =>
                          attemptCatPageNavigation(resolvedPageNavigationGuardRef, () =>
                            router.push(href),
                          )
                        }
                      />
                    ) : null}
                    {qaSaveOverrideDialog}
                  </div>
                </DictationProvider>
              </SmallAiCostsProvider>
            </ContentEditorRepositoryMissingContext>
          </SpellcheckDictionaryProvider>
        </NativeTargetProvider>
      </ContentEditorCommentThreadsProvider>
    </ContentEditorTaskScopeProvider>
  );
}
