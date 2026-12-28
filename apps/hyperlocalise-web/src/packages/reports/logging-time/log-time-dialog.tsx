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

import { type ReactNode, useState } from "react";
import { ClockIcon, TranslateIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { NeedsReviewIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { useAction } from "@/hooks/use-action";
import { failureCode } from "@/packages/reports/showing-figures/report-read";
import { REPORT_STEPS, type ReportStep } from "@/packages/reports/measuring-work/report-units";

import { stepLabel } from "@/packages/reports/showing-figures/report-format";
import type { ReportProject } from "@/packages/reports/filtering-reports/report-settings";
import type { TimeEntryDraft } from "./time-entry";
import { readLoggedMinutes, TimeEntryFields } from "./time-entry-fields";
import { logTimeDialogMessages as messages } from "./log-time-dialog.messages";

const STEP_ICONS = {
  translation: <TranslateIcon aria-hidden className="size-4 text-info" />,
  review: <NeedsReviewIcon aria-hidden className="size-4 text-warning" />,
} satisfies Record<ReportStep, unknown>;

/** Logs time spent on a task, for the person signed in. */
export function LogTimeDialog({
  today,
  projects,
  projectId,
  jobId,
  languages: taskLanguages,
  step: initialStep = "translation",
  renderTaskPicker,
  onLog,
  onSaved,
  onClose,
}: {
  today: string;
  projects: ReportProject[];
  /** The task's project, or the page's while there is no task yet. */
  projectId: string | null;
  jobId: string | null;
  /** The task's languages, which its project's may not all be; its project's when none. */
  languages?: string[];
  /** The step the dialog opens on: the fixed task's own step, so time lands on the right line. */
  step?: ReportStep;
  /** Chooses the task. Left out on a task's own report, where the task is fixed. */
  renderTaskPicker?: (onChange: () => void) => ReactNode;
  /** Saves the entry, and is over once the page has the new figures. */
  onLog: (entry: TimeEntryDraft) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [step, setStep] = useState<ReportStep>(initialStep);
  const [targetLocale, setTargetLocale] = useState<string | null>(null);
  const [workDate, setWorkDate] = useState(today);
  const [time, setTime] = useState("1h");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ task?: string; language?: string; time?: string }>({});
  const failure = useFailureNotice();
  const project = projects.find(({ id }) => id === projectId);
  const languages = taskLanguages?.length ? taskLanguages : (project?.targetLocales ?? []);
  const log = useAction({
    run: onLog,
    onDone: () => {
      onSaved();
      onClose();
    },
    onFail: (_entry, cause) =>
      failure.show(
        intl.formatMessage(messages.saveFailed),
        failureCode(cause) === "native_job_required"
          ? intl.formatMessage(messages.nativeTaskRequired)
          : cause,
      ),
  });

  function save() {
    failure.clear();
    const minutes = readLoggedMinutes(time);
    setErrors({
      task: jobId ? undefined : intl.formatMessage(messages.taskRequired),
      language: targetLocale ? undefined : intl.formatMessage(messages.languageRequired),
      time: minutes === null ? intl.formatMessage(messages.timeInvalid) : undefined,
    });
    if (!jobId || !targetLocale || minutes === null) return;
    log.start({
      jobId,
      step,
      targetLocale,
      workDate,
      minutes,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }

  const saving = log.isPending;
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
      onSubmit={() => save()}
    >
      <Box>
        {renderTaskPicker ? (
          <OptionRow label={intl.formatMessage(messages.taskColumn)} error={errors.task}>
            <Box width="full" paddingStart="1u" paddingY="0.5u">
              {renderTaskPicker(() => setTargetLocale(null))}
            </Box>
          </OptionRow>
        ) : null}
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
          today={today}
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
