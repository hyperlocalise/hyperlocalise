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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarBlankIcon,
  ListPlusIcon,
  PencilSimpleIcon,
  PlusIcon,
  TextTIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { useJobModel } from "@/components/model-picker/use-job-model";
import { JobsIcon } from "@/components/ui/app-icons";
import { DatePickerButton } from "@/components/ui/date-input";
import { usePassedDueDay } from "@/components/ui/due-date";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu, PropertyPill } from "@/components/ui/property-menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { readApiError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { taskCreateErrorMessage } from "@/lib/projects/jobs/task-overlap-error";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";
import { displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";
import { FIRST_DUE_DAY } from "@/lib/time-zone/due-urgency";

import { contentEditorKeyTaskDialogMessages as messages } from "./content-editor-key-task-dialog.messages";
import { invalidateProjectContentEditorData } from "./use-key-translation-job-refresh";

type OpenKeyJob = { id: string; inputPayload: unknown };

function keyJobTitle(job: OpenKeyJob) {
  const payload = job.inputPayload as { metadata?: { title?: unknown } } | null;
  const title = payload?.metadata?.title;
  return typeof title === "string" && title.trim() ? title : job.id;
}

/** A new task for people, AI translation, or a task that is already open. */
type TaskMode = "new" | "ai" | "existing";

/**
 * Puts the ticked strings into a task: a new key job, or an open one of the project. A new task is
 * either for people (proofread) or AI translation, which fills missing translations (or, if asked,
 * unapproved ones) for review, as the file job dialog's task type does. Hidden strings are left out
 * by the server.
 */
export function ContentEditorKeyTaskDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourceLocale,
  targetLocales,
  defaultLocale,
  stringIds,
  onSaved,
  onAiTranslationStarted,
  onOpenTask,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourceLocale: string;
  targetLocales: string[];
  /** The editor's language, the one ticked first for AI translation. */
  defaultLocale: string;
  stringIds: string[];
  /** Called after the strings are saved into a task, for example to clear the selection. */
  onSaved?: () => void;
  /** Called with the job of a started AI translation, so the editor can follow it. */
  /** The job and the strings it translates. */
  onAiTranslationStarted?: (jobId: string, stringIds: readonly string[]) => void;
  /** Opens a task's page, through the editor's leave guard. */
  onOpenTask: (href: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const failure = useFailureNotice();
  const results = useContentEditorResults();
  const { clear: clearFailure } = failure;
  const [mode, setMode] = useState<TaskMode>("new");
  const [overwriteUnapproved, setOverwriteUnapproved] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const passedDueDay = usePassedDueDay(dueDate);
  const [locales, setLocales] = useState<string[]>(targetLocales);
  const [jobId, setJobId] = useState("");
  const [pending, setPending] = useState(false);

  // Reset when the dialog opens, not on every render that passes a new locales array.
  const defaultsRef = useRef({ targetLocales, defaultLocale });
  defaultsRef.current = { targetLocales, defaultLocale };
  // People get every language; AI starts with the editor's, as each language costs a model call.
  const defaultLocales = (nextMode: TaskMode) => {
    const { targetLocales: all, defaultLocale: current } = defaultsRef.current;
    return nextMode === "ai" && all.includes(current) ? [current] : all;
  };
  const [model, setModel] = useState<ModelChoice | null>(null);
  useEffect(() => {
    if (open) {
      setModel(null);
      setMode("new");
      setOverwriteUnapproved(false);
      setTitle("");
      setDescription("");
      setDueDate("");
      setLocales(defaultLocales("new"));
      setJobId("");
      clearFailure();
    }
  }, [open, clearFailure]);

  function changeMode(next: TaskMode) {
    clearFailure();
    setMode(next);
    if (next !== "existing") setLocales(defaultLocales(next));
  }

  const isAi = mode === "ai";

  const aiKeysInput = {
    sourceLocale,
    targetLocales: locales,
    stringIds,
    ...(overwriteUnapproved ? { overwriteUnapproved: true } : {}),
  };

  const openJobsQuery = useQuery({
    queryKey: ["content-editor-open-key-jobs", organizationSlug, projectId],
    queryFn: async () => {
      const result = await goSvcClient!.job.listProject<OpenKeyJob>(organizationSlug, projectId, {
        type: "keys",
        status: "waiting_for_review",
        limit: 50,
      });
      return result.jobs;
    },
    enabled: open && mode === "existing" && Boolean(goSvcClient),
  });
  const openJobs = openJobsQuery.data ?? [];

  const canSubmit =
    !pending &&
    stringIds.length > 0 &&
    (mode === "existing"
      ? jobId.length > 0
      : (isAi || title.trim().length > 0) && locales.length > 0);

  async function submit() {
    failure.clear();
    setPending(true);
    try {
      const job = isAi
        ? await startAiTranslation()
        : mode === "new"
          ? await createTask()
          : await addToTask();
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["content-editor-open-key-jobs", organizationSlug, projectId],
        }),
        queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] }),
        // A task view loaded before must show the strings just added to its task.
        ...(mode === "existing"
          ? [invalidateProjectContentEditorData(queryClient, organizationSlug, projectId)]
          : []),
      ]);
      if (isAi) {
        onAiTranslationStarted?.(job.id, stringIds);
      }
      onOpenChange(false);
      onSaved?.();
      results.showOnStrings(stringIds, {
        title: intl.formatMessage(
          isAi ? messages.aiStarted : mode === "new" ? messages.created : messages.added,
          { count: job.count },
        ),
        action: {
          label: intl.formatMessage(isAi ? messages.openJob : messages.openTask),
          onClick: () =>
            onOpenTask(
              `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(job.id)}`,
            ),
        },
      });
    } catch (error) {
      failure.show(intl.formatMessage(isAi ? messages.aiFailed : messages.failed), error);
    } finally {
      setPending(false);
    }
  }

  async function createTask() {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post({
      param: { organizationSlug, projectId },
      json: {
        type: "keys",
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(dueDate ? { dueAt: endOfCalendarDay(dueDate, displayTimeZone(intl)) } : {}),
        keysInput: { sourceLocale, targetLocales: locales, stringIds: stringIds },
      },
    });
    if (response.status !== 201) {
      const failure = await readApiResponseError(response, intl.formatMessage(messages.failed));
      throw new Error(taskCreateErrorMessage(intl, failure.code, failure.message));
    }
    const body = (await response.json()) as { job: { id: string; keyCount?: number | null } };
    // Hidden strings are left out, so the server's count can be lower than the ticked rows.
    return { id: body.job.id, count: body.job.keyCount ?? stringIds.length };
  }

  async function startAiTranslation() {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].jobs.$post({
      param: { organizationSlug, projectId },
      json: {
        type: "keys",
        kind: "translation",
        assignToAgent: true,
        ...(model ? { model } : {}),
        ...jobModel.estimate,
        title: intl.formatMessage(messages.aiTaskTitle, { count: stringIds.length }),
        keysInput: aiKeysInput,
      },
    });
    if (response.status !== 201) {
      throw new Error(await readApiError(response, intl.formatMessage(messages.aiFailed)));
    }
    const body = (await response.json()) as { job: { id: string; keyCount?: number | null } };
    return { id: body.job.id, count: body.job.keyCount ?? stringIds.length };
  }

  async function addToTask() {
    try {
      const body = await goSvcClient.job.addKeys(organizationSlug, projectId, jobId, {
        stringIds,
      });
      return { id: jobId, count: body.added };
    } catch (error) {
      const message = goSvcErrorMessage(error, intl.formatMessage(messages.failed));
      throw new Error(
        taskCreateErrorMessage(
          intl,
          error instanceof GoSvcClientError ? error.code : null,
          message,
        ),
        { cause: error },
      );
    }
  }

  const jobModel = useJobModel({
    organizationSlug,
    projectId,
    enabled: open && isAi,
    jobs:
      locales.length > 0 && stringIds.length > 0 ? [{ type: "keys", keysInput: aiKeysInput }] : [],
    value: model,
    onChange: setModel,
    showCaret: true,
    disabled: pending,
  });

  const timeZone = displayTimeZone(intl);
  const localesMenu = (showCaret: boolean) => (
    <LocalesMenu
      showCaret={showCaret}
      name={intl.formatMessage(messages.languages)}
      placeholder={intl.formatMessage(messages.addLanguages)}
      locales={targetLocales}
      sourceLocale={sourceLocale}
      value={locales}
      onValueChange={setLocales}
      disabled={pending}
    />
  );

  /** What is still missing, or how much the task holds. */
  function footerNote() {
    if (mode === "new" && !title.trim()) return <FormattedMessage {...messages.needTitle} />;
    if (mode !== "existing" && locales.length === 0)
      return <FormattedMessage {...messages.needLanguage} />;
    return (
      <FormattedMessage
        {...(isAi ? messages.stringCount : messages.stringCountHidden)}
        values={{ count: stringIds.length }}
      />
    );
  }

  const chosenJob = openJobs.find((job) => job.id === jobId);

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !pending) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={
        <FormattedMessage
          {...(isAi ? messages.aiDescription : messages.description)}
          values={{ count: stringIds.length }}
        />
      }
      top={
        <SegmentedControl<TaskMode>
          aria-label={intl.formatMessage(messages.taskType)}
          value={mode}
          disabled={pending}
          onValueChange={changeMode}
        >
          <SegmentedControlItem value="new">
            <UsersIcon aria-hidden />
            <FormattedMessage {...messages.newTask} />
          </SegmentedControlItem>
          <SegmentedControlItem value="ai">
            <UnicornIcon aria-hidden />
            <FormattedMessage {...messages.taskTypeAi} />
          </SegmentedControlItem>
          <SegmentedControlItem value="existing">
            <ListPlusIcon aria-hidden />
            <FormattedMessage {...messages.existingTask} />
          </SegmentedControlItem>
        </SegmentedControl>
      }
      errors={[jobModel.error]}
      warning={mode === "new" ? passedDueDay : undefined}
      failure={failure.notice}
      properties={
        mode === "new" ? (
          <>
            {localesMenu(false)}
            <DatePickerButton
              label={intl.formatMessage(messages.dueDate)}
              value={dueDate}
              min={FIRST_DUE_DAY}
              disabled={pending}
              onValueChange={setDueDate}
              trigger={<PropertyPill icon={<CalendarBlankIcon />} empty={!dueDate} />}
            >
              {dueDate
                ? intl.formatMessage(messages.dueDateValue, {
                    date: intl.formatDate(endOfCalendarDay(dueDate, timeZone), {
                      month: "short",
                      day: "numeric",
                    }),
                  })
                : intl.formatMessage(messages.noDueDate)}
            </DatePickerButton>
          </>
        ) : null
      }
      note={footerNote()}
      aiCost={jobModel.cost}
      submitLabel={
        <FormattedMessage
          {...(isAi ? messages.translate : mode === "new" ? messages.create : messages.add)}
        />
      }
      submitIcon={
        isAi ? (
          <UnicornIcon data-icon="inline-start" />
        ) : mode === "new" ? (
          <PlusIcon data-icon="inline-start" />
        ) : (
          <ListPlusIcon data-icon="inline-start" />
        )
      }
      submitDisabled={!canSubmit && !pending}
      pending={pending}
      onSubmit={() => void submit()}
    >
      {mode === "new" ? (
        <>
          <FormDialogName
            label={intl.formatMessage(messages.taskTitle)}
            placeholder={intl.formatMessage(messages.titlePlaceholder)}
            value={title}
            maxLength={256}
            disabled={pending}
            onValueChange={setTitle}
          />
          <FormDialogText
            label={intl.formatMessage(messages.taskDescription)}
            placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
            value={description}
            maxLength={2048}
            disabled={pending}
            onValueChange={setDescription}
          />
        </>
      ) : isAi ? (
        <>
          <OptionRow label={<FormattedMessage {...messages.languages} />}>
            {localesMenu(true)}
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.translateWhich} />}
            help={<FormattedMessage {...messages.keptNote} />}
          >
            <OptionSelect
              label={intl.formatMessage(messages.translateWhich)}
              value={overwriteUnapproved ? "unapproved" : "missing"}
              options={[
                {
                  value: "missing",
                  label: intl.formatMessage(messages.onlyMissing),
                  icon: <TextTIcon />,
                },
                {
                  value: "unapproved",
                  label: intl.formatMessage(messages.overwriteUnapproved),
                  icon: <PencilSimpleIcon />,
                },
              ]}
              disabled={pending}
              onValueChange={(value) => setOverwriteUnapproved(value === "unapproved")}
            />
          </OptionRow>
          <OptionRow label={<FormattedMessage {...messages.model} />}>
            {jobModel.property}
          </OptionRow>
          {jobModel.note}
        </>
      ) : (
        <OptionRow label={<FormattedMessage {...messages.task} />}>
          <PropertyMenu
            showCaret
            name={intl.formatMessage(messages.task)}
            icon={<JobsIcon />}
            empty={!chosenJob}
            value={chosenJob ? keyJobTitle(chosenJob) : intl.formatMessage(messages.chooseTask)}
            searchPlaceholder={intl.formatMessage(messages.searchTasks)}
            loading={openJobsQuery.isLoading}
            error={openJobsQuery.isError ? intl.formatMessage(messages.loadTasksFailed) : null}
            emptyMessage={intl.formatMessage(messages.noOpenTasks)}
            disabled={pending}
            groups={[
              {
                id: "tasks",
                options: openJobs.map((job) => ({
                  value: job.id,
                  label: keyJobTitle(job),
                  icon: <JobsIcon />,
                  checked: job.id === jobId,
                  onSelect: () => setJobId(job.id),
                })),
              },
            ]}
          />
        </OptionRow>
      )}
    </FormDialog>
  );
}
