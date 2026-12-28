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
import type { FileProgress } from "@/components/ui/file-progress";
import { ArrowsOutSimpleIcon, CalendarBlankIcon, PlusIcon } from "@phosphor-icons/react";
import { type ReactNode, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import type { AiCost } from "@/components/ui/ai-cost";
import { Button } from "@/components/ui/button";
import { DatePickerButton } from "@/components/ui/date-input";
import { usePassedDueDay } from "@/components/ui/due-date";
import { FieldError } from "@/components/ui/field";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PropertyPill } from "@/components/ui/property-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AgentAvatar } from "@/components/unicorn-icon/agent-avatar";
import type { BulkProgress } from "@/lib/primitives/run-bulk/run-bulk";
import { displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";
import { FIRST_DUE_DAY } from "@/lib/time-zone/due-urgency";
import { MarkdownEditor } from "@/packages/documents/editing-markdown/markdown-editor";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import { jobReferenceFilesMessages } from "@/packages/jobs/attaching-files/job-reference-files.messages";
import { NewJobReferenceFiles } from "@/packages/jobs/attaching-files/new-job-reference-files";
import { formatDay } from "@/lib/time-zone/format-timestamp";
import { PeopleMenu, type PeopleMenuAgent } from "@/packages/workspace/choosing-people/people-menu";
import type { PersonChoice, TeamChoice } from "@/packages/workspace/choosing-people/person-choice";

import { JobFileTree, type JobFileMeta } from "./job-file-tree";
import type { JobStringScope } from "./job-plan";
import {
  type JobKind,
  ReviewerProperty,
  SplitProperty,
  StringScopeProperty,
  TaskTypeProperty,
} from "./job-properties";
import { createJobDialogMessages as messages } from "./new-job-dialog.messages";

/** Longer than this, about five lines, the context can fill the dialog. */
const EXPAND_DESCRIPTION_LENGTH = 400;
/** The assignee picker's id for the agent. No person has it. */
const AGENT_ASSIGNEE_ID = "agent";

/** What people choose for a new job. */
export type NewJobForm = {
  title: string;
  description: string;
  kind: JobKind;
  scope: JobStringScope;
  locales: string[];
  fileIds: string[];
  assigneeIds: string[];
  /** A translation is the agent's only when the agent is its assignee; otherwise people do it. */
  agentAssigned: boolean;
  /** With several assignees: share the words of the files, not the files. */
  splitByWords: boolean;
  withReviewStep: boolean;
  /** Null while nobody is assigned to the review. */
  reviewerId: string | null;
  /** A day, such as 2026-12-31, or empty. */
  dueDate: string;
  referenceFiles: File[];
};

const PROGRESS_LABELS = {
  reference_files: jobReferenceFilesMessages.adding,
  jobs: messages.creatingJobs,
  jobs_by_file: messages.creatingJobsByFile,
  jobs_by_assignee: messages.creatingJobsByAssignee,
} as const;

export type NewJobProgress = {
  making: keyof typeof PROGRESS_LABELS;
  /** Left out when one request makes every job, so there is nothing to count or stop. */
  counts?: BulkProgress;
  onStop?: () => void;
  isStopping?: boolean;
};

/** The New job dialog: what to translate or proofread, in which languages, and who does it. */
export function NewJobDialog({
  open,
  onOpenChange,
  form,
  onFormChange,
  forConnectedTms = false,
  sourceLocale,
  targetLocales,
  descriptionMaxLength,
  images,
  files,
  people,
  agentAvailable,
  canSplitByWords,
  customFields,
  templateProperty,
  templateSteps,
  withTemplate = false,
  madeByTemplate = false,
  model = {},
  plan,
  sendingReferenceFiles,
  pending,
  progress,
  stoppedNote,
  failure,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: NewJobForm;
  onFormChange: (change: Partial<NewJobForm>) => void;
  /** The project is in a connected TMS, which makes the jobs and has fewer choices. */
  forConnectedTms?: boolean;
  sourceLocale: string;
  targetLocales: string[];
  descriptionMaxLength: number;
  /** Lets people paste, drop and upload images in the description. */
  images?: MarkdownImages | null;
  files: {
    options: { id: string; label: string }[];
    meta: ReadonlyMap<string, JobFileMeta>;
    isLoading: boolean;
    loadError?: string;
    onRetry: () => void;
  };
  people: {
    options: readonly PersonChoice[];
    /** Teams that can do the proofread step. */
    reviewTeams: readonly TeamChoice[];
    isLoading: boolean;
    loadError: string | null;
  };
  agentAvailable: boolean;
  canSplitByWords: boolean;
  /** The workspace's own fields, as rows of the form. */
  customFields?: ReactNode;
  /** Picks a job template, where the project can use one. */
  templateProperty?: ReactNode;
  /** What the picked template does. */
  templateSteps?: ReactNode;
  /** A template is picked, and its steps replace the proofread step. */
  withTemplate?: boolean;
  /** The picked template makes every job itself, so the job needs no title, type or assignee. */
  madeByTemplate?: boolean;
  /** Which model the agent uses, in the parts of the dialog. */
  model?: { property?: ReactNode; error?: string; note?: ReactNode; cost?: AiCost | null };
  plan: {
    jobs: number;
    strings: number;
    /** False while the strings of some files haven't been counted. */
    allCountsKnown: boolean;
    /** The picked files have no strings left to do. */
    nothingToDo: boolean;
    /** The person picked to proofread also translates. */
    reviewerTranslates: boolean;
  };
  /** How far each of the reference files is, once they upload. */
  sendingReferenceFiles?: ReadonlyMap<File, FileProgress>;
  pending: boolean;
  progress: NewJobProgress | null;
  /** What was left when someone pressed Stop. */
  stoppedNote?: string | null;
  failure?: ReactNode;
  onSubmit: () => void;
}) {
  const intl = useIntl();
  const timeZone = displayTimeZone(intl);
  const dueAt = form.dueDate ? endOfCalendarDay(form.dueDate, timeZone) : undefined;
  const passedDueDay = usePassedDueDay(form.dueDate);
  const titleRequired = !madeByTemplate;
  const descriptionTooLong = form.description.trim().length > descriptionMaxLength;
  const splitByWords = canSplitByWords && form.splitByWords;
  const agentOnJob = agentAvailable && form.agentAssigned;
  const openJobFileIds = form.fileIds.filter((id) => files.meta.get(id)?.inOpenJob);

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

  const agent: PeopleMenuAgent | null = agentAvailable
    ? {
        id: AGENT_ASSIGNEE_ID,
        name: intl.formatMessage(messages.agentAssignee),
        description: intl.formatMessage(messages.agentAssigneeHint),
        icon: <AgentAvatar size="xs" />,
      }
    : null;

  const canSubmit =
    !pending &&
    (!titleRequired || Boolean(form.title.trim())) &&
    form.locales.length > 0 &&
    form.fileIds.length > 0 &&
    targetLocales.length > 0 &&
    !descriptionTooLong &&
    !plan.reviewerTranslates &&
    !plan.nothingToDo;

  function footerNote() {
    if (stoppedNote) return stoppedNote;
    if (titleRequired && !form.title.trim()) {
      return <FormattedMessage {...messages.needTitleHint} />;
    }
    if (form.fileIds.length === 0) {
      return <FormattedMessage {...messages.needFilesHint} />;
    }
    if (form.locales.length === 0) {
      return <FormattedMessage {...messages.needLocalesHint} />;
    }
    if (plan.nothingToDo) return <FormattedMessage {...messages.nothingToDo} />;
    if (forConnectedTms) return null;
    return [
      intl.formatMessage(messages.summaryJobs, { count: plan.jobs }),
      ...(plan.strings > 0
        ? [
            intl.formatMessage(
              plan.allCountsKnown && form.scope === "all"
                ? messages.summaryStrings
                : messages.summaryStringsAtLeast,
              { count: plan.strings },
            ),
          ]
        : []),
    ].join(" · ");
  }

  const properties = (
    <>
      {madeByTemplate ? null : (
        <TaskTypeProperty
          value={form.kind}
          onValueChange={(kind) => onFormChange({ kind })}
          disabled={pending}
        />
      )}
      {forConnectedTms ? null : (
        <StringScopeProperty
          value={form.scope}
          onValueChange={(scope) => onFormChange({ scope })}
          disabled={pending}
        />
      )}
      <LocalesMenu
        name={intl.formatMessage(messages.targetLocalesLabel)}
        placeholder={intl.formatMessage(messages.localesPlaceholder)}
        locales={targetLocales}
        sourceLocale={sourceLocale}
        value={form.locales}
        onValueChange={(locales) => onFormChange({ locales })}
        emptyMessage={intl.formatMessage(messages.noTargetLocalesConfigured)}
        disabled={pending}
      />
      {madeByTemplate ? null : (
        <PeopleMenu
          name={intl.formatMessage(messages.assigneesLabel)}
          placeholder={intl.formatMessage(messages.assignPlaceholder)}
          people={people.options}
          agent={agent}
          locales={form.locales}
          value={agentOnJob ? [AGENT_ASSIGNEE_ID] : form.assigneeIds}
          onValueChange={(ids) => {
            // The agent or people do a translation, never both, so the last choice counts.
            const agentChosen = !agentOnJob && ids.includes(AGENT_ASSIGNEE_ID);
            onFormChange({
              agentAssigned: agentChosen,
              assigneeIds: agentChosen ? [] : ids.filter((id) => id !== AGENT_ASSIGNEE_ID),
            });
          }}
          onSelectAll={
            people.options.length > 1 && form.assigneeIds.length < people.options.length
              ? () =>
                  onFormChange({
                    agentAssigned: false,
                    assigneeIds: people.options.map(({ id }) => id),
                  })
              : undefined
          }
          emptyMessage={intl.formatMessage(
            forConnectedTms ? messages.noCrowdinMembers : messages.noOrgMembers,
          )}
          error={people.loadError}
          loading={people.isLoading}
          disabled={pending}
        />
      )}
      {canSplitByWords ? (
        <SplitProperty
          value={splitByWords ? "words" : "files"}
          onValueChange={(value) => onFormChange({ splitByWords: value === "words" })}
          disabled={pending}
        />
      ) : null}
      {model.property}
      {!forConnectedTms && form.kind === "translation" && !withTemplate ? (
        <ReviewerProperty
          reviewers={people.options}
          teams={people.reviewTeams}
          locales={form.locales}
          withReviewStep={form.withReviewStep}
          reviewerId={form.reviewerId}
          onChange={onFormChange}
          error={people.loadError}
          loading={people.isLoading}
          disabled={pending}
        />
      ) : null}
      {templateProperty}
      {forConnectedTms ? null : (
        <DatePickerButton
          label={intl.formatMessage(messages.dueDateLabel)}
          value={form.dueDate}
          min={FIRST_DUE_DAY}
          disabled={pending}
          onValueChange={(dueDate) => onFormChange({ dueDate })}
          trigger={<PropertyPill icon={<CalendarBlankIcon />} empty={!form.dueDate} />}
        >
          {dueAt
            ? intl.formatMessage(messages.dueDateValue, {
                date: formatDay(dueAt, intl),
              })
            : intl.formatMessage(messages.noDueDate)}
        </DatePickerButton>
      )}
    </>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !pending) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      expanded={
        descriptionExpanded
          ? {
              title: <FormattedMessage {...messages.expandedTitle} />,
              backLabel: <FormattedMessage {...messages.backToJob} />,
              onBack: toggleDescriptionExpanded,
            }
          : undefined
      }
      submitLabel={<FormattedMessage {...messages.submit} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitDisabled={!canSubmit && !pending}
      pending={pending}
      onSubmit={onSubmit}
      failure={failure}
      errors={[
        plan.reviewerTranslates ? intl.formatMessage(messages.reviewerTranslates) : undefined,
        model.error,
      ]}
      warning={
        openJobFileIds.length > 0 || passedDueDay ? (
          <Rows spacing="1u">
            {passedDueDay ? <span>{passedDueDay}</span> : null}
            {openJobFileIds.length > 0 ? (
              <Row spacing="1.5u" alignY="center" alignX="spaceBetween">
                <span>
                  {intl.formatMessage(messages.openJobsWarning, {
                    count: openJobFileIds.length,
                  })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  disabled={pending}
                  onClick={() =>
                    onFormChange({
                      fileIds: form.fileIds.filter((id) => !openJobFileIds.includes(id)),
                    })
                  }
                >
                  <FormattedMessage {...messages.leaveOutOpenJobFiles} />
                </Button>
              </Row>
            ) : null}
          </Rows>
        ) : undefined
      }
      properties={properties}
      progress={
        progress ? (
          <OperationProgress
            label={<FormattedMessage {...PROGRESS_LABELS[progress.making]} />}
            {...progress.counts}
            onStop={progress.onStop}
            isStopping={progress.isStopping}
          />
        ) : undefined
      }
      note={footerNote()}
      aiCost={plan.nothingToDo ? null : model.cost}
    >
      <Box display={descriptionExpanded ? "none" : "block"}>
        <FormDialogName
          label={intl.formatMessage(messages.titleLabel)}
          placeholder={intl.formatMessage(messages.titlePlaceholder)}
          value={form.title}
          onValueChange={(title) => onFormChange({ title })}
          maxLength={256}
          disabled={pending}
        />
      </Box>

      <Box display="flex" flexDirection="column" spacing="0.5u" ref={descriptionFieldRef}>
        <ScrollArea maxHeight={descriptionExpanded ? "none" : "medium"}>
          <MarkdownEditor
            value={form.description}
            onChange={(description) => onFormChange({ description })}
            disabled={pending}
            placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
            ariaLabel={intl.formatMessage(messages.descriptionLabel)}
            images={images}
            variant="minimal"
          />
        </ScrollArea>
        {descriptionTooLong ? (
          <FieldError>
            {intl.formatMessage(messages.descriptionTooLongHint, {
              max: descriptionMaxLength,
            })}
          </FieldError>
        ) : null}
        {!descriptionExpanded && form.description.length > EXPAND_DESCRIPTION_LENGTH ? (
          <Row spacing="0" alignX="end">
            <Button
              type="button"
              variant="ghost"
              size="compact"
              disabled={pending}
              onClick={toggleDescriptionExpanded}
            >
              <ArrowsOutSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.expandDescription} />
            </Button>
          </Row>
        ) : null}
      </Box>

      <Box display={descriptionExpanded ? "none" : "flex"} flexDirection="column" spacing="1.5u">
        {!forConnectedTms ? (
          <NewJobReferenceFiles
            files={form.referenceFiles}
            sending={sendingReferenceFiles}
            onFilesChange={(referenceFiles) => onFormChange({ referenceFiles })}
            disabled={pending}
          />
        ) : null}
        <JobFileTree
          files={files.options}
          selectedIds={form.fileIds}
          onSelectedIdsChange={(fileIds) => onFormChange({ fileIds })}
          isLoading={files.isLoading}
          loadError={files.loadError}
          onRetry={files.onRetry}
          disabled={pending}
          fileMeta={files.meta}
        />
        {customFields}
        {templateSteps}
        {model.note}
      </Box>
    </FormDialog>
  );
}
