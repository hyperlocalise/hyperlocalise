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
"use client";

import { useState } from "react";
import { ClockIcon, TranslateIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { NeedsReviewIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { isApiResponseErrorCode } from "@/lib/api-error";
import { REPORT_STEPS, type ReportStep } from "@/lib/reporting/report-units";

import { stepLabel } from "./report-format";
import { TaskPicker } from "./reports-filter-bar";
import { useLogTime, useReportTasks, type ReportSettings } from "./reports-queries";
import { readLoggedMinutes, TimeEntryFields } from "./time-entry-fields";
import { timeTabMessages as messages } from "./time-tab.messages";

const STEP_ICONS = {
  translation: <TranslateIcon aria-hidden className="size-4 text-info" />,
  review: <NeedsReviewIcon aria-hidden className="size-4 text-warning" />,
} satisfies Record<ReportStep, unknown>;

/** Logs time spent on a task, for the person signed in. */
export function LogTimeDialog({
  organizationSlug,
  settings,
  projectId,
  jobId: fixedJobId,
  languages: fixedLanguages,
  step: initialStep = "translation",
  onSaved,
  onClose,
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
  /** On a task's own report the task is fixed. */
  jobId?: string;
  /** The fixed task's languages, which its project's may not all be; its project's when none. */
  languages?: string[];
  /** The step the dialog opens on: the fixed task's own step, so time lands on the right line. */
  step?: ReportStep;
  /** Called once the page has the new figures. */
  onSaved: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const logTime = useLogTime(organizationSlug);
  const [jobId, setJobId] = useState<string | null>(fixedJobId ?? null);
  const [step, setStep] = useState<ReportStep>(initialStep);
  const [targetLocale, setTargetLocale] = useState<string | null>(null);
  const [workDate, setWorkDate] = useState(settings.today);
  const [time, setTime] = useState("1h");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ task?: string; language?: string; time?: string }>({});
  const failure = useFailureNotice();
  const task = useReportTasks({
    organizationSlug,
    projectId: null,
    ids: jobId ? [jobId] : [],
    enabled: Boolean(jobId),
  }).data?.[0];
  // The task's project, or the one given while the task is still being looked up.
  const taskProject = settings.projects.find(
    (project) => project.id === (task?.projectId ?? projectId),
  );
  const languages = fixedLanguages?.length ? fixedLanguages : (taskProject?.targetLocales ?? []);

  async function save() {
    failure.clear();
    const minutes = readLoggedMinutes(time);
    setErrors({
      task: jobId ? undefined : intl.formatMessage(messages.taskRequired),
      language: targetLocale ? undefined : intl.formatMessage(messages.languageRequired),
      time: minutes === null ? intl.formatMessage(messages.timeInvalid) : undefined,
    });
    if (!jobId || !targetLocale || minutes === null) return;
    try {
      await logTime.mutateAsync({
        jobId,
        step,
        targetLocale,
        workDate,
        minutes,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onSaved();
      onClose();
    } catch (cause) {
      failure.show(
        intl.formatMessage(messages.saveFailed),
        isApiResponseErrorCode(cause, "native_job_required")
          ? intl.formatMessage(messages.nativeTaskRequired)
          : cause,
      );
    }
  }

  const saving = logTime.isPending;
  const stepName = intl.formatMessage(messages.stepColumn);
  const languageName = intl.formatMessage(messages.languageColumn);

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || saving ? null : onClose())}
      title={intl.formatMessage(messages.dialogTitle)}
      description={intl.formatMessage(messages.dialogDescription)}
      submitLabel={intl.formatMessage(messages.save)}
      submitIcon={<ClockIcon data-icon="inline-start" />}
      pending={saving}
      failure={failure.notice}
      onSubmit={() => void save()}
    >
      <Box>
        {fixedJobId ? null : (
          <OptionRow label={intl.formatMessage(messages.taskColumn)} error={errors.task}>
            <Box width="full" paddingStart="1u" paddingY="0.5u">
              <TaskPicker
                hideLabel
                width="full"
                placeholder={intl.formatMessage(messages.chooseTask)}
                organizationSlug={organizationSlug}
                projectId={projectId}
                value={jobId}
                onChange={(next) => {
                  setJobId(next);
                  setTargetLocale(null);
                }}
              />
            </Box>
          </OptionRow>
        )}
        <OptionRow label={stepName}>
          <OptionSelect
            label={stepName}
            value={step}
            disabled={saving}
            onValueChange={setStep}
            options={REPORT_STEPS.map((value) => ({
              value,
              label: stepLabel(intl, value),
              icon: STEP_ICONS[value],
            }))}
          />
        </OptionRow>
        <OptionRow label={languageName} error={errors.language}>
          <LocaleMenu
            showCaret
            name={languageName}
            icon={<TranslateIcon />}
            placeholder={intl.formatMessage(messages.chooseLanguage)}
            value={targetLocale}
            locales={languages}
            disabled={saving || languages.length === 0}
            onValueChange={(locale) => {
              setTargetLocale(locale);
              setErrors((current) => ({ ...current, language: undefined }));
            }}
          />
        </OptionRow>
        <TimeEntryFields
          workDate={workDate}
          today={settings.today}
          time={time}
          timeError={errors.time}
          disabled={saving}
          onWorkDateChange={setWorkDate}
          onTimeChange={setTime}
          note={note}
          onNoteChange={setNote}
        />
      </Box>
    </FormDialog>
  );
}
