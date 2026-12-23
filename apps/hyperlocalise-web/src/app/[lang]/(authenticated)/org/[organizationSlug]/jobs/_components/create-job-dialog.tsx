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
import { JobModelField } from "@/components/model-picker/model-picker";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import {
  createElement,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, type IntlShape, useIntl } from "react-intl";
import {
  CalendarBlankIcon,
  FunnelSimpleIcon,
  type Icon,
  ListChecksIcon,
  PlusIcon,
  TranslateIcon,
  UserIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { useJobTemplateAssigneeOptions } from "@/components/job-templates/job-template-assignment-fields";
import { MarkdownEditor } from "@/components/markdown-editor/markdown-editor";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
import { OperationProgress } from "@/components/ui/operation-progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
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
import {
  fileCountsFromProgress,
  OPEN_JOB_STATUSES,
  planCreateJobGroups,
  plannedJobCount,
  scopedStringCount,
  type CreateJobPlanFile,
  type CreateJobStringScope,
} from "./create-job-plan";

/** Long enough to read the count and the reason. */
const PARTIAL_CREATE_TOAST_MS = 10_000;

/** The TMS made some jobs before it failed. It doesn't say for which files. */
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

const propertyTriggerClassName =
  "h-7 gap-1.5 rounded-md border-0 bg-transparent px-1.5 text-xs font-normal text-muted-foreground shadow-none hover:bg-muted/60 hover:text-foreground";

const kindTriggerClassName = {
  translation: "text-info hover:text-info",
  proofread: "text-category-2 hover:text-category-2",
} as const;

/** The end of the day picked in the calendar, in the viewer's time zone. */
function endOfPickedDay(date: Date, timeZone: string) {
  // The calendar gives a day as its midnight in the browser's own time zone.
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return endOfCalendarDay(day, timeZone);
}

/** Today in the viewer's time zone, as the calendar gives a day. */
function calendarToday(timeZone: string) {
  return new Date(`${calendarDay(new Date(), timeZone)}T00:00:00`);
}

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
            variant="ghost"
            disabled={disabled || isLoading}
            aria-label={ariaLabel}
            className={cn(propertyTriggerClassName, "max-w-48")}
          />
        }
      >
        {isLoading ? <Spinner data-icon="inline-start" /> : <Icon data-icon="inline-start" />}
        <span className="min-w-0 truncate">{triggerLabel}</span>
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" padding="0" sideOffset={6}>
        {loadError && items.length > 0 ? (
          <p role="alert" className="border-b border-border px-3 py-2 text-xs text-destructive">
            {loadError}
          </p>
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
                      <span className="min-w-0 flex-1 truncate">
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
                      </span>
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
  onCreated,
}: CreateJobDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const parsedProviderProject = parseProviderProjectId(projectId);
  const isProviderProject = Boolean(parsedProviderProject);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedLocales, setSelectedLocales] = useState<string[]>(targetLocales);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  // A translation is the agent's only when the agent is its assignee; otherwise people do it.
  const [model, setModel] = useState<ModelChoice | null>(null);
  const [agentAssigned, setAgentAssigned] = useState(true);
  const [kind, setKind] = useState<"translation" | "proofread">("translation");
  const [dueDate, setDueDate] = useState<Date | undefined>();
  const timeZone = displayTimeZone(intl);
  const dueAt = dueDate ? endOfPickedDay(dueDate, timeZone) : undefined;
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [scope, setScope] = useState<CreateJobStringScope>("all");
  const [withReviewStep, setWithReviewStep] = useState(false);
  const [reviewerIds, setReviewerIds] = useState<string[]>([]);
  // Human steps: a job template applied with the job, and who does its "choose when applying" steps.
  const [templateChoice, setTemplateChoice] = useState<{ id: string | null } | null>(null);
  const [atApplyDrafts, setAtApplyDrafts] = useState<ReturnType<typeof initialAtApplyDrafts>>({});
  const [atApplyErrors, setAtApplyErrors] = useState<
    Record<string, "person_required" | "audience_required">
  >({});
  // One key per opening, so a retried submit can't apply the same template twice.
  const [submissionKey, setSubmissionKey] = useState(newDraftKey);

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
    setDueDate(undefined);
    setScope("all");
    setWithReviewStep(false);
    setReviewerIds([]);
    setTemplateChoice(null);
    setAtApplyDrafts({});
    setAtApplyErrors({});
    setSubmissionKey(newDraftKey());
  }, [open, targetLocales]);

  const nativeFilesQuery = useQuery({
    queryKey: ["project-files", organizationSlug, projectId, "create-job", branch],
    enabled: open && !isProviderProject,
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
      if (!parsedProviderProject) {
        return [];
      }
      const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].projects[
        ":externalProjectId"
      ].files.$get({
        param: {
          organizationSlug,
          externalProjectId: parsedProviderProject.externalProjectId,
        },
        query: { limit: "500" },
      });
      if (!response.ok) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(createJobDialogMessages.loadProviderFilesFailed),
        );
      }
      const body = (await response.json()) as {
        files: Array<{
          sourcePath: string;
          filename: string;
          provider?: { externalResourceId: string; resourceType: string } | null;
        }>;
      };
      return body.files;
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
      if (!parsedProviderProject) {
        return [];
      }
      const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].projects[
        ":externalProjectId"
      ].members.$get({
        param: {
          organizationSlug,
          externalProjectId: parsedProviderProject.externalProjectId,
        },
      });
      if (!response.ok) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(createJobDialogMessages.loadProjectMembersFailed),
        );
      }
      const body = (await response.json()) as {
        members: Array<{
          externalUserId: string;
          username: string;
          displayName: string;
          role?: string | null;
        }>;
      };
      return body.members;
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
            inOpenJob: OPEN_JOB_STATUSES.has(file.latestJob?.status ?? ""),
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

  // A review of whole files can also go to a team: the first of them to claim it does it.
  const reviewerOptions = useMemo((): AssigneeOption[] => {
    if (scope !== "all") {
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
  }, [assigneeOptions, intl, reviewTeamsQuery.data, scope]);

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
  const canUseHumanSteps = humanStepsAvailable({ isProviderProject, scope });
  const humanStepsTemplate = canUseHumanSteps ? selectedTemplate : null;
  const humanSteps = humanStepsMode(humanStepsTemplate);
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
  const dialogJobCount = plannedJobCount(planGroups, scope, reviewStep);
  const humanStepFiles = selectedFiles.filter(isPlanFile);
  const jobCount = totalPlannedJobCount({
    template: humanStepsTemplate,
    dialogJobCount,
    fileCount: humanStepFiles.length,
    localeCount: selectedLocales.length,
  });
  const plannedStringCounts = planGroups
    .flatMap((group) => group.files)
    .map((file) => scopedStringCount(countsByPath.get(file.label), scope));
  const plannedStrings = plannedStringCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const allCountsKnown = plannedStringCounts.every((count) => count !== null);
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

  const agentAvailable = !isProviderProject && kind === "translation";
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

  const createRun = useBulkRun<"create">();
  const createJob = useMutation({
    mutationFn: async (): Promise<{
      count: number;
      jobIds: string[];
      /** Set when some jobs were not made, after a failure or a stop. */
      unfinished?: {
        total: number;
        filesWithJob: ReadonlySet<string>;
        filesLeft: number;
        /** Null when the person stopped and nothing failed. */
        errorMessage: string | null;
      };
    }> => {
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
        const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].projects[
          ":externalProjectId"
        ].jobs.$post({
          param: {
            organizationSlug,
            externalProjectId: parsedProviderProject.externalProjectId,
          },
          json: {
            title: title.trim(),
            targetLocales: selectedLocales,
            fileIds: selectedFileIds,
            kind,
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(selectedAssignees.length > 0 ? { assigneeExternalUserIds: selectedAssignees } : {}),
          },
        });
        if (!response.ok || response.status === 207) {
          const body: unknown = await response.json().catch(() => null);
          const createdCount =
            body &&
            typeof body === "object" &&
            "createdCount" in body &&
            typeof (body as { createdCount: unknown }).createdCount === "number"
              ? (body as { createdCount: number }).createdCount
              : body &&
                  typeof body === "object" &&
                  "jobs" in body &&
                  Array.isArray((body as { jobs: unknown }).jobs)
                ? (body as { jobs: unknown[] }).jobs.length
                : 0;
          const message =
            body &&
            typeof body === "object" &&
            "message" in body &&
            typeof (body as { message: unknown }).message === "string"
              ? (body as { message: string }).message
              : intl.formatMessage(createJobDialogMessages.createCrowdinFailed);
          if (createdCount > 0) {
            throw new PartialCreateJobsError(message, createdCount);
          }
          throw new Error(message);
        }
        const body = (await response.json()) as { jobs: unknown[] };
        const jobIds = body.jobs.flatMap((job) => {
          const id = (job as { id?: unknown } | null)?.id;
          return typeof id === "string" ? [id] : [];
        });
        return { count: body.jobs.length, jobIds };
      }

      const createdIds: string[] = [];
      const trimmedDescription = description.trim();

      const overrides = humanStepsTemplate
        ? stepOverrides(humanStepsTemplate, atApplyDrafts)
        : null;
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
        planGroups.some((group) => group.assigneeId === reviewer)
      ) {
        throw new Error(intl.formatMessage(createJobDialogMessages.reviewerTranslates));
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
        const body = (await response.json()) as { job: { id: string } };
        createdIds.push(body.job.id);
        return body.job.id;
      }

      // A file with its main job leaves the selection, even if its review step failed, so creating
      // the rest never makes that job twice.
      const filesWithJob = new Set<string>();
      const units = planGroups.flatMap((group) =>
        scope === "all"
          ? group.files.map((file) => ({ assigneeId: group.assigneeId, files: [file] }))
          : [{ assigneeId: group.assigneeId, files: group.files }],
      );
      if (units.length === 0) {
        throw new Error(intl.formatMessage(createJobDialogMessages.noSupportedFiles));
      }

      async function createFileJobs(
        file: CreateJobPlanFile,
        owner: { ownerWorkosUserId?: string },
      ) {
        const fileInput = {
          sourceFileId: file.storedFileId,
          fileFormat: file.fileFormat,
          sourceLocale,
          targetLocales: selectedLocales,
          ...(branch ? { branch } : {}),
        };
        const jobId = await postJob({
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
        const keysInput = {
          sourceLocale,
          targetLocales: selectedLocales,
          sourceFileIds: files.map((file) => file.storedFileId),
          ...(branch ? { branch } : {}),
        };
        const jobId = await postJob({
          type: "keys",
          ...sharedFields,
          kind,
          ...(kind === "translation"
            ? { assignToAgent: agentOnJob, ...(agentOnJob && model ? { model } : {}) }
            : {}),
          ...owner,
          keysInput: {
            ...keysInput,
            needing,
            // AI translation leaves approved-pending text alone unless asked to replace it.
            ...(kind === "translation" && needing === "approval"
              ? { overwriteUnapproved: true }
              : {}),
          },
        });
        for (const file of files) filesWithJob.add(file.id);
        if (reviewStep) {
          // Everything the translation step takes is not approved yet, so this matches it.
          await postJob({
            type: "keys",
            ...reviewFields,
            afterJobId: jobId,
            keysInput: { ...keysInput, needing: "approval" },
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
        return { count: createdIds.length, jobIds: createdIds };
      }
      return {
        count: createdIds.length,
        jobIds: createdIds,
        unfinished: {
          total: jobCount,
          filesWithJob,
          filesLeft: units
            .flatMap((unit) => unit.files)
            .filter((file) => !filesWithJob.has(file.id)).length,
          errorMessage:
            run.failed.length === 0
              ? null
              : run.firstError instanceof Error
                ? run.firstError.message
                : intl.formatMessage(createJobDialogMessages.createNativeFailed),
        },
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
  const isSingleRequest = isProviderProject || applyOnly;
  const createProgress = createRun.progress;

  const canSubmit =
    !createJob.isPending &&
    (!titleRequired || Boolean(title.trim())) &&
    selectedLocales.length > 0 &&
    selectedFileIds.length > 0 &&
    targetLocales.length > 0 &&
    !nothingToDo;

  const footerHint =
    titleRequired && !title.trim()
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
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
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
        if (next || !createJob.isPending) onOpenChange(next);
      }}
    >
      <DialogContent size="xl" scroll="body" padding="0" spacing="0">
        <form
          onSubmit={submit}
          onKeyDown={handleFormKeyDown}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogHeader inset="compact">
            <DialogTitle variant="label">
              <FormattedMessage {...createJobDialogMessages.title} />
            </DialogTitle>
            <DialogDescription visuallyHidden>
              <FormattedMessage {...createJobDialogMessages.description} />
            </DialogDescription>
          </DialogHeader>

          <ScrollArea overscroll="contain" className="min-h-0 flex-1">
            <Box
              display="flex"
              flexDirection="column"
              spacing="1.5u"
              paddingX="2.5u"
              paddingBottom="1.5u"
            >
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
                className="h-auto rounded-none border-0 bg-transparent px-0 py-1 text-base font-medium shadow-none focus-visible:ring-0 md:text-lg"
              />

              <MarkdownEditor
                value={description}
                onChange={setDescription}
                disabled={createJob.isPending}
                placeholder={intl.formatMessage(createJobDialogMessages.descriptionPlaceholder)}
                ariaLabel={intl.formatMessage(createJobDialogMessages.descriptionLabel)}
                chrome="default"
                imageUpload={{ organizationSlug, projectId }}
                className="min-h-28"
              />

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
                  <span className="min-w-0 flex-1">
                    {intl.formatMessage(createJobDialogMessages.openJobsWarning, {
                      count: selectedOpenJobFileIds.length,
                    })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-warning hover:bg-warning-muted"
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

              <Box display="flex" flexWrap="wrap" alignY="center" spacing="0.25u" paddingTop="0.5u">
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
                    className={cn(propertyTriggerClassName, kindTriggerClassName[kind])}
                  >
                    <span className="flex items-center gap-1.5">
                      {createElement(kind === "proofread" ? ListChecksIcon : TranslateIcon, {
                        className: "size-3.5",
                      })}
                      {intl.formatMessage(
                        kind === "proofread"
                          ? createJobDialogMessages.taskTypeProofread
                          : createJobDialogMessages.taskTypeTranslation,
                      )}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {kindItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          <span className="flex items-center gap-2">
                            {createElement(
                              item.value === "proofread" ? ListChecksIcon : TranslateIcon,
                              {},
                            )}
                            {item.label}
                          </span>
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
                      className={cn(propertyTriggerClassName, scope !== "all" && "text-foreground")}
                    >
                      <span className="flex items-center gap-1.5">
                        <FunnelSimpleIcon className="size-3.5" />
                        {scopeItems.find((item) => item.value === scope)?.label}
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {scopeItems.map((item) => (
                          <SelectItem key={item.value} value={item.value} label={item.label}>
                            <span className="flex flex-col">
                              <span>{item.label}</span>
                              <Text tagName="span" size="xsmall" tone="subtle">
                                {item.hint}
                              </Text>
                            </span>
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
                  <Popover open={dueDateOpen} onOpenChange={setDueDateOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={createJob.isPending}
                          aria-label={intl.formatMessage(createJobDialogMessages.dueDateLabel)}
                          className={cn(propertyTriggerClassName, dueDate && "text-foreground")}
                        />
                      }
                    >
                      <CalendarBlankIcon data-icon="inline-start" />
                      {dueAt
                        ? intl.formatMessage(createJobDialogMessages.dueDateValue, {
                            date: intl.formatDate(dueAt, { month: "short", day: "numeric" }),
                          })
                        : intl.formatMessage(createJobDialogMessages.noDueDate)}
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      width="auto"
                      padding="0"
                      spacing="0"
                      sideOffset={6}
                    >
                      <Calendar
                        mode="single"
                        selected={dueDate}
                        defaultMonth={dueDate}
                        disabled={{ before: calendarToday(timeZone) }}
                        onSelect={(date) => {
                          setDueDate(date);
                          setDueDateOpen(false);
                        }}
                      />
                      {dueDate ? (
                        <Box border="top" padding="0.75u">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            width="full"
                            onClick={() => {
                              setDueDate(undefined);
                              setDueDateOpen(false);
                            }}
                          >
                            {intl.formatMessage(createJobDialogMessages.clearDueDate)}
                          </Button>
                        </Box>
                      ) : null}
                    </PopoverContent>
                  </Popover>
                ) : null}

                {!isProviderProject && kind === "translation" && humanSteps === "none" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-pressed={withReviewStep}
                    title={intl.formatMessage(createJobDialogMessages.reviewStepHint)}
                    disabled={createJob.isPending}
                    className={cn(
                      propertyTriggerClassName,
                      withReviewStep &&
                        "bg-category-2-muted text-category-2 hover:bg-category-2-muted hover:text-category-2",
                    )}
                    onClick={() => setWithReviewStep((current) => !current)}
                  >
                    <ListChecksIcon data-icon="inline-start" />
                    {intl.formatMessage(createJobDialogMessages.reviewStepLabel)}
                  </Button>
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
                    searchPlaceholder={intl.formatMessage(createJobDialogMessages.searchAssignees)}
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
                <p className="px-1.5 text-xs text-muted-foreground">
                  {intl.formatMessage(createJobDialogMessages.splitHint, {
                    count: selectedAssignees.length,
                  })}
                </p>
              ) : null}
            </Box>
          </ScrollArea>

          {createJob.isPending && (isSingleRequest || (createProgress?.total ?? 0) > 1) ? (
            <Box paddingX="2.5u" paddingBottom="1.5u">
              <OperationProgress
                label={
                  <FormattedMessage
                    {...(isSingleRequest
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
                      onStop: createRun.stop,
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
                nothingToDo && "text-warning",
              )}
            >
              {footerHint ??
                (nothingToDo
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
            <Button
              type="button"
              variant="outline"
              disabled={createJob.isPending}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...createJobDialogMessages.cancel} />
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {createJob.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlusIcon data-icon="inline-start" />
              )}
              <FormattedMessage {...createJobDialogMessages.submit} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
