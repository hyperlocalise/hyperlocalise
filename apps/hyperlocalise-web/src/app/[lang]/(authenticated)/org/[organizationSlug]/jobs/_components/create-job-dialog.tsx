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
import type { MachineTranslationEstimateJob } from "@/components/model-picker/machine-translation-estimate";
import { JobModelField } from "@/components/model-picker/job-model-field";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { isComposing } from "@ui-sdk/core";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, type IntlShape, useIntl } from "react-intl";
import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
  CalendarBlankIcon,
  FunnelSimpleIcon,
  type Icon,
  ListChecksIcon,
  PlusIcon,
  ScissorsIcon,
  TranslateIcon,
  UserIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { useJobTemplateAssigneeOptions } from "@/components/job-templates/job-template-assignment-fields";
import { MarkdownEditor } from "@/packages/editing-markdown/markdown-editor";
import { organizationImages } from "@/lib/files/organization-images";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { DatePickerButton } from "@/components/ui/date-input";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import {
  JOB_DESCRIPTION_MAX_LENGTH,
  PROVIDER_JOB_DESCRIPTION_MAX_LENGTH,
} from "@/lib/projects/jobs/job-description-limits";
import { OperationProgress } from "@/components/ui/operation-progress";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { JobTemplateApplication } from "@/lib/go-svc/go-svc-job-template-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { taskCreateErrorMessage } from "@/lib/projects/jobs/task-overlap-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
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
import { cn } from "@/lib/primitives/cn";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { jobReferenceFilesMessages } from "../../projects/[projectId]/jobs/[jobId]/_components/job-reference-files.messages";
import { uploadJobReferenceFile } from "../../projects/[projectId]/jobs/[jobId]/_components/job-reference-files-upload";
import { useAddReferenceFiles } from "../../projects/[projectId]/jobs/[jobId]/_components/use-add-reference-files";
import { createJobDialogMessages } from "./create-job-dialog.messages";
import { CreateJobFileTree, type CreateJobFileTreeMeta } from "./create-job-file-tree";
import {
  buildApplyBody,
  defaultTemplateId,
  humanStepsAvailable,
  humanStepsMode,
  initialAtApplyDrafts,
  stepOverrides,
  totalPlannedJobCount,
} from "./create-job-human-steps";
import { CreateJobHumanStepsSection } from "./create-job-human-steps-section";
import { CreateJobReferenceFiles } from "./create-job-reference-files";
import {
  fileCountsFromProgress,
  OPEN_JOB_STATUSES,
  planCreateJobGroups,
  plannedJobCount,
  plannedSplitJobCount,
  scopedStringCount,
  type CreateJobPlanFile,
  type CreateJobStringScope,
} from "./create-job-plan";

/** Long enough to read the count and the reason. */
const PARTIAL_CREATE_TOAST_MS = 10_000;
/** Longer than this, about five lines, the context can fill the dialog. */
const EXPAND_DESCRIPTION_LENGTH = 400;

/** The TMS made some jobs before it failed. It doesn't say for which files. */
/** The person stopped while the reference files were uploading, so no job was made. */
class UploadStoppedError extends Error {}

class PartialCreateJobsError extends Error {
  readonly createdCount: number;

  constructor(message: string, createdCount: number) {
    super(message);
    this.name = "PartialCreateJobsError";
    this.createdCount = createdCount;
  }
}

type CreateJobDialogProps = {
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
  /** Called with the ids of the jobs created, when the response gave them. */
  onCreated?: (jobIds: readonly string[]) => void;
};

type AssigneeOption = {
  id: string;
  label: string;
  secondary?: string | null;
};

type FileOption = {
  id: string;
  label: string;
  storedFileId?: string | null;
  fileFormat?: SupportedTranslationFileFormat | null;
  /** The file's latest job is still open. */
  inOpenJob?: boolean;
};

type PropertyPickerItem = {
  id: string;
  label: string;
  secondary?: string | null;
  searchValue?: string;
};

const KIND_ICON_CLASS_NAMES = {
  translation: "text-info",
  proofread: "text-category-2",
} as const;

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
/** The assignee picker's id for the agent. WorkOS user ids never take this form. */
const AGENT_ASSIGNEE_ID = "agent";

function toggleValue(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((entry) => entry !== value)
    : [...values, value].toSorted((a, b) => a.localeCompare(b));
}

function CreateJobPropertyPicker({
  icon: Icon,
  ariaLabel,
  triggerLabel,
  items,
  selectedIds,
  onToggle,
  onSelectAll,
  onClear,
  emptyLabel,
  searchPlaceholder,
  isLoading,
  loadError = null,
  disabled,
  multiple = true,
}: {
  icon: Icon;
  ariaLabel: string;
  triggerLabel: string;
  items: PropertyPickerItem[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll?: () => void;
  onClear?: () => void;
  emptyLabel: string;
  searchPlaceholder: string;
  isLoading?: boolean;
  /**
   * Why the items could not all be loaded. Shown even when some items are listed (a
   * translation always offers the agent), so a failed load never looks like an empty one.
   */
  loadError?: string | null;
  disabled?: boolean;
  multiple?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="quiet"
            disabled={disabled || isLoading}
            aria-label={`${ariaLabel}: ${triggerLabel}`}
            size="compact"
            weight="regular"
            width="shrink"
          />
        }
      >
        {isLoading ? <Spinner data-icon="inline-start" /> : <Icon data-icon="inline-start" />}
        <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
          {triggerLabel}
        </Text>
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" padding="0" sideOffset={6}>
        {loadError && items.length > 0 ? (
          <Box
            tagName="p"
            role="alert"
            border="bottom"
            paddingX="1.5u"
            paddingY="1u"
            textSize="xsmall"
            textTone="critical"
          >
            {loadError}
          </Box>
        ) : null}
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList aria-label={ariaLabel} aria-multiselectable={multiple ? true : undefined}>
            {multiple && items.length > 0 ? (
              <>
                <CommandGroup>
                  {onSelectAll ? (
                    <CommandItem
                      value="select-all"
                      onSelect={() => {
                        onSelectAll();
                      }}
                    >
                      <FormattedMessage {...createJobDialogMessages.selectAll} />
                    </CommandItem>
                  ) : null}
                  {onClear && selectedIds.length > 0 ? (
                    <CommandItem
                      value="clear-all"
                      onSelect={() => {
                        onClear();
                      }}
                    >
                      <FormattedMessage {...createJobDialogMessages.clear} />
                    </CommandItem>
                  ) : null}
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}
            {!multiple ? (
              <>
                <CommandGroup>
                  <CommandItem
                    value="unassigned"
                    checked={selectedIds.length === 0}
                    onSelect={() => {
                      onClear?.();
                      setOpen(false);
                    }}
                  >
                    <FormattedMessage {...createJobDialogMessages.unassigned} />
                  </CommandItem>
                </CommandGroup>
                <CommandSeparator />
              </>
            ) : null}
            <CommandGroup>
              <CommandItems
                items={items}
                search={(item) => ({
                  label: item.label,
                  keywords: [item.secondary, item.searchValue].filter((text) => text != null),
                })}
              >
                {(item) => {
                  const checked = selectedSet.has(item.id);
                  return (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      checked={checked}
                      onSelect={() => {
                        onToggle(item.id);
                        if (!multiple) {
                          setOpen(false);
                        }
                      }}
                    >
                      <Text
                        tagName="span"
                        minWidth="0"
                        flexSize="grow"
                        lineClamp={1}
                        size="inherit"
                      >
                        <Text tagName="span" display="block" lineClamp={1} size="inherit">
                          {item.label}
                        </Text>
                        {item.secondary ? (
                          <Text
                            tagName="span"
                            display="block"
                            lineClamp={1}
                            size="xsmall"
                            tone="subtle"
                          >
                            {item.secondary}
                          </Text>
                        ) : null}
                      </Text>
                    </CommandItem>
                  );
                }}
              </CommandItems>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            {isLoading ? (
              <FormattedMessage {...createJobDialogMessages.loading} />
            ) : (
              (loadError ?? emptyLabel)
            )}
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function CreateJobDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourceLocale,
  targetLocales,
  branch = null,
  defaultJobTemplateId,
  projectDueAt = null,
  onCreated,
}: CreateJobDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const parsedProviderProject = parseProviderProjectId(projectId);
  const isProviderProject = Boolean(parsedProviderProject);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const descriptionMaxLength = isProviderProject
    ? PROVIDER_JOB_DESCRIPTION_MAX_LENGTH
    : JOB_DESCRIPTION_MAX_LENGTH;
  const descriptionTooLong = description.trim().length > descriptionMaxLength;
  // A long context gets the whole dialog to itself while it is being written.
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const descriptionFieldRef = useRef<HTMLDivElement>(null);
  const toggleDescriptionExpanded = () => {
    setDescriptionExpanded((current) => !current);
    // The button that was pressed goes away, so the text takes the focus.
    requestAnimationFrame(() =>
      descriptionFieldRef.current?.querySelector<HTMLElement>("[contenteditable]")?.focus(),
    );
  };
  const [selectedLocales, setSelectedLocales] = useState<string[]>(targetLocales);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  // A translation is the agent's only when the agent is its assignee; otherwise people do it.
  const [model, setModel] = useState<ModelChoice | null>(null);
  const [agentAssigned, setAgentAssigned] = useState(true);
  const [kind, setKind] = useState<"translation" | "proofread">("translation");
  const [dueDate, setDueDate] = useState("");
  const timeZone = displayTimeZone(intl);
  const projectDueDay = projectDueAt ? calendarDay(projectDueAt, timeZone) : "";
  const startDueDate = projectDueDay >= calendarDay(new Date(), timeZone) ? projectDueDay : "";
  const dueAt = dueDate ? endOfCalendarDay(dueDate, timeZone) : undefined;
  const [scope, setScope] = useState<CreateJobStringScope>("all");
  const [withReviewStep, setWithReviewStep] = useState(false);
  const [withSplitByWords, setWithSplitByWords] = useState(false);
  const [reviewerIds, setReviewerIds] = useState<string[]>([]);
  // Human steps: a job template applied with the job, and who does its "choose when applying" steps.
  const [templateChoice, setTemplateChoice] = useState<{ id: string | null } | null>(null);
  const [atApplyDrafts, setAtApplyDrafts] = useState<ReturnType<typeof initialAtApplyDrafts>>({});
  const [atApplyErrors, setAtApplyErrors] = useState<
    Record<string, "person_required" | "audience_required">
  >({});
  // One key per opening, so a retried submit can't apply the same template twice.
  const [submissionKey, setSubmissionKey] = useState(newDraftKey);
  const [referenceFiles, setReferenceFiles] = useState<File[]>([]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setTitle("");
    setDescription("");
    setSelectedLocales(targetLocales);
    setSelectedFileIds([]);
    setSelectedAssignees([]);
    setAgentAssigned(true);
    setModel(null);
    setKind("translation");
    setDueDate(startDueDate);
    setScope("all");
    setWithReviewStep(false);
    setWithSplitByWords(false);
    setReviewerIds([]);
    setTemplateChoice(null);
    setAtApplyDrafts({});
    setAtApplyErrors({});
    setSubmissionKey(newDraftKey());
    setReferenceFiles([]);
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
          goSvcErrorMessage(error, intl.formatMessage(createJobDialogMessages.loadFilesFailed)),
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

  const assigneeOptions = useMemo((): AssigneeOption[] => {
    if (isProviderProject) {
      return (providerAssigneesQuery.data ?? []).map((member) => ({
        id: member.externalUserId,
        label: member.displayName || member.username,
        secondary: member.role ? `${member.username} · ${member.role}` : member.username,
      }));
    }

    return (nativeAssigneesQuery.data ?? []).map((member) => ({
      id: member.workosUserId,
      label: member.displayName,
      secondary: member.email,
    }));
  }, [isProviderProject, nativeAssigneesQuery.data, providerAssigneesQuery.data]);

  const canUseHumanSteps = humanStepsAvailable({ isProviderProject, scope });
  const humanStepsTemplate = canUseHumanSteps ? selectedTemplate : null;
  const humanSteps = humanStepsMode(humanStepsTemplate);
  // A template takes whole files, so its steps can't follow a part of one.
  const canSplitByWords =
    !isProviderProject && humanSteps === "none" && selectedAssignees.length > 1;
  const splitByWords = canSplitByWords && withSplitByWords;

  // A review of whole files can also go to a team: the first of them to claim it does it.
  const reviewerOptions = useMemo((): AssigneeOption[] => {
    if (scope !== "all" || splitByWords) {
      return assigneeOptions;
    }
    return [
      ...assigneeOptions,
      ...(reviewTeamsQuery.data ?? []).map((team) => ({
        id: `${REVIEW_TEAM_PREFIX}${team.id}`,
        label: intl.formatMessage(createJobDialogMessages.reviewTeamOption, { team: team.name }),
        secondary: intl.formatMessage(createJobDialogMessages.reviewTeamOptionHint),
      })),
    ];
  }, [assigneeOptions, intl, reviewTeamsQuery.data, scope, splitByWords]);

  const filesLoading = isProviderProject
    ? providerFilesQuery.isLoading
    : nativeFilesQuery.isLoading;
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

  const fileMeta = new Map<string, CreateJobFileTreeMeta>(
    fileOptions.map((file) => [
      file.id,
      {
        strings: isProviderProject ? null : scopedStringCount(countsByPath.get(file.label), scope),
        inOpenJob: Boolean(file.inOpenJob),
      },
    ]),
  );

  const selectedFiles = fileOptions.filter((file) => selectedFileIds.includes(file.id));
  const selectedOpenJobFileIds = selectedFiles
    .filter((file) => file.inOpenJob)
    .map((file) => file.id);
  const applyOnly = humanSteps === "apply_only";
  const titleRequired = !applyOnly;
  // A template's steps replace the single review step.
  const reviewStep =
    !isProviderProject && kind === "translation" && withReviewStep && humanSteps === "none";
  const assigneeOptionsQuery = useJobTemplateAssigneeOptions(
    organizationSlug,
    open && Boolean(humanStepsTemplate),
  );
  const planGroups = isProviderProject
    ? []
    : planCreateJobGroups({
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

  const kindItems = useMemo(
    () => [
      {
        value: "translation",
        label: intl.formatMessage(createJobDialogMessages.taskTypeTranslation),
      },
      {
        value: "proofread",
        label: intl.formatMessage(createJobDialogMessages.taskTypeProofread),
      },
    ],
    [intl],
  );

  const scopeItems = useMemo(
    () =>
      [
        {
          value: "all",
          label: intl.formatMessage(createJobDialogMessages.scopeAll),
          hint: intl.formatMessage(createJobDialogMessages.scopeAllHint),
        },
        {
          value: "untranslated",
          label: intl.formatMessage(createJobDialogMessages.scopeUntranslated),
          hint: intl.formatMessage(createJobDialogMessages.scopeFilteredHint),
        },
        {
          value: "unapproved",
          label: intl.formatMessage(createJobDialogMessages.scopeUnapproved),
          hint: intl.formatMessage(createJobDialogMessages.scopeFilteredHint),
        },
      ] satisfies Array<{ value: CreateJobStringScope; label: string; hint: string }>,
    [intl],
  );

  const localeItems = useMemo(
    () =>
      targetLocales.map((locale) => ({
        id: locale,
        label: formatLocaleDisplayName(intl, locale),
        secondary: locale,
        searchValue: formatLocaleOptionLabel(intl, locale),
      })),
    [intl, targetLocales],
  );

  const localeTriggerLabel = useMemo(() => {
    if (selectedLocales.length === 0) {
      return intl.formatMessage(createJobDialogMessages.localesPlaceholder);
    }
    if (targetLocales.length > 0 && selectedLocales.length === targetLocales.length) {
      return intl.formatMessage(createJobDialogMessages.allLocales);
    }
    if (selectedLocales.length === 1) {
      return formatLocaleDisplayName(intl, selectedLocales[0]);
    }
    return intl.formatMessage(createJobDialogMessages.localeCount, {
      count: selectedLocales.length,
    });
  }, [intl, selectedLocales, targetLocales.length]);

  const aiDisabledBy = useProjectAiDisabledBy({
    organizationSlug,
    projectId,
    enabled: open && !isProviderProject,
  });
  // Where AI is switched off, a translation is always for people.
  const { status: aiAccess } = useAiFeaturesAccess(aiDisabledBy);
  const agentAvailable =
    !isProviderProject && kind === "translation" && aiAccess !== "switched_off";
  const agentOnJob = agentAvailable && agentAssigned;
  const assigneePickerItems = useMemo(
    () => [
      ...(agentAvailable
        ? [
            {
              id: AGENT_ASSIGNEE_ID,
              label: intl.formatMessage(createJobDialogMessages.agentAssignee),
              secondary: intl.formatMessage(createJobDialogMessages.agentAssigneeHint),
            },
          ]
        : []),
      ...assigneeOptions.map((assignee) => ({
        id: assignee.id,
        label: assignee.label,
        secondary: assignee.secondary,
      })),
    ],
    [agentAvailable, assigneeOptions, intl],
  );

  const assigneeTriggerLabel = useMemo(() => {
    if (agentOnJob) {
      return intl.formatMessage(createJobDialogMessages.agentAssignee);
    }
    if (selectedAssignees.length === 0) {
      return intl.formatMessage(createJobDialogMessages.unassigned);
    }
    if (selectedAssignees.length === 1) {
      return (
        assigneeOptions.find((assignee) => assignee.id === selectedAssignees[0])?.label ??
        intl.formatMessage(createJobDialogMessages.assigneeCount, { count: 1 })
      );
    }
    return intl.formatMessage(createJobDialogMessages.assigneeCount, {
      count: selectedAssignees.length,
    });
  }, [agentOnJob, assigneeOptions, intl, selectedAssignees]);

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
  const estimateJobs: MachineTranslationEstimateJob[] =
    selectedLocales.length === 0
      ? []
      : planGroups.flatMap((group): MachineTranslationEstimateJob[] =>
          scope === "all"
            ? group.files.map((file) => ({ type: "file", fileInput: fileInputOf(file) }))
            : [{ type: "keys", keysInput: agentKeysInputOf(group.files, scopeNeeding[scope]) }],
        );

  const createRun = useBulkRun<"upload" | "create" | "attach">();
  const addReferenceFiles = useAddReferenceFiles(organizationSlug, projectId);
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
    const reviewer = reviewStep ? reviewerIds[0] : undefined;
    const reviewerIsTeam = Boolean(reviewer?.startsWith(REVIEW_TEAM_PREFIX));
    // Refused before anything is made, so no translation is left without its review. Only
    // people given a file translate: an assignee left without one may still proofread.
    if (
      reviewer &&
      !reviewerIsTeam &&
      !agentOnJob &&
      (splitByWords
        ? selectedAssignees.includes(reviewer)
        : planGroups.some((group) => group.assigneeId === reviewer))
    ) {
      throw new Error(intl.formatMessage(createJobDialogMessages.reviewerTranslates));
    }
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
            intl.formatMessage(createJobDialogMessages.createNativeFailed),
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
          intl.formatMessage(createJobDialogMessages.createNativeFailed),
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
          ? { assignToAgent: agentOnJob, ...(agentOnJob && model ? { model } : {}) }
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
          ? { assignToAgent: agentOnJob, ...(agentOnJob && model ? { model } : {}) }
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
        : new Error(intl.formatMessage(createJobDialogMessages.createNativeFailed));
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
              : intl.formatMessage(createJobDialogMessages.createNativeFailed),
      },
    };
  }

  const createJob = useMutation({
    mutationFn: async (): Promise<CreateResult & { notAttached: File[] }> => {
      // Sent first, so that a file that can't be uploaded leaves no job without it.
      const uploads = new Map<File, string>();
      if (!isProviderProject && referenceFiles.length > 0) {
        const sent = await createRun.run("upload", {
          items: referenceFiles,
          run: async ([file]) => {
            uploads.set(
              file,
              await uploadJobReferenceFile(goSvcClient, intl, {
                organizationSlug,
                projectId,
                file,
              }),
            );
          },
        });
        if (sent.failed.length > 0) throw sent.firstError;
        if (sent.skipped.length > 0) throw new UploadStoppedError();
      }
      const result = await createJobs();
      const { jobIds } = result;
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
              onClick: () => void addReferenceFiles.add(result.notAttached, result.jobIds),
            },
          },
        );
      }
      if (result.unfinished) {
        const { total, filesWithJob, filesLeft, errorMessage } = result.unfinished;
        const counts = { createdCount: result.count, totalCount: total, filesLeft };
        if (errorMessage === null) {
          toast.info(intl.formatMessage(createJobDialogMessages.createStopped, counts));
        } else {
          toast.warning(
            intl.formatMessage(createJobDialogMessages.partialCreateNative, {
              ...counts,
              errorMessage,
            }),
            { duration: PARTIAL_CREATE_TOAST_MS },
          );
        }
        // The files still without a job stay picked, so Create job makes only theirs.
        setSelectedFileIds((current) => current.filter((id) => !filesWithJob.has(id)));
        if (filesLeft === 0) onOpenChange(false);
        return;
      }
      toast.success(
        result.count === 1
          ? intl.formatMessage(createJobDialogMessages.createSuccessOne)
          : intl.formatMessage(createJobDialogMessages.createSuccessMany, { count: result.count }),
      );
      onOpenChange(false);
    },
    onError: async (error) => {
      if (error instanceof UploadStoppedError) {
        toast.info(intl.formatMessage(jobReferenceFilesMessages.uploadStopped));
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
        toast.warning(
          intl.formatMessage(createJobDialogMessages.partialCreateWarning, {
            count: error.createdCount,
          }),
        );
      }
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(createJobDialogMessages.createFailedFallback),
      );
    },
  });

  // One request makes every job here, so there is no count to show and nothing to stop.
  const sendingReferenceFiles = createRun.action === "upload" || createRun.action === "attach";
  const isSingleRequest =
    !sendingReferenceFiles && (isProviderProject || applyOnly || splitByWords);
  const createProgress = createRun.progress;

  const canSubmit =
    !createJob.isPending &&
    (!titleRequired || Boolean(title.trim())) &&
    selectedLocales.length > 0 &&
    selectedFileIds.length > 0 &&
    targetLocales.length > 0 &&
    !descriptionTooLong &&
    !nothingToDo;

  const footerHint = descriptionTooLong
    ? intl.formatMessage(createJobDialogMessages.descriptionTooLongHint, {
        max: descriptionMaxLength,
      })
    : descriptionExpanded
      ? null
      : titleRequired && !title.trim()
        ? intl.formatMessage(createJobDialogMessages.needTitleHint)
        : selectedFileIds.length === 0
          ? intl.formatMessage(createJobDialogMessages.needFilesHint)
          : selectedLocales.length === 0
            ? intl.formatMessage(createJobDialogMessages.needLocalesHint)
            : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    createJob.mutate();
  }

  function handleFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !isComposing(event)) {
      event.preventDefault();
      if (canSubmit) {
        createJob.mutate();
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Escape goes back to the job first, so a long text isn't lost.
        if (!next && descriptionExpanded) {
          toggleDescriptionExpanded();
          return;
        }
        if (next || !createJob.isPending) onOpenChange(next);
      }}
    >
      <DialogContent
        size={descriptionExpanded ? "3xl" : "xl"}
        height={descriptionExpanded ? "tall" : "auto"}
        scroll="body"
        padding="0"
        spacing="0"
      >
        <form
          onSubmit={submit}
          onKeyDown={handleFormKeyDown}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogHeader inset="compact">
            <DialogTitle variant="label">
              <FormattedMessage
                {...(descriptionExpanded
                  ? createJobDialogMessages.expandedTitle
                  : createJobDialogMessages.title)}
              />
            </DialogTitle>
            <DialogDescription visuallyHidden>
              <FormattedMessage {...createJobDialogMessages.description} />
            </DialogDescription>
          </DialogHeader>

          <ScrollArea overscroll="contain" height="fill">
            <Box
              display="flex"
              flexDirection="column"
              spacing="1.5u"
              paddingX="2u"
              paddingBottom="1.5u"
            >
              <Box display={descriptionExpanded ? "none" : "block"}>
                <Input
                  id="create-job-title"
                  name="title"
                  value={title}
                  onChange={(event) => setTitle(event.currentTarget.value)}
                  placeholder={intl.formatMessage(createJobDialogMessages.titlePlaceholder)}
                  aria-label={intl.formatMessage(createJobDialogMessages.titleLabel)}
                  required={titleRequired}
                  autoFocus
                  maxLength={256}
                  variant="title"
                />
              </Box>

              <Box display="flex" flexDirection="column" spacing="0.5u" ref={descriptionFieldRef}>
                <ScrollArea maxHeight={descriptionExpanded ? "none" : "medium"}>
                  <MarkdownEditor
                    value={description}
                    onChange={setDescription}
                    disabled={createJob.isPending}
                    placeholder={intl.formatMessage(createJobDialogMessages.descriptionPlaceholder)}
                    ariaLabel={intl.formatMessage(createJobDialogMessages.descriptionLabel)}
                    images={organizationImages({ organizationSlug, projectId })}
                    variant="minimal"
                  />
                </ScrollArea>
                {!descriptionExpanded && description.length > EXPAND_DESCRIPTION_LENGTH ? (
                  <Row spacing="0" alignX="end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={createJob.isPending}
                      onClick={toggleDescriptionExpanded}
                    >
                      <ArrowsOutSimpleIcon data-icon="inline-start" />
                      <FormattedMessage {...createJobDialogMessages.expandDescription} />
                    </Button>
                  </Row>
                ) : null}
              </Box>

              <Box
                display={descriptionExpanded ? "none" : "flex"}
                flexDirection="column"
                spacing="1.5u"
              >
                <CreateJobFileTree
                  files={fileOptions}
                  selectedIds={selectedFileIds}
                  onSelectedIdsChange={setSelectedFileIds}
                  isLoading={filesLoading}
                  disabled={createJob.isPending}
                  fileMeta={fileMeta}
                />

                {selectedOpenJobFileIds.length > 0 ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-md border border-warning-border bg-warning-muted px-2.5 py-1.5 text-xs text-warning"
                  >
                    <WarningIcon className="size-3.5 shrink-0" weight="fill" />
                    <Column tagName="span" alignY="center">
                      {intl.formatMessage(createJobDialogMessages.openJobsWarning, {
                        count: selectedOpenJobFileIds.length,
                      })}
                    </Column>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      tone="warning"
                      disabled={createJob.isPending}
                      onClick={() =>
                        setSelectedFileIds((current) =>
                          current.filter((id) => !selectedOpenJobFileIds.includes(id)),
                        )
                      }
                    >
                      {intl.formatMessage(createJobDialogMessages.leaveOutOpenJobFiles)}
                    </Button>
                  </div>
                ) : null}

                {!isProviderProject ? (
                  <CreateJobReferenceFiles
                    files={referenceFiles}
                    onFilesChange={setReferenceFiles}
                    disabled={createJob.isPending}
                  />
                ) : null}

                <Box
                  display="flex"
                  flexWrap="wrap"
                  alignY="center"
                  spacing="0.25u"
                  paddingTop="0.5u"
                >
                  <Select
                    value={kind}
                    items={kindItems}
                    onValueChange={(value) => {
                      if (value === "translation" || value === "proofread") {
                        setKind(value);
                      }
                    }}
                    disabled={createJob.isPending}
                  >
                    <SelectTrigger
                      aria-label={intl.formatMessage(createJobDialogMessages.taskTypeLabel)}
                      showIcon={false}
                      variant="ghost"
                      size="compact"
                      tone="subtle"
                    >
                      <Row tagName="span" spacing="1u" alignY="center" width="auto">
                        {createElement(kind === "proofread" ? ListChecksIcon : TranslateIcon, {
                          className: cn("size-3.5", KIND_ICON_CLASS_NAMES[kind]),
                        })}
                        {intl.formatMessage(
                          kind === "proofread"
                            ? createJobDialogMessages.taskTypeProofread
                            : createJobDialogMessages.taskTypeTranslation,
                        )}
                      </Row>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {kindItems.map((item) => (
                          <SelectItem key={item.value} value={item.value} label={item.label}>
                            <Row tagName="span" spacing="1u" alignY="center" width="auto">
                              {createElement(
                                item.value === "proofread" ? ListChecksIcon : TranslateIcon,
                                {},
                              )}
                              {item.label}
                            </Row>
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>

                  {!isProviderProject ? (
                    <Select
                      value={scope}
                      items={scopeItems}
                      onValueChange={(value) => {
                        if (value === "all" || value === "untranslated" || value === "unapproved") {
                          setScope(value);
                        }
                      }}
                      disabled={createJob.isPending}
                    >
                      <SelectTrigger
                        aria-label={intl.formatMessage(createJobDialogMessages.scopeLabel)}
                        showIcon={false}
                        variant="ghost"
                        size="compact"
                        tone={scope === "all" ? "subtle" : "default"}
                      >
                        <Row tagName="span" spacing="1u" alignY="center" width="auto">
                          <FunnelSimpleIcon className="size-3.5" />
                          {scopeItems.find((item) => item.value === scope)?.label}
                        </Row>
                      </SelectTrigger>
                      <SelectContent width="content">
                        <SelectGroup>
                          {scopeItems.map((item) => (
                            <SelectItem
                              key={item.value}
                              value={item.value}
                              label={item.label}
                              description={item.hint}
                            >
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  ) : null}

                  <CreateJobPropertyPicker
                    icon={TranslateIcon}
                    ariaLabel={intl.formatMessage(createJobDialogMessages.targetLocalesLabel)}
                    triggerLabel={localeTriggerLabel}
                    items={localeItems}
                    selectedIds={selectedLocales}
                    onToggle={(locale) =>
                      setSelectedLocales((current) => toggleValue(current, locale))
                    }
                    onSelectAll={() => setSelectedLocales(targetLocales)}
                    onClear={() => setSelectedLocales([])}
                    emptyLabel={intl.formatMessage(
                      targetLocales.length === 0
                        ? createJobDialogMessages.noTargetLocalesConfigured
                        : createJobDialogMessages.noLocalesAvailable,
                    )}
                    searchPlaceholder={intl.formatMessage(createJobDialogMessages.searchLocales)}
                    disabled={createJob.isPending}
                  />

                  <CreateJobPropertyPicker
                    icon={UserIcon}
                    ariaLabel={intl.formatMessage(createJobDialogMessages.assigneesLabel)}
                    triggerLabel={assigneeTriggerLabel}
                    items={assigneePickerItems}
                    selectedIds={agentOnJob ? [AGENT_ASSIGNEE_ID] : selectedAssignees}
                    onToggle={(assigneeId) => {
                      // The agent or people do a translation, never both.
                      if (assigneeId === AGENT_ASSIGNEE_ID) {
                        setAgentAssigned(!agentOnJob);
                        setSelectedAssignees([]);
                        return;
                      }
                      setAgentAssigned(false);
                      setSelectedAssignees((current) => toggleValue(current, assigneeId));
                    }}
                    onSelectAll={() => {
                      setAgentAssigned(false);
                      setSelectedAssignees(assigneeOptions.map((assignee) => assignee.id));
                    }}
                    onClear={() => {
                      setAgentAssigned(false);
                      setSelectedAssignees([]);
                    }}
                    emptyLabel={intl.formatMessage(
                      isProviderProject
                        ? createJobDialogMessages.noCrowdinMembers
                        : createJobDialogMessages.noOrgMembers,
                    )}
                    searchPlaceholder={intl.formatMessage(createJobDialogMessages.searchAssignees)}
                    isLoading={assigneesLoading}
                    loadError={assigneesLoadError}
                    disabled={createJob.isPending}
                  />

                  {!isProviderProject ? (
                    <DatePickerButton
                      label={intl.formatMessage(createJobDialogMessages.dueDateLabel)}
                      value={dueDate}
                      min={calendarDay(new Date(), timeZone)}
                      disabled={createJob.isPending}
                      onValueChange={setDueDate}
                      trigger={
                        <Button
                          type="button"
                          variant="quiet"
                          size="compact"
                          weight="regular"
                          tone={dueDate ? "content" : undefined}
                        />
                      }
                    >
                      <CalendarBlankIcon data-icon="inline-start" />
                      {dueAt
                        ? intl.formatMessage(createJobDialogMessages.dueDateValue, {
                            date: intl.formatDate(dueAt, { month: "short", day: "numeric" }),
                          })
                        : intl.formatMessage(createJobDialogMessages.noDueDate)}
                    </DatePickerButton>
                  ) : null}

                  {canSplitByWords ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="quiet"
                            aria-pressed={splitByWords}
                            disabled={createJob.isPending}
                            size="compact"
                            weight="regular"
                            data-active={splitByWords ? "" : undefined}
                            onClick={() => setWithSplitByWords((current) => !current)}
                          />
                        }
                      >
                        <ScissorsIcon data-icon="inline-start" />
                        {intl.formatMessage(createJobDialogMessages.splitByWordsLabel)}
                      </TooltipTrigger>
                      <TooltipContent>
                        {intl.formatMessage(createJobDialogMessages.splitByWordsHint)}
                      </TooltipContent>
                    </Tooltip>
                  ) : null}

                  {!isProviderProject && kind === "translation" && humanSteps === "none" ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="quiet"
                            aria-pressed={withReviewStep}
                            disabled={createJob.isPending}
                            size="compact"
                            weight="regular"
                            data-active={withReviewStep ? "" : undefined}
                            onClick={() => setWithReviewStep((current) => !current)}
                          />
                        }
                      >
                        <ListChecksIcon data-icon="inline-start" />
                        {intl.formatMessage(createJobDialogMessages.reviewStepLabel)}
                      </TooltipTrigger>
                      <TooltipContent>
                        {intl.formatMessage(createJobDialogMessages.reviewStepHint)}
                      </TooltipContent>
                    </Tooltip>
                  ) : null}

                  {reviewStep ? (
                    <CreateJobPropertyPicker
                      icon={UserIcon}
                      ariaLabel={intl.formatMessage(createJobDialogMessages.reviewerLabel)}
                      triggerLabel={
                        reviewerOptions.find((assignee) => assignee.id === reviewerIds[0])?.label ??
                        intl.formatMessage(createJobDialogMessages.noReviewer)
                      }
                      items={reviewerOptions}
                      selectedIds={reviewerIds}
                      onToggle={(assigneeId) =>
                        setReviewerIds((current) =>
                          current.includes(assigneeId) ? [] : [assigneeId],
                        )
                      }
                      onClear={() => setReviewerIds([])}
                      emptyLabel={intl.formatMessage(createJobDialogMessages.noOrgMembers)}
                      searchPlaceholder={intl.formatMessage(
                        createJobDialogMessages.searchAssignees,
                      )}
                      isLoading={assigneesLoading}
                      loadError={assigneesLoadError}
                      disabled={createJob.isPending}
                      multiple={false}
                    />
                  ) : null}
                </Box>

                {agentOnJob && !applyOnly && (
                  <JobModelField
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    estimateJobs={estimateJobs}
                    value={model}
                    onChange={setModel}
                    disabled={createJob.isPending}
                  />
                )}
                {canUseHumanSteps ? (
                  <CreateJobHumanStepsSection
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    templates={jobTemplates}
                    templatesLoading={jobTemplatesQuery.isLoading}
                    templatesError={jobTemplatesQuery.isError}
                    selectedTemplate={humanStepsTemplate}
                    onSelectTemplate={(id) => setTemplateChoice({ id })}
                    drafts={atApplyDrafts}
                    onDraftsChange={(drafts) => {
                      setAtApplyDrafts(drafts);
                      setAtApplyErrors({});
                    }}
                    draftErrors={atApplyErrors}
                    assigneeOptions={assigneeOptionsQuery.data ?? { people: [], teams: [] }}
                    sourceFileIds={humanStepFiles.map((file) => file.storedFileId)}
                    sourceLocale={sourceLocale}
                    targetLocales={selectedLocales}
                    branch={branch}
                    dueAt={dueAt}
                    disabled={createJob.isPending}
                  />
                ) : null}

                {!isProviderProject && !applyOnly && selectedAssignees.length > 1 ? (
                  <Box tagName="p" paddingX="1u" textSize="xsmall" textTone="subtle">
                    {intl.formatMessage(
                      splitByWords
                        ? createJobDialogMessages.splitByWordsSummary
                        : createJobDialogMessages.splitHint,
                      { count: selectedAssignees.length },
                    )}
                  </Box>
                ) : null}
              </Box>
            </Box>
          </ScrollArea>

          {createJob.isPending &&
          (isSingleRequest || sendingReferenceFiles || (createProgress?.total ?? 0) > 1) ? (
            <Box paddingX="2u" paddingBottom="1.5u">
              <OperationProgress
                label={
                  <FormattedMessage
                    {...(sendingReferenceFiles
                      ? jobReferenceFilesMessages.adding
                      : isSingleRequest
                        ? createJobDialogMessages.creatingJobs
                        : scope === "all"
                          ? createJobDialogMessages.creatingJobsByFile
                          : createJobDialogMessages.creatingJobsByAssignee)}
                  />
                }
                {...(isSingleRequest
                  ? {}
                  : {
                      ...createProgress,
                      onStop: (createProgress?.total ?? 0) > 1 ? createRun.stop : undefined,
                      isStopping: createRun.isStopping,
                    })}
              />
            </Box>
          ) : null}
          <DialogFooter inset="compact" divider layout="row">
            <p
              aria-live="polite"
              className={cn(
                "me-auto min-w-0 truncate text-xs text-muted-foreground tabular-nums",
                (nothingToDo || descriptionTooLong) && "text-warning",
              )}
            >
              {footerHint ??
                (descriptionExpanded
                  ? null
                  : nothingToDo
                    ? intl.formatMessage(createJobDialogMessages.nothingToDo)
                    : isProviderProject
                      ? null
                      : [
                          intl.formatMessage(createJobDialogMessages.summaryJobs, {
                            count: jobCount,
                          }),
                          plannedStrings > 0
                            ? intl.formatMessage(
                                allCountsKnown && scope === "all"
                                  ? createJobDialogMessages.summaryStrings
                                  : createJobDialogMessages.summaryStringsAtLeast,
                                { count: plannedStrings },
                              )
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · "))}
            </p>
            {descriptionExpanded ? (
              <Button type="button" variant="outline" onClick={toggleDescriptionExpanded}>
                <ArrowsInSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...createJobDialogMessages.backToJob} />
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={createJob.isPending}
                  onClick={() => onOpenChange(false)}
                >
                  <FormattedMessage {...createJobDialogMessages.cancel} />
                </Button>
                <Button type="submit" pending={createJob.isPending} disabled={!canSubmit}>
                  <PlusIcon data-icon="inline-start" />
                  <FormattedMessage {...createJobDialogMessages.submit} />
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
