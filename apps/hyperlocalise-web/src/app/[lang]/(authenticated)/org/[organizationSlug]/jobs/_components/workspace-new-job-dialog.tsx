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
import { useProjectAiDisabledBy } from "@/lib/ai/use-project-ai-disabled-by";
import { useAiFeaturesAccess } from "@/lib/billing/use-ai-features-access";
import type { JobCostEstimateJob } from "@/components/model-picker/use-job-cost";
import { useJobModel } from "@/components/model-picker/use-job-model";
import { type ModelChoice } from "@/lib/providers/shared/model-preferences";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { type IntlShape, useIntl } from "react-intl";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { useCustomFields } from "@/components/custom-fields/use-custom-fields";
import { useSetCustomFieldValues } from "@/components/custom-fields/use-set-custom-field-values";
import { useJobTemplateAssigneeOptions } from "@/components/job-templates/use-job-template-assignee-options";
import { organizationImages } from "@/lib/files/organization-images";
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { PeopleMenuChoice } from "@/components/people-menu/people-menu";
import {
  JOB_DESCRIPTION_MAX_LENGTH,
  PROVIDER_JOB_DESCRIPTION_MAX_LENGTH,
} from "@/lib/projects/jobs/job-description-limits";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { useFileProgress } from "@/hooks/use-file-progress";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { JobTemplateApplication } from "@/lib/go-svc/go-svc-job-template-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { taskCreateErrorMessage } from "@/lib/projects/jobs/task-overlap-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadingError } from "@/lib/loading-error";
import { newDraftKey } from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateApplyBody,
  JobTemplateRecord,
} from "@/lib/projects/job-templates/job-template-types";
import { jobTemplatesQueryKey } from "@/lib/projects/job-templates/job-templates-query-key";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { jobReferenceFilesMessages } from "@/packages/jobs/attaching-files/job-reference-files.messages";
import { uploadJobReferenceFile } from "../../projects/[projectId]/jobs/[jobId]/_components/job-reference-files-upload";
import { useAddReferenceFiles } from "../../projects/[projectId]/jobs/[jobId]/_components/use-add-reference-files";
import { jobFileTreeMessages } from "@/packages/jobs/creating-jobs/job-file-tree.messages";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import {
  buildApplyBody,
  defaultTemplateId,
  humanStepsAvailable,
  humanStepsMode,
  initialAtApplyDrafts,
  stepOverrides,
  totalPlannedJobCount,
} from "./create-job-human-steps";
import { WorkspaceJobTemplateSteps } from "./workspace-job-template-steps";
import type { JobFileMeta } from "@/packages/jobs/creating-jobs/job-file-tree";
import type { JobReviewer } from "@/packages/jobs/creating-jobs/job-properties";
import { JobTemplateProperty } from "@/packages/jobs/creating-jobs/job-template-property";
import {
  NewJobDialog,
  type NewJobForm,
  type NewJobProgress,
} from "@/packages/jobs/creating-jobs/new-job-dialog";
import { referenceFilesProblem } from "@/packages/jobs/attaching-files/reference-files-problem";
import {
  fileCountsFromProgress,
  planJobGroups,
  plannedJobCount,
  plannedSplitJobCount,
  scopedStringCount,
  type JobPlanFile,
} from "@/packages/jobs/creating-jobs/job-plan";
import {
  fieldsUsedOn,
  isEmptyValue,
  NO_CUSTOM_FIELD_VALUES,
  type CustomFieldValues,
} from "@/packages/custom-fields/defining-fields/custom-field";
import {
  draftFromValues,
  draftIsReady,
  valuesFromDraft,
  type FieldDraft,
} from "@/packages/custom-fields/filling-in-fields/field-draft";
import { FieldRows } from "@/packages/custom-fields/filling-in-fields/field-rows";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";

/** Long enough to read the count and the reason. */
const PARTIAL_CREATE_TOAST_MS = 10_000;

/** The person stopped while the reference files were uploading, so no job was made. */
class UploadStoppedError extends Error {}

/** The TMS made some jobs before it failed. It doesn't say for which files. */
class PartialCreateJobsError extends Error {
  readonly createdCount: number;

  constructor(message: string, createdCount: number) {
    super(message);
    this.name = "PartialCreateJobsError";
    this.createdCount = createdCount;
  }
}

type WorkspaceNewJobDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourceLocale: string;
  targetLocales: string[];
  /**
   * The version branch the job is for: its files are listed and its strings translated. The
   * default branch when empty. Native projects only.
   */
  branch?: string | null;
  /**
   * The project's default job template, preselected under Human steps. The project payload does
   * not expose `default_job_template_id` yet, so callers pass nothing and it starts at None.
   */
  defaultJobTemplateId?: string | null;
  /** When the whole project is due. A new job starts with that date while it is still ahead. */
  projectDueAt?: string | null;
  /** The project's values of the workspace's own fields. A new job starts with those it shares. */
  projectFieldValues?: CustomFieldValues;
  /** Runs once there are new jobs. The page says so beside its button and points them out. */
  onCreated?: (jobIds: readonly string[]) => void;
};

/** A file that new native jobs are planned from. */
type CreateJobPlanFile = JobPlanFile & {
  storedFileId: string;
  fileFormat: SupportedTranslationFileFormat;
};

type FileOption = {
  id: string;
  label: string;
  storedFileId?: string | null;
  fileFormat?: SupportedTranslationFileFormat | null;
  /** The file's latest job is still open. */
  inOpenJob?: boolean;
};

/** Job statuses that mean a file is still being worked on. */
const OPEN_JOB_STATUSES = new Set(["queued", "running", "waiting_for_review"]);

const scopeNeeding = {
  untranslated: "translation",
  unapproved: "approval",
} as const;

/** A failed task create, with the clash of strings with another task in the viewer's language. */
async function readTaskCreateError(intl: IntlShape, response: Response, fallback: string) {
  const failure = await readApiResponseError(response, fallback);
  return new ApiResponseError(taskCreateErrorMessage(intl, failure.code, failure.message), {
    code: failure.code,
    status: failure.status,
  });
}

/** How many of a TMS create's jobs exist although the create failed. */
function partialCreateCount(error: unknown) {
  if (!(error instanceof GoSvcClientError) || error.code !== "provider_task_create_partial") {
    return 0;
  }
  const count = (error.details as { createdCount?: unknown } | null)?.createdCount;
  return typeof count === "number" ? count : 0;
}

/** {@link readTaskCreateError} for a failed go-svc call. */
function goSvcTaskCreateError(intl: IntlShape, error: unknown, fallback: string) {
  if (error instanceof GoSvcClientError && error.status !== null) {
    return new ApiResponseError(taskCreateErrorMessage(intl, error.code, error.message), {
      code: error.code,
      status: error.status,
    });
  }
  return new ApiResponseError(goSvcErrorMessage(error, fallback), { code: null, status: 0 });
}

function isPlanFile(file: FileOption): file is FileOption & CreateJobPlanFile {
  return Boolean(file.storedFileId) && Boolean(file.fileFormat);
}

/** Marks a team among the review step's choices, which are otherwise WorkOS user ids. */
const REVIEW_TEAM_PREFIX = "team:";

function emptyForm(locales: string[], dueDate: string): NewJobForm {
  return {
    title: "",
    description: "",
    kind: "translation",
    scope: "all",
    locales,
    fileIds: [],
    assigneeIds: [],
    agentAssigned: true,
    splitByWords: false,
    withReviewStep: false,
    reviewerId: null,
    dueDate,
    referenceFiles: [],
  };
}

/** `NewJobDialog` for a project, which loads its files and people and makes the jobs. */
export function WorkspaceNewJobDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourceLocale,
  targetLocales,
  branch = null,
  defaultJobTemplateId,
  projectDueAt = null,
  projectFieldValues = NO_CUSTOM_FIELD_VALUES,
  onCreated,
}: WorkspaceNewJobDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const parsedProviderProject = parseProviderProjectId(projectId);
  const isProviderProject = Boolean(parsedProviderProject);

  const descriptionMaxLength = isProviderProject
    ? PROVIDER_JOB_DESCRIPTION_MAX_LENGTH
    : JOB_DESCRIPTION_MAX_LENGTH;
  const [model, setModel] = useState<ModelChoice | null>(null);
  const timeZone = displayTimeZone(intl);
  const projectDueDay = projectDueAt ? calendarDay(projectDueAt, timeZone) : "";
  const startDueDate = projectDueDay >= calendarDay(new Date(), timeZone) ? projectDueDay : "";
  const [form, setForm] = useState(() => emptyForm(targetLocales, startDueDate));
  const {
    title,
    description,
    kind,
    scope,
    locales: selectedLocales,
    fileIds: selectedFileIds,
    assigneeIds: selectedAssignees,
    withReviewStep,
    reviewerId,
    referenceFiles,
  } = form;
  const dueAt = form.dueDate ? endOfCalendarDay(form.dueDate, timeZone) : undefined;
  // Human steps: a job template applied with the job, and who does its "choose when applying" steps.
  const [templateChoice, setTemplateChoice] = useState<{ id: string | null } | null>(null);
  const [atApplyDrafts, setAtApplyDrafts] = useState<ReturnType<typeof initialAtApplyDrafts>>({});
  const [atApplyErrors, setAtApplyErrors] = useState<
    Record<string, "person_required" | "audience_required">
  >({});
  // One key per opening, so a retried submit can't apply the same template twice.
  const { fields: allFields } = useCustomFields(organizationSlug, {
    enabled: open && !isProviderProject,
  });
  const jobFields = isProviderProject ? [] : fieldsUsedOn(allFields, "job");
  const [fieldEdits, setFieldEdits] = useState<FieldDraft>({});
  const [fieldsTried, setFieldsTried] = useState(0);
  const fieldDraft = { ...draftFromValues(jobFields, projectFieldValues, intl), ...fieldEdits };
  const setFieldValues = useSetCustomFieldValues(organizationSlug, "job");
  const [submissionKey, setSubmissionKey] = useState(newDraftKey);

  useEffect(() => {
    if (!open) {
      return;
    }
    setForm(emptyForm(targetLocales, startDueDate));
    setModel(null);
    setTemplateChoice(null);
    setAtApplyDrafts({});
    setAtApplyErrors({});
    setFieldEdits({});
    setFieldsTried(0);
    setSubmissionKey(newDraftKey());
  }, [open, startDueDate, targetLocales]);

  const nativeFilesQuery = useQuery({
    queryKey: ["project-files", organizationSlug, projectId, "create-job", branch],
    enabled: open,
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.files(organizationSlug, projectId, {
          limit: 500,
          ...(branch ? { branch } : {}),
        });
        return body.files as ProjectFileRecord[];
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(jobFileTreeMessages.loadFilesFailed)),
          { cause: error },
        );
      }
    },
  });

  const providerFilesQuery = useQuery({
    queryKey: ["tms-project-files", organizationSlug, projectId, "create-job"],
    enabled: open && Boolean(parsedProviderProject),
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.files(organizationSlug, projectId, { limit: 500 });
        return body.files as Array<{
          sourcePath: string;
          filename: string;
          provider: { externalResourceId: string; resourceType: string } | null;
        }>;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(createJobDialogMessages.loadProviderFilesFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const nativeAssigneesQuery = useQuery({
    queryKey: ["org-members", organizationSlug, "create-job"],
    enabled: open && !isProviderProject,
    queryFn: async () => {
      try {
        const body = await goSvcClient.member.list(organizationSlug);
        return body.members.filter((member) => member.status === "active");
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(createJobDialogMessages.loadMembersFailed)),
          { cause: error },
        );
      }
    },
  });

  // Teams a review step can go to, the first of them to claim it doing it.
  const reviewTeamsQuery = useQuery({
    queryKey: ["org-teams", organizationSlug, "create-job"],
    enabled: open && !isProviderProject,
    queryFn: async () => (await goSvcClient.team.list(organizationSlug)).teams,
  });

  const jobTemplatesQuery = useQuery({
    queryKey: jobTemplatesQueryKey(organizationSlug),
    enabled: open && !isProviderProject,
    queryFn: async ({ signal }) => {
      try {
        return (await goSvcClient.jobTemplate.list(organizationSlug, { signal })).jobTemplates;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(createJobDialogMessages.applyTemplateFailed)),
          { cause: error },
        );
      }
    },
  });
  const jobTemplates = useMemo(() => jobTemplatesQuery.data ?? [], [jobTemplatesQuery.data]);
  // Until someone picks, the project's default template is chosen.
  const selectedTemplateId = templateChoice
    ? templateChoice.id
    : defaultTemplateId(jobTemplates, defaultJobTemplateId);
  const selectedTemplate =
    jobTemplates.find((template) => template.id === selectedTemplateId) ?? null;
  const selectedTemplateKey = selectedTemplate
    ? `${selectedTemplate.id}:${selectedTemplate.revision}`
    : null;
  useEffect(() => {
    setAtApplyDrafts(initialAtApplyDrafts(selectedTemplate));
    setAtApplyErrors({});
    // Reset only when another template (or revision) is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplateKey]);

  const providerAssigneesQuery = useQuery({
    queryKey: ["tms-project-members", organizationSlug, projectId, "create-job"],
    enabled: open && Boolean(parsedProviderProject),
    queryFn: async () => {
      try {
        const body = await goSvcClient.tms.listProjectMembers<{
          externalUserId: string;
          username: string;
          displayName: string;
          role?: string | null;
        }>(organizationSlug, projectId);
        return body.members;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(createJobDialogMessages.loadProjectMembersFailed),
          ),
          { cause: error },
        );
      }
    },
  });

  const fileOptions = useMemo((): FileOption[] => {
    if (isProviderProject) {
      return (providerFilesQuery.data ?? [])
        .filter(
          (file) => file.provider?.resourceType === "file" && file.provider.externalResourceId,
        )
        .map((file) => ({
          id: file.provider!.externalResourceId,
          label: file.sourcePath || file.filename,
        }));
    }

    return (nativeFilesQuery.data ?? [])
      .filter((file) => Boolean(file.storedFileId))
      .flatMap((file) => {
        const fileFormat = inferSupportedTranslationFileFormat(file.sourcePath);
        if (!fileFormat || !file.storedFileId) {
          return [];
        }
        return [
          {
            id: file.storedFileId,
            label: file.sourcePath,
            storedFileId: file.storedFileId,
            fileFormat,
            inOpenJob: file.inOpenJob ?? OPEN_JOB_STATUSES.has(file.latestJob?.status ?? ""),
          },
        ];
      });
  }, [isProviderProject, nativeFilesQuery.data, providerFilesQuery.data]);

  const assigneeOptions = useMemo((): PeopleMenuChoice[] => {
    if (isProviderProject) {
      return (providerAssigneesQuery.data ?? []).map((member) => ({
        id: member.externalUserId,
        name: member.displayName || member.username,
        userId: member.externalUserId,
        description: member.role ? `${member.username} · ${member.role}` : member.username,
      }));
    }

    return (nativeAssigneesQuery.data ?? []).map((member) => ({
      id: member.workosUserId,
      name: member.displayName || member.email,
      description: member.email,
      note: <AvailabilityBadge periods={member.availability} />,
      userId: member.userId,
      avatarUrl: member.avatarUrl,
    }));
  }, [isProviderProject, nativeAssigneesQuery.data, providerAssigneesQuery.data]);

  const canUseHumanSteps = humanStepsAvailable({ isProviderProject, scope });
  const humanStepsTemplate = canUseHumanSteps ? selectedTemplate : null;
  const humanSteps = humanStepsMode(humanStepsTemplate);
  // A template takes whole files, so its steps can't follow a part of one.
  const canSplitByWords =
    !isProviderProject && humanSteps === "none" && selectedAssignees.length > 1;
  const splitByWords = canSplitByWords && form.splitByWords;

  // A review of whole files can also go to a team: the first of them to claim it does it.
  const reviewerOptions = useMemo((): JobReviewer[] => {
    if (scope !== "all" || splitByWords) {
      return assigneeOptions;
    }
    return [
      ...assigneeOptions,
      ...(reviewTeamsQuery.data ?? []).map((team) => ({
        id: `${REVIEW_TEAM_PREFIX}${team.id}`,
        name: intl.formatMessage(createJobDialogMessages.reviewTeamOption, { team: team.name }),
        isTeam: true,
        description: intl.formatMessage(createJobDialogMessages.reviewTeamOptionHint),
      })),
    ];
  }, [assigneeOptions, intl, reviewTeamsQuery.data, scope, splitByWords]);

  const filesQuery = isProviderProject ? providerFilesQuery : nativeFilesQuery;
  const assigneesLoading = isProviderProject
    ? providerAssigneesQuery.isLoading
    : nativeAssigneesQuery.isLoading;
  // Both queries throw with a localized message.
  const assigneesLoadError =
    (isProviderProject ? providerAssigneesQuery.error : nativeAssigneesQuery.error)?.message ??
    null;

  // Per-language file progress, for string counts and what is left to do in each file.
  const fileProgressQueries = useQueries({
    queries: selectedLocales.map((locale) => ({
      queryKey: [
        "project-file-progress",
        organizationSlug,
        projectId,
        locale,
        "create-job",
        branch,
      ],
      enabled: open && !isProviderProject,
      staleTime: 30_000,
      queryFn: async () =>
        (await goSvcClient.project.fileProgress(organizationSlug, projectId, locale, { branch }))
          .files,
    })),
  });
  const countsByPath = fileCountsFromProgress(fileProgressQueries.map((query) => query.data ?? []));

  const fileMeta = new Map<string, JobFileMeta>(
    fileOptions.map((file) => [
      file.id,
      {
        strings: isProviderProject ? null : scopedStringCount(countsByPath.get(file.label), scope),
        inOpenJob: Boolean(file.inOpenJob),
      },
    ]),
  );

  const selectedFiles = fileOptions.filter((file) => selectedFileIds.includes(file.id));
  const applyOnly = humanSteps === "apply_only";
  const titleRequired = !applyOnly;
  // A template's steps replace the single review step.
  const reviewStep =
    !isProviderProject && kind === "translation" && withReviewStep && humanSteps === "none";
  const stepAssigneeOptions = useJobTemplateAssigneeOptions(
    organizationSlug,
    open && Boolean(humanStepsTemplate),
  );
  const planGroups = isProviderProject
    ? []
    : planJobGroups({
        files: selectedFiles.filter(isPlanFile),
        assigneeIds: selectedAssignees,
        scope,
        countsByPath,
      });
  const humanStepFiles = selectedFiles.filter(isPlanFile);
  const plannedStringCounts = planGroups
    .flatMap((group) => group.files)
    .map((file) => scopedStringCount(countsByPath.get(file.label), scope));
  const plannedStrings = plannedStringCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const allCountsKnown = plannedStringCounts.every((count) => count !== null);
  const dialogJobCount =
    splitByWords && planGroups.length > 0
      ? plannedSplitJobCount({
          people: selectedAssignees.length,
          strings: allCountsKnown && scope === "all" ? plannedStrings : null,
          withReviewStep: reviewStep,
        })
      : plannedJobCount(planGroups, scope, reviewStep);
  const jobCount = totalPlannedJobCount({
    template: humanStepsTemplate,
    dialogJobCount,
    fileCount: humanStepFiles.length,
    localeCount: selectedLocales.length,
  });
  const nothingToDo =
    !isProviderProject && scope !== "all" && selectedFiles.length > 0 && planGroups.length === 0;

  const aiDisabledBy = useProjectAiDisabledBy({
    organizationSlug,
    projectId,
    enabled: open && !isProviderProject,
  });
  // Where AI is switched off, a translation is always for people.
  const { status: aiAccess } = useAiFeaturesAccess(aiDisabledBy);
  const agentAvailable =
    !isProviderProject && kind === "translation" && aiAccess !== "switched_off";
  const agentOnJob = agentAvailable && form.agentAssigned;

  const fileInputOf = (file: CreateJobPlanFile) => ({
    sourceFileId: file.storedFileId,
    fileFormat: file.fileFormat,
    sourceLocale,
    targetLocales: selectedLocales,
    ...(branch ? { branch } : {}),
  });
  const keysInputOf = (files: CreateJobPlanFile[]) => ({
    sourceLocale,
    targetLocales: selectedLocales,
    sourceFileIds: files.map((file) => file.storedFileId),
    ...(branch ? { branch } : {}),
  });
  // AI translation leaves approved-pending text alone unless asked to replace it.
  const agentKeysInputOf = (
    files: CreateJobPlanFile[],
    needing: (typeof scopeNeeding)[keyof typeof scopeNeeding],
  ) => ({
    ...keysInputOf(files),
    needing,
    ...(kind === "translation" && needing === "approval" ? { overwriteUnapproved: true } : {}),
  });
  const estimateJobs: JobCostEstimateJob[] =
    selectedLocales.length === 0
      ? []
      : planGroups.flatMap((group): JobCostEstimateJob[] =>
          scope === "all"
            ? group.files.map((file) => ({ type: "file", fileInput: fileInputOf(file) }))
            : [{ type: "keys", keysInput: agentKeysInputOf(group.files, scopeNeeding[scope]) }],
        );

  const reviewer = reviewStep ? reviewerId : null;
  const reviewerIsTeam = Boolean(reviewer?.startsWith(REVIEW_TEAM_PREFIX));
  // Nothing is made until this is right, so no translation is left without its review. Only people
  // given a file translate: an assignee left without one may still proofread.
  const reviewerTranslates =
    reviewer !== null &&
    !reviewerIsTeam &&
    !agentOnJob &&
    (splitByWords
      ? selectedAssignees.includes(reviewer)
      : planGroups.some((group) => group.assigneeId === reviewer));

  const failure = useFailureNotice();
  const createRun = useBulkRun<"upload" | "create" | "attach">();
  const sendingFiles = useFileProgress<File>();
  const addReferenceFiles = useAddReferenceFiles(organizationSlug, projectId);
  /** From a toast, because the dialog is closed by then. */
  const addLeftOutFiles = async (files: File[], jobIds: string[]) => {
    const result = await addReferenceFiles.add(files, jobIds);
    if (result.failed.length === 0) {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The dialog is closed by then.
      toast.success(
        intl.formatMessage(jobReferenceFilesMessages.added, { count: result.succeeded.length }),
      );
      return;
    }
    toast.error(referenceFilesProblem(intl, result), {
      duration: PARTIAL_CREATE_TOAST_MS,
      action: {
        label: intl.formatMessage(operationProgressMessages.retryFailed),
        onClick: () => void addLeftOutFiles(result.failed, jobIds),
      },
    });
  };
  /** What was left when people pressed Stop, in the footer of the dialog that is still open. */
  const [stoppedNote, setStoppedNote] = useState<string | null>(null);
  type CreateResult = {
    count: number;
    jobIds: string[];
    /** Strings left out of the jobs because an open task already has them. */
    skippedStrings?: number;
    /** Set when some jobs were not made, after a failure or a stop. */
    unfinished?: {
      total: number;
      filesWithJob: ReadonlySet<string>;
      filesLeft: number;
      /** Null when the person stopped and nothing failed. */
      errorMessage: string | null;
    };
  };
  /** The jobs exist by then, so a failure offers to try again and doesn't stop anything. */
  const saveFieldValues = async (jobIds: string[], values: CustomFieldValues) => {
    try {
      await setFieldValues(jobIds, values);
    } catch (error) {
      const title = intl.formatMessage(createJobDialogMessages.fieldsNotSaved);
      toast.warning(title, {
        description: error instanceof Error && error.message ? error.message : undefined,
        duration: PARTIAL_CREATE_TOAST_MS,
        action: {
          label: intl.formatMessage(operationProgressMessages.retryFailed),
          onClick: () => void saveFieldValues(jobIds, values),
        },
      });
    }
  };
  /** Makes the jobs. What the button does around it is in `createJob`. */
  async function createJobs(): Promise<CreateResult> {
    if (titleRequired && !title.trim()) {
      throw new Error(intl.formatMessage(createJobDialogMessages.titleRequired));
    }
    if (selectedLocales.length === 0) {
      throw new Error(intl.formatMessage(createJobDialogMessages.localesRequired));
    }
    if (selectedFileIds.length === 0) {
      throw new Error(intl.formatMessage(createJobDialogMessages.filesRequired));
    }

    if (parsedProviderProject) {
      const body = await goSvcClient.tms
        .createProjectJobs<unknown>(organizationSlug, projectId, {
          title: title.trim(),
          targetLocales: selectedLocales,
          fileIds: selectedFileIds,
          kind,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(selectedAssignees.length > 0 ? { assigneeExternalUserIds: selectedAssignees } : {}),
        })
        .catch((error: unknown) => {
          const message = goSvcErrorMessage(
            error,
            intl.formatMessage(createJobDialogMessages.createCrowdinFailed),
          );
          const createdCount = partialCreateCount(error);
          throw createdCount > 0
            ? new PartialCreateJobsError(message, createdCount)
            : new Error(message, { cause: error });
        });
      const jobIds = body.jobs.flatMap((job) => {
        const id = (job as { id?: unknown } | null)?.id;
        return typeof id === "string" ? [id] : [];
      });
      return { count: body.jobs.length, jobIds };
    }

    const createdIds: string[] = [];
    const trimmedDescription = description.trim();

    const overrides = humanStepsTemplate ? stepOverrides(humanStepsTemplate, atApplyDrafts) : null;
    if (overrides && !overrides.ok) {
      setAtApplyErrors(overrides.errors);
      throw new Error(intl.formatMessage(createJobDialogMessages.humanStepsIncomplete));
    }

    /** Applies the template; its jobs count as created once the apply succeeds. */
    async function applyTemplate(
      template: JobTemplateRecord,
      json: JobTemplateApplyBody,
      idempotencyKey: string,
    ) {
      let application: JobTemplateApplication;
      try {
        ({ application } = await goSvcClient.jobTemplate.apply(
          organizationSlug,
          template.id,
          json,
          { idempotencyKey },
        ));
      } catch (error) {
        throw goSvcTaskCreateError(
          intl,
          error,
          intl.formatMessage(createJobDialogMessages.applyTemplateFailed),
        );
      }
      for (const chain of application.chains) {
        for (const job of chain.jobs) {
          if (!createdIds.includes(job.id)) createdIds.push(job.id);
        }
      }
    }

    if (humanStepsTemplate && overrides?.ok && applyOnly) {
      // The template's AI job per file takes the place of the dialog's own job.
      if (humanStepFiles.length === 0) {
        throw new Error(intl.formatMessage(createJobDialogMessages.noSupportedFiles));
      }
      await applyTemplate(
        humanStepsTemplate,
        buildApplyBody({
          template: humanStepsTemplate,
          projectId,
          sourceFileIds: humanStepFiles.map((file) => file.storedFileId),
          sourceLocale,
          targetLocales: selectedLocales,
          branch,
          steps: overrides.steps,
          dueAt,
        }),
        `create-job:${submissionKey}`,
      );
      return { count: createdIds.length, jobIds: createdIds };
    }
    const sharedFields = {
      title: title.trim(),
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      ...(dueAt ? { dueAt } : {}),
    };
    if (splitByWords) {
      const splitFiles = planGroups.flatMap((group) => group.files);
      if (splitFiles.length === 0) {
        throw new Error(intl.formatMessage(createJobDialogMessages.noSupportedFiles));
      }
      const userIds = new Map(
        (nativeAssigneesQuery.data ?? []).map((member) => [member.workosUserId, member.userId]),
      );
      const reviewerUserId = reviewer ? userIds.get(reviewer) : undefined;
      const created = await goSvcClient.job
        .createSplit(organizationSlug, projectId, {
          ...sharedFields,
          kind,
          fileIds: splitFiles.map((file) => file.storedFileId),
          targetLocales: selectedLocales,
          scope,
          assigneeUserIds: selectedAssignees.flatMap((id) => userIds.get(id) ?? []),
          reviewStep,
          ...(reviewerUserId ? { reviewerUserId } : {}),
          ...(branch ? { branch } : {}),
        })
        .catch((error: unknown) => {
          throw goSvcTaskCreateError(
            intl,
            error,
            intl.formatMessage(createJobDialogMessages.createFailedFallback),
          );
        });
      return {
        count: created.jobs.length,
        jobIds: created.jobs.map((job) => job.id),
        skippedStrings: created.skippedStringCount,
      };
    }
    // A team takes only a review of whole files; with chosen strings it is left unassigned.
    const reviewTeamId =
      reviewerIsTeam && scope === "all" ? reviewer!.slice(REVIEW_TEAM_PREFIX.length) : null;
    const reviewFields = {
      ...sharedFields,
      kind: "proofread" as const,
      ...(reviewTeamId
        ? {
            assignees: [{ kind: "team" as const, teamId: reviewTeamId }],
            assignment: { mode: "claim" as const },
            differentReviewer: true,
          }
        : reviewer && !reviewerIsTeam
          ? // The server refuses it too, should the translation's owner change meanwhile.
            { ownerWorkosUserId: reviewer, differentReviewer: true }
          : {}),
    };

    async function postJob(
      json: Parameters<
        (typeof apiClient.api.orgs)[":organizationSlug"]["projects"][":projectId"]["jobs"]["$post"]
      >[0]["json"],
    ) {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].jobs.$post({
        param: { organizationSlug, projectId },
        json,
      });
      if (!response.ok) {
        throw await readTaskCreateError(
          intl,
          response,
          intl.formatMessage(createJobDialogMessages.createFailedFallback),
        );
      }
      const body = (await response.json()) as {
        job: { id: string };
        skippedStringCount?: number;
      };
      createdIds.push(body.job.id);
      return { jobId: body.job.id, skippedStrings: body.skippedStringCount ?? 0 };
    }

    // A file with its main job leaves the selection, even if its review step failed, so creating
    // the rest never makes that job twice.
    const filesWithJob = new Set<string>();
    let skippedStrings = 0;
    const units = planGroups.flatMap((group) =>
      scope === "all"
        ? group.files.map((file) => ({ assigneeId: group.assigneeId, files: [file] }))
        : [{ assigneeId: group.assigneeId, files: group.files }],
    );
    if (units.length === 0) {
      throw new Error(intl.formatMessage(createJobDialogMessages.noSupportedFiles));
    }

    async function createFileJobs(file: CreateJobPlanFile, owner: { ownerWorkosUserId?: string }) {
      const fileInput = fileInputOf(file);
      const { jobId } = await postJob({
        type: "file",
        ...sharedFields,
        kind,
        ...(kind === "translation"
          ? {
              assignToAgent: agentOnJob,
              ...(agentOnJob && model ? { model } : {}),
              ...jobModel.estimate,
            }
          : {}),
        ...owner,
        fileInput,
      });
      filesWithJob.add(file.id);
      if (reviewStep) {
        await postJob({ type: "file", ...reviewFields, afterJobId: jobId, fileInput });
      }
      if (humanStepsTemplate && overrides?.ok) {
        // The template's chains for this file wait for the job just made.
        await applyTemplate(
          humanStepsTemplate,
          buildApplyBody({
            template: humanStepsTemplate,
            projectId,
            sourceFileIds: [file.storedFileId],
            sourceLocale,
            targetLocales: selectedLocales,
            branch,
            steps: overrides.steps,
            dueAt,
            after: jobId,
          }),
          `create-job:${submissionKey}:${jobId}`,
        );
      }
    }

    async function createKeyJobs(
      files: CreateJobPlanFile[],
      needing: (typeof scopeNeeding)[keyof typeof scopeNeeding],
      owner: { ownerWorkosUserId?: string },
    ) {
      const { jobId, skippedStrings: skipped } = await postJob({
        type: "keys",
        ...sharedFields,
        kind,
        ...(kind === "translation"
          ? {
              assignToAgent: agentOnJob,
              ...(agentOnJob && model ? { model } : {}),
              ...jobModel.estimate,
            }
          : {}),
        ...owner,
        keysInput: agentKeysInputOf(files, needing),
      });
      skippedStrings += skipped;
      for (const file of files) filesWithJob.add(file.id);
      if (reviewStep) {
        // Everything the translation step takes is not approved yet, so this matches it. The server
        // leaves out what another open task is still translating.
        await postJob({
          type: "keys",
          ...reviewFields,
          afterJobId: jobId,
          keysInput: { ...keysInputOf(files), needing: "approval" },
        });
      }
    }

    const run = await createRun.run("create", {
      items: units,
      run: async ([{ assigneeId, files }]) => {
        const owner = assigneeId ? { ownerWorkosUserId: assigneeId } : {};
        if (scope === "all") await createFileJobs(files[0], owner);
        else await createKeyJobs(files, scopeNeeding[scope], owner);
      },
    });
    if (createdIds.length === 0) {
      throw run.firstError instanceof Error
        ? run.firstError
        : new Error(intl.formatMessage(createJobDialogMessages.createFailedFallback));
    }

    if (run.failed.length + run.skipped.length === 0) {
      return { count: createdIds.length, jobIds: createdIds, skippedStrings };
    }
    return {
      count: createdIds.length,
      jobIds: createdIds,
      skippedStrings,
      unfinished: {
        total: jobCount,
        filesWithJob,
        filesLeft: units.flatMap((unit) => unit.files).filter((file) => !filesWithJob.has(file.id))
          .length,
        errorMessage:
          run.failed.length === 0
            ? null
            : run.firstError instanceof Error
              ? run.firstError.message
              : intl.formatMessage(createJobDialogMessages.createFailedFallback),
      },
    };
  }

  const createJob = useMutation({
    onMutate: () => {
      failure.clear();
      setStoppedNote(null);
      sendingFiles.clear();
    },
    mutationFn: async (): Promise<CreateResult & { notAttached: File[] }> => {
      // Sent first, so that a file that can't be uploaded leaves no job without it.
      const uploads = new Map<File, string>();
      if (!isProviderProject && referenceFiles.length > 0) {
        const sent = await createRun.run("upload", {
          items: referenceFiles,
          run: async ([file]) => {
            uploads.set(
              file,
              await sendingFiles.track(file, (onSent) =>
                uploadJobReferenceFile(goSvcClient, intl, {
                  organizationSlug,
                  projectId,
                  file,
                  onSent,
                }),
              ),
            );
          },
        });
        if (sent.failed.length > 0) throw sent.firstError;
        if (sent.skipped.length > 0) throw new UploadStoppedError();
      }
      const result = await createJobs();
      const { jobIds } = result;
      const fieldValues = Object.fromEntries(
        Object.entries(valuesFromDraft(jobFields, fieldDraft, intl)).filter(
          ([, value]) => !isEmptyValue(value),
        ),
      );
      if (jobIds.length > 0 && Object.keys(fieldValues).length > 0) {
        await saveFieldValues(jobIds, fieldValues);
      }
      if (uploads.size === 0 || jobIds.length === 0) return { ...result, notAttached: [] };
      const attached = await createRun.run("attach", {
        items: [...uploads],
        run: ([[, uploadId]]) =>
          goSvcClient.job.addReferenceFile(organizationSlug, projectId, { uploadId, jobIds }),
      });
      return {
        ...result,
        notAttached: [...attached.failed, ...attached.skipped].map(([file]) => file),
      };
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["project-overview-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
      ]);
      onCreated?.(result.jobIds);
      if (result.skippedStrings) {
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The dialog is closed by then.
        toast.info(
          intl.formatMessage(createJobDialogMessages.skippedStrings, {
            count: result.skippedStrings,
          }),
        );
      }
      if (result.notAttached.length > 0) {
        toast.warning(
          intl.formatMessage(jobReferenceFilesMessages.notAttached, {
            count: result.notAttached.length,
            name: result.notAttached[0]!.name,
          }),
          {
            duration: PARTIAL_CREATE_TOAST_MS,
            action: {
              label: intl.formatMessage(operationProgressMessages.retryFailed),
              onClick: () => void addLeftOutFiles(result.notAttached, result.jobIds),
            },
          },
        );
      }
      if (result.unfinished) {
        const { total, filesWithJob, filesLeft, errorMessage } = result.unfinished;
        if (errorMessage === null) {
          const stopped = intl.formatMessage(createJobDialogMessages.createStopped, {
            createdCount: result.count,
            totalCount: total,
            filesLeft,
          });
          // oxlint-disable-next-line hyperlocalise/no-success-toast -- The dialog is closed by then.
          if (filesLeft === 0) toast.info(stopped);
          else setStoppedNote(stopped);
        } else {
          const title = intl.formatMessage(createJobDialogMessages.unfinishedTitle, {
            createdCount: result.count,
            totalCount: total,
          });
          const reason = intl.formatMessage(createJobDialogMessages.unfinishedReason, {
            errorMessage,
            filesLeft,
          });
          // With no file left the dialog closes, so the page has to say it.
          if (filesLeft === 0) {
            toast.warning(title, { description: reason, duration: PARTIAL_CREATE_TOAST_MS });
          } else {
            failure.show(title, reason);
          }
        }
        // The files still without a job stay picked, so Create job makes only theirs.
        setForm((current) => ({
          ...current,
          fileIds: current.fileIds.filter((id) => !filesWithJob.has(id)),
        }));
        if (filesLeft === 0) onOpenChange(false);
        return;
      }
      onOpenChange(false);
    },
    onError: async (error) => {
      if (error instanceof UploadStoppedError) {
        setStoppedNote(intl.formatMessage(jobReferenceFilesMessages.uploadStopped));
        return;
      }
      if (error instanceof PartialCreateJobsError && error.createdCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
          queryClient.invalidateQueries({
            queryKey: ["project-overview-jobs", organizationSlug, projectId],
          }),
          queryClient.invalidateQueries({
            queryKey: ["project-files", organizationSlug, projectId],
          }),
        ]);
        failure.show(
          intl.formatMessage(createJobDialogMessages.partialCreateWarning, {
            count: error.createdCount,
          }),
          error,
        );
        return;
      }
      failure.show(
        intl.formatMessage(
          isProviderProject
            ? createJobDialogMessages.createCrowdinFailed
            : createJobDialogMessages.createFailedFallback,
        ),
        error,
      );
    },
  });

  // One request makes every job here, so there is no count to show and nothing to stop.
  const sendingReferenceFiles = createRun.action === "upload" || createRun.action === "attach";
  const isSingleRequest =
    !sendingReferenceFiles && (isProviderProject || applyOnly || splitByWords);
  const createProgress = createRun.progress;

  const jobModel = useJobModel({
    organizationSlug,
    projectId,
    enabled: open && agentOnJob && !applyOnly,
    jobs: estimateJobs,
    value: model,
    onChange: setModel,
    disabled: createJob.isPending,
  });

  const newJobProgress = (): NewJobProgress | null => {
    if (!createJob.isPending) return null;
    if (isSingleRequest) return { making: "jobs" };
    const total = createProgress?.total ?? 0;
    if (!sendingReferenceFiles && total <= 1) return null;
    return {
      making: sendingReferenceFiles
        ? "reference_files"
        : scope === "all"
          ? "jobs_by_file"
          : "jobs_by_assignee",
      counts: createProgress ?? undefined,
      onStop: total > 1 ? createRun.stop : undefined,
      isStopping: createRun.isStopping,
    };
  };

  return (
    <NewJobDialog
      open={open}
      onOpenChange={(next) => {
        failure.clear();
        setStoppedNote(null);
        onOpenChange(next);
      }}
      form={form}
      onFormChange={(change) => {
        if (change.fileIds) setStoppedNote(null);
        setForm((current) => ({ ...current, ...change }));
      }}
      forConnectedTms={isProviderProject}
      sourceLocale={sourceLocale}
      targetLocales={targetLocales}
      descriptionMaxLength={descriptionMaxLength}
      images={organizationImages({ organizationSlug, projectId })}
      files={{
        options: fileOptions,
        meta: fileMeta,
        isLoading: filesQuery.isLoading,
        loadError: loadingError<Error>(filesQuery)?.message,
        onRetry: () => void filesQuery.refetch(),
      }}
      people={{
        options: assigneeOptions,
        reviewers: reviewerOptions,
        isLoading: assigneesLoading,
        loadError: assigneesLoadError,
      }}
      agentAvailable={agentAvailable}
      canSplitByWords={canSplitByWords}
      customFields={
        jobFields.length > 0 ? (
          <FieldRows
            fields={jobFields}
            draft={fieldDraft}
            tried={fieldsTried}
            disabled={createJob.isPending}
            onChange={setFieldEdits}
          />
        ) : null
      }
      templateProperty={
        canUseHumanSteps ? (
          <JobTemplateProperty
            templates={jobTemplates}
            isLoading={jobTemplatesQuery.isLoading}
            loadFailed={jobTemplatesQuery.isError}
            selectedTemplate={humanStepsTemplate}
            onSelectTemplate={(id) => setTemplateChoice({ id })}
            disabled={createJob.isPending}
          />
        ) : null
      }
      templateSteps={
        humanStepsTemplate ? (
          <WorkspaceJobTemplateSteps
            organizationSlug={organizationSlug}
            projectId={projectId}
            selectedTemplate={humanStepsTemplate}
            chosenByPerson={templateChoice !== null}
            drafts={atApplyDrafts}
            onDraftsChange={(drafts) => {
              setAtApplyDrafts(drafts);
              setAtApplyErrors({});
            }}
            draftErrors={atApplyErrors}
            assigneeOptions={stepAssigneeOptions}
            sourceFileIds={humanStepFiles.map((file) => file.storedFileId)}
            sourceLocale={sourceLocale}
            targetLocales={selectedLocales}
            branch={branch}
            dueAt={dueAt}
            disabled={createJob.isPending}
          />
        ) : null
      }
      withTemplate={humanSteps !== "none"}
      madeByTemplate={applyOnly}
      model={jobModel}
      plan={{
        jobs: jobCount,
        strings: plannedStrings,
        allCountsKnown,
        nothingToDo,
        reviewerTranslates,
      }}
      sendingReferenceFiles={sendingFiles.progress}
      pending={createJob.isPending}
      progress={newJobProgress()}
      stoppedNote={stoppedNote}
      failure={failure.notice}
      onSubmit={() => {
        setFieldsTried((count) => count + 1);
        if (draftIsReady(jobFields, fieldDraft, intl)) createJob.mutate();
      }}
    />
  );
}
