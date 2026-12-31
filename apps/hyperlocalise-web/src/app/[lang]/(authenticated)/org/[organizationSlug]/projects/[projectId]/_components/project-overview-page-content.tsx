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
import { useRouter } from "next/navigation";
import { useIntl } from "react-intl";
import { useMemo, useState, type ReactNode } from "react";

import { SmartlingKeyDialog } from "@/components/app-shell/smartling-key-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { CustomFieldsSection } from "@/components/custom-fields/custom-fields-section";
import { PlanButton } from "@/components/billing/plan-button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Rows } from "@/components/ui/layout/rows";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjectAiDisabledBy } from "@/lib/ai/use-project-ai-disabled-by";
import {
  type AiFeaturesAccessStatus,
  useAiFeaturesAccess,
} from "@/lib/billing/use-ai-features-access";
import type { ProjectSourceReview } from "@/lib/go-svc/go-svc-client.types";
import type { ProjectSourceChanges } from "@/lib/go-svc/go-svc-project-api";
import { supportsContentEditorAllFilesProvider } from "@/lib/projects/content-editor-all-files";
import { useProjectLocaleProgressQuery } from "@/lib/projects/use-project-locale-progress";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import { useTmsUserConnectCta } from "../../../_hooks/use-tms-user-connect-cta";
import { WorkspaceNewJobDialog } from "../../../jobs/_components/workspace-new-job-dialog";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import { useProjectDeliveryRequirement } from "./use-project-delivery-requirement";
import { DownloadTranslationsDialog } from "../files/_components/download-translations-dialog";

import { buildLocaleEditorHref, withBranchParam } from "./project-locale-progress-list-model";
import {
  ProjectOverviewActivity,
  ProjectOverviewMobileActivity,
} from "./project-overview-activity";
import {
  ReconnectTmsDialog,
  TranslateConfirmDialog,
  type TranslateTarget,
} from "./project-overview-dialogs";
import {
  ProjectOverviewFocusPanel,
  ProjectOverviewSetup,
  ProjectOverviewSetupViewOnly,
  PROJECT_OVERVIEW_FILE_LIMIT,
  type AttentionAction,
  type FileChip,
} from "./project-overview-focus";
import {
  deriveProjectOverviewFocus,
  isAgentJob,
  mostUrgentSync,
  sourceFileName,
  type JobProgressSummary,
  type ProjectOverviewFocus,
  type QaAttention,
} from "./project-overview-focus-model";
import {
  ProjectOverviewHeader,
  resolveCurrentBranch,
  useProjectBranchOptions,
  type ProjectOverviewHeaderMode,
} from "./project-overview-header";
import {
  languageRowAction,
  ProjectOverviewLanguages,
  type LanguageRowAction,
  type LanguagesMode,
} from "./project-overview-languages";
import {
  hasUntranslatedWork,
  untranslatedWords,
  wordProgressTotals,
  type LanguageRowModel,
  type OverviewJob,
} from "./project-overview-languages-model";
import {
  FailedJobSheet,
  LanguageRowDetails,
  LanguageSheet,
  ReviewSheet,
} from "./project-overview-sheets";
import { ProjectOverviewSourceReview } from "./project-overview-source-review";
import {
  ProjectOverviewWordProgress,
  ProjectOverviewWordProgressBar,
  type WordProgressState,
} from "./project-overview-word-progress";
import { ProjectPageShell, useProjectPageQuery } from "./project-page-shell";
import {
  useAgentJobProgress,
  useRetriedJobs,
  useLocaleFileProgress,
  useProjectFiles,
  useProjectQaAttention,
  useProjectSourceChanges,
  useProjectSourceReview,
  useProjectSyncs,
} from "./use-project-overview-data";
import {
  useProjectOverviewJobsQuery,
  useProjectOverviewOpenJobsQuery,
} from "./use-project-overview-jobs";
import { contentSourcePath } from "../sync/_components/content-source-path";
import { useSaveProjectDueDate } from "./use-save-project-due-date";

export type LanguageSelection = {
  active: boolean;
  selected: ReadonlySet<string>;
};

export type ProjectOverviewPageContentViewProps = {
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow | null;
  isProjectLoading: boolean;
  isProjectError: boolean;
  isProjectRetrying?: boolean;
  onRetryProject?: () => void;
  /** Members without `projects:write` see the read-only overview. */
  canEdit?: boolean;
  /** Members without `reviews:approve` are not asked to review. */
  canReview?: boolean;
  /** Recent jobs, for the activity list. */
  jobs: readonly ApiJob[];
  /** Open and failed jobs, for the focus panel and language status; `jobs` when omitted. */
  openJobs?: readonly OverviewJob[];
  isJobsLoading: boolean;
  isJobsError: boolean;
  locales: readonly ProjectLocaleProgressRow[];
  isLocaleProgressLoading: boolean;
  isLocaleProgressError: boolean;
  isLocaleProgressRetrying?: boolean;
  onRetryLocaleProgress?: () => void;
  branches?: readonly { name: string; title: string | null }[];
  selectedBranch?: string | null;
  onSelectedBranchChange?: (branch: string | null) => void;
  qa?: QaAttention | null;
  agentProgress?: JobProgressSummary | null;
  aiAccess?: AiFeaturesAccessStatus;
  /** The TMS asks this person to sign in again. */
  needsTmsReconnect?: boolean;
  tmsProviderLabel?: string | null;
  changedFiles?: readonly FileChip[];
  /** What the last content sync or upload changed; null while loading and for TMS projects. */
  sourceChanges?: ProjectSourceChanges | null;
  /** The syncs that feed the whole project. */
  syncs?: readonly ContentSource[];
  /** Strings waiting for their source text to be approved; null while loading and when off. */
  sourceReview?: ProjectSourceReview | null;
  selection?: LanguageSelection;
  onSelectionChange?: (selection: LanguageSelection) => void;
  onCreateJob?: () => void;
  /** Beside the New job button, after it made jobs. */
  jobsCreated?: ReactNode;
  /** The values of the workspace's own fields. */
  customFields?: ReactNode;
  onDueDateChange?: (dueAt: string | null) => void;
  isSavingDueDate?: boolean;
  dueDateFailure?: ReactNode;
  dueDateMark?: ReactNode;
  /** True for the languages whose translation just started. */
  isJustStarted?: (locale: string) => boolean;
  onAttentionAction?: (action: AttentionAction) => void;
  onLanguageAction?: (action: LanguageRowAction) => void;
  onOpenLanguage?: (row: ProjectLocaleProgressRow) => void;
  /** `changes` holds the strings that the targets marked `changesOnly` are limited to. */
  onTranslate?: (
    targets: TranslateTarget[],
    fromSelection: boolean,
    changes: ProjectSourceChanges | null,
  ) => void;
  onReviewJob?: (job: ApiJob) => void;
  onDownloadTranslations?: () => void;
  downloadedLabel?: string | null;
  onReconnect?: () => void;
  renderLanguageDetails?: (model: LanguageRowModel, collapse: () => void) => ReactNode;
  /** Jobs just created from this page; their rows flash once. */
  highlightedJobIds?: ReadonlySet<string>;
  onJobHighlightEnd?: (jobId: string) => void;
};

const NO_SELECTION: LanguageSelection = { active: false, selected: new Set() };

const NO_SYNCS: readonly ContentSource[] = [];

function noop() {}

function headerMode(input: {
  project: ProjectListRow | null;
  focus: ProjectOverviewFocus | null;
  canEdit: boolean;
  needsTmsReconnect: boolean;
}): ProjectOverviewHeaderMode {
  if (!input.project) return "edit";
  if (input.project.source === "external_tms") {
    return input.needsTmsReconnect ? "tms-disconnected" : "tms";
  }
  if (!input.canEdit) return "view-only";
  return input.focus?.kind === "setup" ? "setup" : "edit";
}

function languagesMode(
  project: ProjectListRow,
  canEdit: boolean,
  aiAccess: AiFeaturesAccessStatus,
): LanguagesMode {
  if (project.source === "external_tms") return "external";
  if (!canEdit) return "view-only";
  return aiAccess === "switched_off" ? "no-ai" : "edit";
}

function wordProgressState(input: {
  isLoading: boolean;
  isError: boolean;
  isRetrying: boolean;
}): WordProgressState {
  if (input.isLoading) return "loading";
  if (input.isError) return input.isRetrying ? "refreshing" : "unavailable";
  return "ready";
}

export function translateTargets(
  locales: readonly ProjectLocaleProgressRow[],
  pick?: ReadonlySet<string>,
): TranslateTarget[] {
  return locales
    .filter((row) => (pick ? pick.has(row.locale) : hasUntranslatedWork(row)))
    .map((row) => ({ locale: row.locale, words: untranslatedWords(row) }));
}

/** The languages whose changed strings lack a translation, with the words left in each. */
export function changeTranslateTargets(changes: ProjectSourceChanges): TranslateTarget[] {
  return changes.locales
    .filter((row) => row.untranslatedStrings > 0)
    .map((row) => ({ locale: row.locale, words: row.untranslatedWords, changesOnly: true }));
}

/**
 * The picked languages, each with its changed strings when some of them lack a translation, and
 * otherwise with everything left to translate, so a language picked for older work is kept.
 */
export function pickedTranslateTargets(
  locales: readonly ProjectLocaleProgressRow[],
  changes: ProjectSourceChanges | null,
  pick: ReadonlySet<string>,
): TranslateTarget[] {
  const changed = new Map(
    (changes ? changeTranslateTargets(changes) : []).map((target) => [target.locale, target]),
  );
  return translateTargets(locales, pick).map((target) => changed.get(target.locale) ?? target);
}

export function ProjectOverviewPageContentView({
  organizationSlug,
  projectId,
  project,
  isProjectLoading,
  isProjectError,
  isProjectRetrying = false,
  onRetryProject = noop,
  canEdit = true,
  canReview = true,
  jobs,
  openJobs = jobs,
  isJobsLoading,
  isJobsError,
  locales,
  isLocaleProgressLoading,
  isLocaleProgressError,
  isLocaleProgressRetrying = false,
  onRetryLocaleProgress = noop,
  branches = [],
  selectedBranch = null,
  onSelectedBranchChange = noop,
  qa = null,
  agentProgress = null,
  aiAccess = "allowed",
  needsTmsReconnect = false,
  tmsProviderLabel = null,
  changedFiles = [],
  sourceChanges = null,
  syncs = NO_SYNCS,
  sourceReview = null,
  selection = NO_SELECTION,
  onSelectionChange = noop,
  onCreateJob = noop,
  jobsCreated,
  customFields,
  onDueDateChange = noop,
  isSavingDueDate = false,
  dueDateFailure,
  dueDateMark,
  isJustStarted,
  onAttentionAction = noop,
  onLanguageAction = noop,
  onOpenLanguage = noop,
  onTranslate = noop,
  onReviewJob = noop,
  onDownloadTranslations = noop,
  downloadedLabel,
  onReconnect = noop,
  renderLanguageDetails,
  highlightedJobIds,
  onJobHighlightEnd,
}: ProjectOverviewPageContentViewProps) {
  const isTms = project?.source === "external_tms";
  const providerLabel = isTms
    ? (tmsProviderLabel ?? getTmsProviderBranding(project?.externalProviderKind).name)
    : null;
  const currentBranch = resolveCurrentBranch(branches, selectedBranch);
  const isDefaultBranch = !selectedBranch || selectedBranch === branches[0]?.name;
  // Links open the editor on the branch whose counts the overview shows.
  const linkBranch = isDefaultBranch ? null : selectedBranch;
  const stringsHref = supportsContentEditorAllFilesProvider(
    parseProviderProjectId(projectId)?.providerKind,
  )
    ? withBranchParam(buildProjectPath(organizationSlug, projectId, "strings"), linkBranch)
    : null;

  const focus = useMemo(
    () =>
      project
        ? deriveProjectOverviewFocus({
            project,
            jobs: openJobs,
            locales,
            localesLoaded: !isLocaleProgressLoading && !isLocaleProgressError,
            qa,
            needsTmsReconnect,
            sourceChanges,
            syncs,
          })
        : null,
    [
      isLocaleProgressError,
      isLocaleProgressLoading,
      locales,
      needsTmsReconnect,
      openJobs,
      project,
      qa,
      sourceChanges,
      syncs,
    ],
  );
  const totals = useMemo(() => wordProgressTotals(locales), [locales]);
  const mode = headerMode({ project, focus, canEdit, needsTmsReconnect });
  const viewOnly = mode === "view-only";
  const reportHref = buildProjectPath(organizationSlug, projectId, "reports");
  const firstRemaining = focus?.kind === "work-to-translate" ? (focus.locales[0] ?? null) : null;
  const untranslatedHref =
    stringsHref && firstRemaining
      ? buildLocaleEditorHref({ stringsHref, locale: firstRemaining, queueFilter: "untranslated" })
      : stringsHref;
  const changes = focus?.kind === "source-updated" ? focus.changes : null;
  const firstChanged = focus?.kind === "source-updated" ? (focus.locales[0] ?? null) : null;
  const changesHref =
    stringsHref && firstChanged
      ? buildLocaleEditorHref({
          stringsHref,
          locale: firstChanged,
          queueFilter: "changed_since_sync",
        })
      : null;
  const selectedTargets = selection.active
    ? pickedTranslateTargets(locales, changes, selection.selected)
    : [];
  const translateAll = () => {
    if (!changes) {
      onTranslate(translateTargets(locales), false, null);
    } else if (selection.active) {
      // "Translate all languages" also takes the languages with older work only.
      const remaining = new Set(translateTargets(locales).map((target) => target.locale));
      onTranslate(pickedTranslateTargets(locales, changes, remaining), false, changes);
    } else {
      onTranslate(changeTranslateTargets(changes), false, changes);
    }
  };
  const firstToReview = focus?.kind === "ready-to-review" ? (focus.locales[0] ?? null) : null;
  const reviewHref =
    stringsHref && firstToReview
      ? buildLocaleEditorHref({ stringsHref, locale: firstToReview, queueFilter: "needs_review" })
      : stringsHref;
  const wordState = wordProgressState({
    isLoading: isLocaleProgressLoading,
    isError: isLocaleProgressError,
    isRetrying: isLocaleProgressRetrying,
  });

  const header = (
    <ProjectOverviewHeader
      organizationSlug={organizationSlug}
      projectId={projectId}
      project={project}
      isLoading={isProjectLoading}
      isError={isProjectError}
      isRetrying={isProjectRetrying}
      onRetry={onRetryProject}
      mode={mode}
      showOpenEditor={Boolean(stringsHref)}
      branches={branches}
      currentBranch={currentBranch}
      linkBranch={linkBranch}
      onBranchChange={onSelectedBranchChange}
      onCreateJob={onCreateJob}
      jobsCreated={jobsCreated}
      onDueDateChange={canEdit ? onDueDateChange : undefined}
      isSavingDueDate={isSavingDueDate}
      dueDateFailure={dueDateFailure}
      dueDateMark={dueDateMark}
      sync={mostUrgentSync(syncs)}
    />
  );

  if (isProjectLoading || !project || !focus) {
    return (
      <ProjectPageShell>
        <Box paddingX="2u" paddingTop="1u" paddingBottom="4u">
          <Rows spacing="4u">
            {header}
            {isProjectLoading ? (
              <Rows spacing="3u" aria-busy>
                <Skeleton height={40} width="full" />
                <Skeleton height={64} width="full" />
              </Rows>
            ) : null}
          </Rows>
        </Box>
      </ProjectPageShell>
    );
  }

  const firstLocale = locales[0]?.locale ?? project.targetLocales[0];
  const sourceReviewNotice =
    sourceReview && sourceReview.waitingCount > 0 ? (
      <ProjectOverviewSourceReview
        waitingCount={sourceReview.waitingCount}
        canReview={sourceReview.canReview}
        href={
          stringsHref && firstLocale
            ? buildLocaleEditorHref({
                stringsHref,
                locale: firstLocale,
                queueFilter: "source_review",
              })
            : null
        }
      />
    ) : null;

  // Offers no translation to start while everything left to translate waits for the review.
  const reviewIsFocus =
    sourceReview?.blocksTranslation === true &&
    (focus.kind === "work-to-translate" || focus.kind === "source-updated");
  const focusPanel = reviewIsFocus ? (
    sourceReviewNotice
  ) : (
    <ProjectOverviewFocusPanel
      focus={focus}
      organizationSlug={organizationSlug}
      projectId={projectId}
      project={project}
      viewOnly={viewOnly}
      canReview={canReview}
      providerLabel={providerLabel ?? ""}
      branch={currentBranch}
      isDefaultBranch={isDefaultBranch}
      languageCount={project.targetLocales.length}
      editorHref={stringsHref}
      untranslatedHref={untranslatedHref}
      changesHref={changesHref}
      reviewHref={reviewHref}
      changedFiles={changedFiles}
      agentProgress={agentProgress}
      aiAccess={aiAccess}
      selectingLanguages={selection.active}
      upgradeAction={<PlanButton organizationSlug={organizationSlug} size="default" />}
      onAttentionAction={onAttentionAction}
      onTranslateAll={translateAll}
      onChooseLanguages={() => onSelectionChange({ active: true, selected: new Set() })}
      onReviewJob={onReviewJob}
      onDownloadTranslations={onDownloadTranslations}
      downloadedLabel={downloadedLabel}
      onReconnect={onReconnect}
    />
  );

  return (
    <ProjectPageShell data-testid="page-project-overview">
      <Box paddingX="2u" paddingTop="1u" paddingBottom="4u">
        <Rows spacing="4u">
          {header}
          {focus.kind === "setup" ? (
            <>
              {viewOnly ? (
                <ProjectOverviewSetupViewOnly />
              ) : (
                <ProjectOverviewSetup
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  project={project}
                />
              )}
              {customFields}
            </>
          ) : (
            // Fades in over the skeleton swap; opacity only, since this page opens many times a day.
            <Box entrance="fade">
              <Rows spacing="4u">
                {reviewIsFocus ? null : sourceReviewNotice}
                <Box hideBelow="medium">
                  <Columns spacing="4u" collapseBelow="large" alignY="start">
                    <Column width="fluid">{focusPanel}</Column>
                    <Column width="content">
                      <div className="hidden self-stretch lg:block">
                        <Separator orientation="vertical" />
                      </div>
                    </Column>
                    <Column width="1/3">
                      <ProjectOverviewWordProgress
                        totals={totals}
                        state={wordState}
                        reportHref={reportHref}
                      />
                    </Column>
                  </Columns>
                </Box>
                <Box hideAbove="medium">
                  <Rows spacing="3u">
                    {focusPanel}
                    {wordState === "ready" && totals.total > 0 ? (
                      <ProjectOverviewWordProgressBar totals={totals} reportHref={reportHref} />
                    ) : null}
                  </Rows>
                </Box>
                {customFields}
                <ProjectOverviewLanguages
                  locales={locales}
                  jobs={openJobs}
                  mode={languagesMode(project, canEdit, aiAccess)}
                  expectedLocaleCount={project.targetLocales.length}
                  isLoading={isLocaleProgressLoading}
                  isError={isLocaleProgressError}
                  isRetrying={isLocaleProgressRetrying}
                  onRetry={onRetryLocaleProgress}
                  onAction={onLanguageAction}
                  onOpenLanguage={onOpenLanguage}
                  isJustStarted={isJustStarted}
                  renderDetails={renderLanguageDetails}
                  selection={
                    selection.active
                      ? {
                          selected: selection.selected,
                          onSelectedChange: (selected) =>
                            onSelectionChange({ active: true, selected }),
                          onCancel: () => onSelectionChange(NO_SELECTION),
                          words: selectedTargets.reduce((sum, target) => sum + target.words, 0),
                          onConfirm: () => onTranslate(selectedTargets, true, changes),
                        }
                      : null
                  }
                />
                <Box hideBelow="medium">
                  <ProjectOverviewActivity
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    project={project}
                    jobs={jobs}
                    isLoading={isJobsLoading}
                    isError={isJobsError}
                    providerLabel={providerLabel}
                    syncs={syncs}
                    highlightedJobIds={highlightedJobIds}
                    onHighlightEnd={onJobHighlightEnd}
                  />
                </Box>
                <Box hideAbove="medium">
                  <ProjectOverviewMobileActivity
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    project={project}
                    jobs={jobs}
                    isLoading={isJobsLoading}
                    isError={isJobsError}
                    providerLabel={providerLabel}
                    syncs={syncs}
                  />
                </Box>
              </Rows>
            </Box>
          )}
        </Rows>
      </Box>
    </ProjectPageShell>
  );
}

type TranslateRequest = {
  targets: TranslateTarget[];
  fromSelection: boolean;
  changes: ProjectSourceChanges | null;
};

export function ProjectOverviewPageContent({
  organizationSlug,
  projectId,
  canEdit = true,
  canReview = true,
}: {
  organizationSlug: string;
  projectId: string;
  canEdit?: boolean;
  canReview?: boolean;
}) {
  const router = useRouter();
  const [createJobOpen, setCreateJobOpen] = useState(false);
  const intl = useIntl();
  const jobsCreated = useDoneMark();
  const [createdJobIds, setCreatedJobIds] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);
  const [selection, setSelection] = useState<LanguageSelection>(NO_SELECTION);
  const [failedJob, setFailedJob] = useState<ApiJob | null>(null);
  const [review, setReview] = useState<{ job: ApiJob; locale: string | null } | null>(null);
  const [languageRow, setLanguageRow] = useState<ProjectLocaleProgressRow | null>(null);
  const [translateRequest, setTranslateRequest] = useState<TranslateRequest | null>(null);
  const [reconnectOpen, setReconnectOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const downloaded = useDoneMark();
  const deliveryRequirement = useProjectDeliveryRequirement({
    organizationSlug,
    projectId,
    enabled: downloadOpen,
  });

  const projectQuery = useProjectPageQuery(organizationSlug, projectId);
  const project = projectQuery.data ?? null;
  const dueDateFailure = useFailureNotice();
  const dueDateDone = useDoneMark();
  const translationStarted = useDoneMark();
  const saveDueDate = useSaveProjectDueDate(
    organizationSlug,
    projectId,
    dueDateFailure,
    dueDateDone,
  );
  const isTms = project?.source === "external_tms";
  const isNative = project?.source === "native";
  const jobsQuery = useProjectOverviewJobsQuery(organizationSlug, projectId, {
    enabled: projectQuery.isSuccess,
  });
  const localeProgressQuery = useProjectLocaleProgressQuery(organizationSlug, projectId, {
    enabled: projectQuery.isSuccess,
    branch: selectedBranch,
  });
  const branchesQuery = useProjectBranchOptions(
    organizationSlug,
    projectId,
    projectQuery.isSuccess,
  );
  const tmsCtaQuery = useTmsUserConnectCta(organizationSlug, { enabled: isTms });
  const tmsCta = isTms ? tmsCtaQuery.data : undefined;
  const qa = useProjectQaAttention(organizationSlug, projectId, { enabled: isNative });
  const { status: aiAccess } = useAiFeaturesAccess(
    useProjectAiDisabledBy({ organizationSlug, projectId, enabled: isNative }),
  );

  const openJobsQuery = useProjectOverviewOpenJobsQuery(organizationSlug, projectId, {
    enabled: projectQuery.isSuccess,
  });
  const jobs = useMemo(() => jobsQuery.data ?? [], [jobsQuery.data]);
  // TMS projects have no open-jobs filter; their recent list is all there is.
  const openJobs = useRetriedJobs(
    organizationSlug,
    useMemo(() => (isTms ? jobs : (openJobsQuery.data ?? [])), [isTms, jobs, openJobsQuery.data]),
  );
  const locales = useMemo(() => localeProgressQuery.data ?? [], [localeProgressQuery.data]);
  const agentJobs = useMemo(
    () =>
      openJobs.filter(
        (job) =>
          isAgentJob(job) &&
          (job.status === "running" ||
            job.status === "queued" ||
            job.status === "waiting_for_review"),
      ),
    [openJobs],
  );
  const agentProgress = useAgentJobProgress(organizationSlug, projectId, agentJobs);
  const firstRemaining = locales.find(hasUntranslatedWork)?.locale ?? null;
  const fileProgressQuery = useLocaleFileProgress(organizationSlug, projectId, firstRemaining, {
    enabled: isNative,
    branch: selectedBranch,
  });
  const changedFiles = useMemo(
    () =>
      (fileProgressQuery.data ?? [])
        .filter((file) => file.phrases.translated < file.phrases.total)
        .slice(0, PROJECT_OVERVIEW_FILE_LIMIT)
        .map((file) => {
          const path = file.sourcePath ?? file.externalResourceId ?? "";
          return {
            key: path,
            name: sourceFileName(path),
            count: file.phrases.total - file.phrases.translated,
          };
        }),
    [fileProgressQuery.data],
  );
  const sourceChangesQuery = useProjectSourceChanges(organizationSlug, projectId, {
    enabled: isNative,
    branch: selectedBranch,
  });
  const sourceReviewQuery = useProjectSourceReview(organizationSlug, projectId, {
    enabled: isNative,
    branch: selectedBranch,
  });
  const syncs = useProjectSyncs(organizationSlug, projectId, { enabled: isNative });
  const filesQuery = useProjectFiles(organizationSlug, projectId, {
    enabled: downloadOpen,
    branch: selectedBranch,
  });
  const sourcePaths = useMemo(
    () => [...new Set((filesQuery.data ?? []).map((file) => file.sourcePath))],
    [filesQuery.data],
  );

  const sourceLocale = project?.sourceLocale?.trim() || "en";
  const targetLocales = project?.targetLocales ?? [];
  const jobsHref = buildProjectPath(organizationSlug, projectId, "jobs");
  const linkBranch =
    selectedBranch && selectedBranch !== branchesQuery.data?.[0]?.name ? selectedBranch : null;
  const stringsHref = supportsContentEditorAllFilesProvider(
    parseProviderProjectId(projectId)?.providerKind,
  )
    ? withBranchParam(buildProjectPath(organizationSlug, projectId, "strings"), linkBranch)
    : null;
  const localeHref = (locale: string, queueFilter: "untranslated" | "needs_review") =>
    stringsHref ? buildLocaleEditorHref({ stringsHref, locale, queueFilter }) : null;
  const jobHref = (job: ApiJob) => `${jobsHref}/${encodeURIComponent(job.id)}`;
  const mode: LanguagesMode = project ? languagesMode(project, canEdit, aiAccess) : "edit";

  const requestTranslation = (
    targets: TranslateTarget[],
    fromSelection: boolean,
    changes: ProjectSourceChanges | null,
  ) => {
    if (targets.length === 0) return;
    setTranslateRequest({ targets, fromSelection, changes });
  };

  const handleLanguageAction = (action: LanguageRowAction) => {
    switch (action.kind) {
      case "inspect-job":
        setFailedJob(action.job);
        return;
      case "view-run":
        router.push(jobHref(action.job));
        return;
      case "review": {
        if (action.job) {
          setReview({ job: action.job, locale: action.locale });
          return;
        }
        router.push(localeHref(action.locale, "needs_review") ?? jobsHref);
        return;
      }
      case "open-editor":
        router.push(localeHref(action.locale, "untranslated") ?? jobsHref);
        return;
      case "translate": {
        const row = locales.find((item) => item.locale === action.locale);
        if (row) requestTranslation(translateTargets([row]), false, null);
        return;
      }
      case "view-files":
        router.push(buildProjectPath(organizationSlug, projectId, "files"));
        return;
      default:
        assertNever(action);
    }
  };

  const handleAttentionAction = (action: AttentionAction) => {
    switch (action.kind) {
      case "inspect-job":
        setFailedJob(action.job);
        return;
      case "view-run":
        router.push(jobHref(action.job));
        return;
      case "review-job":
        setReview({ job: action.job, locale: null });
        return;
      case "open-qa":
        router.push(buildProjectPath(organizationSlug, projectId, "qa"));
        return;
      case "open-sync":
        router.push(contentSourcePath(action.source, { organizationSlug, projectId }));
        return;
      default:
        assertNever(action);
    }
  };

  return (
    <>
      <ProjectOverviewPageContentView
        organizationSlug={organizationSlug}
        projectId={projectId}
        project={project}
        isProjectLoading={projectQuery.isLoading}
        isProjectError={projectQuery.isLoadingError}
        isProjectRetrying={projectQuery.isFetching}
        onRetryProject={() => void projectQuery.refetch()}
        canEdit={canEdit}
        canReview={canReview}
        customFields={
          project && isNative ? (
            <CustomFieldsSection
              organizationSlug={organizationSlug}
              target="project"
              id={projectId}
              values={project.customFieldValues}
              canEdit={canEdit}
            />
          ) : null
        }
        jobs={jobs}
        openJobs={openJobs}
        isJobsLoading={jobsQuery.isLoading}
        isJobsError={jobsQuery.isLoadingError}
        locales={locales}
        isLocaleProgressLoading={localeProgressQuery.isLoading}
        isLocaleProgressError={localeProgressQuery.isLoadingError}
        isLocaleProgressRetrying={localeProgressQuery.isFetching}
        onRetryLocaleProgress={() => void localeProgressQuery.refetch()}
        branches={branchesQuery.data ?? []}
        selectedBranch={selectedBranch}
        onSelectedBranchChange={setSelectedBranch}
        qa={qa}
        agentProgress={agentProgress}
        // Until the changes load, "Translate changes" would start the whole project.
        aiAccess={aiAccess === "allowed" && sourceChangesQuery.isLoading ? "loading" : aiAccess}
        needsTmsReconnect={Boolean(tmsCta?.showConnectCta)}
        tmsProviderLabel={tmsCta?.showConnectCta ? tmsCta.providerDisplayName : null}
        changedFiles={changedFiles}
        sourceChanges={sourceChangesQuery.data ?? null}
        syncs={syncs}
        sourceReview={sourceReviewQuery.data ?? null}
        selection={selection}
        onSelectionChange={setSelection}
        onCreateJob={() => setCreateJobOpen(true)}
        jobsCreated={jobsCreated.markAt()}
        onDueDateChange={(dueAt) => saveDueDate.mutate(dueAt)}
        isSavingDueDate={saveDueDate.isPending}
        dueDateFailure={dueDateFailure.notice}
        dueDateMark={dueDateDone.markAt()}
        isJustStarted={(locale) => translationStarted.labelAt(locale) !== null}
        onAttentionAction={handleAttentionAction}
        onLanguageAction={handleLanguageAction}
        onOpenLanguage={setLanguageRow}
        onTranslate={requestTranslation}
        onReviewJob={(job) => setReview({ job, locale: null })}
        onDownloadTranslations={() => setDownloadOpen(true)}
        downloadedLabel={downloaded.labelAt()}
        onReconnect={() => setReconnectOpen(true)}
        renderLanguageDetails={(model, collapse) => (
          <LanguageRowDetails
            organizationSlug={organizationSlug}
            projectId={projectId}
            row={model.row}
            branch={selectedBranch}
            linkBranch={linkBranch}
            mode={mode}
            action={languageRowAction(model.status, model.row.locale, mode)}
            onAction={handleLanguageAction}
            stringsHref={localeHref(model.row.locale, "untranslated")}
            jobsHref={jobsHref}
            statusJob={"job" in model.status ? model.status.job : null}
            onCollapse={collapse}
          />
        )}
        highlightedJobIds={createdJobIds}
        onJobHighlightEnd={(jobId) =>
          setCreatedJobIds((current) => {
            const next = new Set(current);
            next.delete(jobId);
            return next;
          })
        }
      />
      <FailedJobSheet
        open={failedJob !== null}
        onOpenChange={(open) => !open && setFailedJob(null)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        job={failedJob}
        viewOnly={!canEdit}
      />
      <ReviewSheet
        open={review !== null}
        onOpenChange={(open) => !open && setReview(null)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        job={review?.job ?? null}
        reviewHref={
          review
            ? localeHref(
                review.locale ?? getJobTargetLocaleIds(review.job)[0] ?? "",
                "needs_review",
              )
            : null
        }
      />
      <LanguageSheet
        open={languageRow !== null}
        onOpenChange={(open) => !open && setLanguageRow(null)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        branch={selectedBranch}
        linkBranch={linkBranch}
        row={languageRow}
        jobs={openJobs}
        mode={mode}
        onAction={(action) => {
          setLanguageRow(null);
          handleLanguageAction(action);
        }}
        stringsHref={languageRow ? localeHref(languageRow.locale, "untranslated") : null}
        jobsHref={jobsHref}
      />
      <TranslateConfirmDialog
        open={translateRequest !== null}
        onOpenChange={(open) => !open && setTranslateRequest(null)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        sourceLocale={sourceLocale}
        branch={selectedBranch}
        targets={translateRequest?.targets ?? []}
        fromSelection={translateRequest?.fromSelection ?? false}
        changes={translateRequest?.changes ?? null}
        editorHref={
          translateRequest?.targets[0]
            ? localeHref(translateRequest.targets[0].locale, "untranslated")
            : null
        }
        onBack={() => setTranslateRequest(null)}
        onStarted={(label) => {
          // Their rows say "Translating" now, so a flash points at them without another word.
          translationStarted.show(
            label,
            (translateRequest?.targets ?? []).map((target) => target.locale),
          );
          setTranslateRequest(null);
          setSelection(NO_SELECTION);
        }}
      />
      {tmsCta?.showConnectCta && tmsCta.providerKind === "smartling" ? (
        <SmartlingKeyDialog
          organizationSlug={organizationSlug}
          providerDisplayName={tmsCta.providerDisplayName}
          open={reconnectOpen}
          onOpenChange={setReconnectOpen}
        />
      ) : project && tmsCta?.showConnectCta ? (
        <ReconnectTmsDialog
          open={reconnectOpen}
          onOpenChange={setReconnectOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          project={project}
          providerKind={tmsCta.providerKind}
          pipesProvider={tmsCta.pipesProvider}
          providerLabel={tmsCta.providerDisplayName}
          connectMethod={tmsCta.connectMethod}
        />
      ) : null}
      {sourcePaths.length > 0 ? (
        <DownloadTranslationsDialog
          open={downloadOpen}
          onOpenChange={setDownloadOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          sourcePaths={sourcePaths}
          initialSourcePath={sourcePaths[0]!}
          sourceLocale={sourceLocale}
          targetLocales={targetLocales}
          branch={selectedBranch}
          deliveryRequirement={deliveryRequirement}
          onDownloaded={() => downloaded.show(intl.formatMessage(doneMarkMessages.downloaded))}
        />
      ) : null}
      <WorkspaceNewJobDialog
        open={createJobOpen}
        onOpenChange={setCreateJobOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        sourceLocale={sourceLocale}
        targetLocales={targetLocales}
        branch={isNative ? linkBranch : null}
        defaultJobTemplateId={project?.defaultJobTemplateId ?? null}
        projectDueAt={project?.dueAt ?? null}
        projectFieldValues={project?.customFieldValues}
        onCreated={async (jobIds) => {
          setCreatedJobIds(new Set(jobIds));
          await Promise.all([jobsQuery.refetch(), isTms ? null : openJobsQuery.refetch()]);
          jobsCreated.show(
            intl.formatMessage(createJobDialogMessages.createSuccessMany, {
              count: jobIds.length,
            }),
          );
        }}
      />
    </>
  );
}
