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

import { type ReactElement, type ReactNode, useState } from "react";
import {
  CalendarBlankIcon,
  CalendarDotsIcon,
  EnvelopeSimpleIcon,
  FunnelSimpleIcon,
  SunIcon,
} from "@phosphor-icons/react";
import { type IntlShape, useIntl } from "react-intl";
import { useRemovedRow } from "@/hooks/use-removed-row";

import {
  JobsIcon,
  NeedsReviewIcon,
  PersonIcon,
  ProjectsIcon,
  ReportsIcon,
} from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { WEEK_DAYS, weekDayName } from "@/lib/primitives/week-start/week-start";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { OptionRow, OptionSection, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import {
  REPORT_EMAIL_FREQUENCIES,
  type ReportEmail,
  type ReportEmailFrequency,
  type ReportEmailSchedule,
} from "./report-email";
import { nextDate } from "./report-email-date";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import type { ReportProject } from "@/packages/reports/filtering-reports/report-settings";
import {
  isReportEmailReport,
  reportEmailState,
  reportEmailView,
  type ReportEmailReport,
} from "./report-email-view";
import { reportEmailsMessages as messages } from "./report-emails.messages";
import { stepLabel } from "@/packages/reports/showing-figures/report-format";
import { ReportLoadFailed } from "@/packages/reports/showing-figures/report-section";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportNamesMessages } from "@/packages/reports/filtering-reports/report-names.messages";
import type { ReportRead } from "@/packages/reports/showing-figures/report-read";
import {
  defaultReportStep,
  type ReportsUrlState,
} from "@/packages/reports/filtering-reports/reports-url-state";

type RenderReportLink = (state: ReportsUrlState, name: ReactNode) => ReactElement;
type StopEmail = (id: string, onStopped: () => void) => Promise<unknown>;

const REPORT_NAMES = {
  activity: reportNamesMessages.tabActivity,
  words: reportNamesMessages.tabWords,
  contributors: reportNamesMessages.tabContributors,
  time: reportNamesMessages.tabTime,
  ai: reportNamesMessages.tabAi,
  costs: reportNamesMessages.tabCosts,
  budgets: reportNamesMessages.tabBudgets,
} satisfies Record<ReportEmailReport, unknown>;

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** A weekday's name; 1 is Monday. */
function weekdayName(intl: IntlShape, weekday: number) {
  return weekDayName(intl, WEEK_DAYS[weekday - 1] ?? "monday");
}

function scheduleName(intl: IntlShape, email: ReportEmail) {
  const report = isReportEmailReport(email.report)
    ? intl.formatMessage(REPORT_NAMES[email.report])
    : email.report;
  switch (email.frequency) {
    case "daily":
      return intl.formatMessage(messages.daySchedule, { report });
    case "weekly":
      return intl.formatMessage(messages.weekSchedule, {
        report,
        weekday: weekdayName(intl, email.weekday ?? 1),
      });
    case "monthly":
      return intl.formatMessage(messages.monthSchedule, { report });
  }
}

/** What the last email's problem was, for the person: the code itself says little to them. */
function problem(intl: IntlShape, lastError: string) {
  if (lastError === "project_not_found") return intl.formatMessage(messages.failedProject);
  if (lastError === "email_refused") return intl.formatMessage(messages.failedAddress);
  return intl.formatMessage(messages.failed);
}

function IconText({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
      {icon}
      <Text tagName="span" size="inherit" tone="inherit" breakBehavior="anywhere">
        {children}
      </Text>
    </Row>
  );
}

/** What a report email is narrowed to, as the page's filter chips say it. */
function EmailFilters({ state, projects }: { state: ReportsUrlState; projects: ReportProject[] }) {
  const intl = useIntl();
  const project = projects.find(({ id }) => id === state.projectId);
  const filters = [
    {
      key: "project",
      icon: <ProjectsIcon aria-hidden className="size-3.5 shrink-0" />,
      name: state.projectId
        ? (project?.name ?? intl.formatMessage(messages.deletedProject))
        : intl.formatMessage(messages.wholeWorkspace),
    },
    ...(state.jobId
      ? [
          {
            key: "task",
            icon: <JobsIcon aria-hidden className="size-3.5 shrink-0" />,
            name: intl.formatMessage(messages.oneTask),
          },
        ]
      : []),
    ...(state.step && state.step !== defaultReportStep(state.tab)
      ? [
          {
            key: "step",
            icon: <NeedsReviewIcon aria-hidden className="size-3.5 shrink-0" />,
            name: stepLabel(intl, state.step),
          },
        ]
      : []),
    ...(state.person
      ? [
          {
            key: "person",
            icon: <PersonIcon aria-hidden className="size-3.5 shrink-0" />,
            name: intl.formatMessage(reportsFiltersMessages.onePerson),
          },
        ]
      : []),
    ...(Object.keys(state.aiFilters).length > 0
      ? [
          {
            key: "more",
            icon: <FunnelSimpleIcon aria-hidden className="size-3.5 shrink-0" />,
            name: intl.formatMessage(messages.moreFilters),
          },
        ]
      : []),
  ];
  return (
    <>
      {filters.map(({ key, icon, name }) => (
        <IconText key={key} icon={icon}>
          {name}
        </IconText>
      ))}
      {state.targetLocale ? <Language locale={state.targetLocale} /> : null}
    </>
  );
}

/** Schedules the open report by email, and lists every report the person gets that way. */
export function ReportEmailsDialog({
  emails,
  report,
  state,
  projects,
  renderReportLink,
  onSave,
  onStop,
  onScheduled,
  onClose,
}: {
  /** Every report the person gets by email. */
  emails: ReportRead<ReportEmail[]>;
  report: ReportEmailReport;
  state: ReportsUrlState;
  projects: ReportProject[];
  /** A link to a report with an email's filters. */
  renderReportLink: RenderReportLink;
  onSave: (schedule: ReportEmailSchedule) => Promise<ReportEmail>;
  /** Stops an email; `onStopped` runs as soon as that worked, before it leaves the list. */
  onStop: StopEmail;
  onScheduled: (saved: ReportEmail) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const [chosen, setChosen] = useState<{ frequency?: ReportEmailFrequency; weekday?: number }>({});
  const failure = useFailureNotice();

  const view = reportEmailView(report, state);
  const existing = emails.data?.find((email) => email.report === report && email.view === view);
  const frequency = chosen.frequency ?? existing?.frequency ?? "weekly";
  const weekday = chosen.weekday ?? existing?.weekday ?? 1;
  const kept = Boolean(emails.data) && emails.isError && !emails.isRefused;

  const covers = {
    daily: messages.dailyCovers,
    weekly: messages.weeklyCovers,
    monthly: messages.monthlyCovers,
  } satisfies Record<ReportEmailFrequency, unknown>;

  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: (saved) => {
      onScheduled(saved);
      onClose();
    },
    onFail: (_schedule, cause) => failure.show(intl.formatMessage(messages.saveFailed), cause),
  });

  function submit() {
    save.start({
      report,
      view,
      frequency,
      weekday: frequency === "weekly" ? weekday : null,
      timeZone: displayTimeZone(intl),
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => (open || save.isPending ? null : onClose())}
      title={intl.formatMessage(messages.title)}
      description={intl.formatMessage(messages.description)}
      showDescription
      failure={failure.notice}
      note={
        emails.data
          ? intl.formatMessage(report === "budgets" ? messages.budgetsCover : covers[frequency])
          : null
      }
      submitIcon={<EnvelopeSimpleIcon data-icon="inline-start" />}
      submitLabel={intl.formatMessage(existing ? messages.save : messages.schedule)}
      submitDisabled={!emails.data}
      pending={save.isPending}
      onSubmit={submit}
    >
      <Box>
        <OptionRow label={intl.formatMessage(messages.report)}>
          <Box paddingStart="1u">
            <Row spacing="1.5u" alignY="center" wrap="wrap" width="auto">
              <IconText icon={<ReportsIcon aria-hidden className="size-3.5 shrink-0" />}>
                {intl.formatMessage(REPORT_NAMES[report])}
              </IconText>
              <EmailFilters state={reportEmailState(report, view)} projects={projects} />
            </Row>
          </Box>
        </OptionRow>
        {emails.isPending ? <Skeleton shape="control" height={9} width="full" /> : null}
        {emails.data ? (
          <>
            <OptionRow label={intl.formatMessage(messages.frequency)}>
              <OptionSelect
                label={intl.formatMessage(messages.frequency)}
                value={frequency}
                options={REPORT_EMAIL_FREQUENCIES.map((value) => ({
                  value,
                  label: intl.formatMessage(messages[value]),
                  icon: FREQUENCY_ICONS[value],
                }))}
                onValueChange={(value) => setChosen({ ...chosen, frequency: value })}
              />
            </OptionRow>
            {frequency === "weekly" ? (
              <OptionRow label={intl.formatMessage(messages.weekday)}>
                <OptionSelect
                  label={intl.formatMessage(messages.weekday)}
                  value={String(weekday)}
                  options={WEEKDAYS.map((value) => ({
                    value: String(value),
                    label: weekdayName(intl, value),
                    icon: <CalendarBlankIcon aria-hidden className="size-4" />,
                  }))}
                  onValueChange={(value) => setChosen({ ...chosen, weekday: Number(value) })}
                />
              </OptionRow>
            ) : null}
          </>
        ) : null}
      </Box>
      {emails.isError ? (
        <ReportLoadFailed error={emails.error} kept={kept} retry={emails.refetch} />
      ) : null}
      {emails.data ? (
        <ReportEmailsList
          emails={emails.data}
          projects={projects}
          renderReportLink={renderReportLink}
          onStop={onStop}
        />
      ) : null}
    </FormDialog>
  );
}

const FREQUENCY_ICONS: Record<ReportEmailFrequency, ReactNode> = {
  daily: <SunIcon aria-hidden className="size-4" />,
  weekly: <CalendarDotsIcon aria-hidden className="size-4" />,
  monthly: <CalendarBlankIcon aria-hidden className="size-4" />,
};

const emailKey = (email: ReportEmail) => email.id;

/** Every report the person gets by email, each opening with its filters. */
function ReportEmailsList({
  emails,
  projects,
  renderReportLink,
  onStop,
}: {
  emails: ReportEmail[];
  projects: ReportProject[];
  renderReportLink: RenderReportLink;
  onStop: StopEmail;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const stoppedRow = useRemovedRow(emails, emailKey);
  const stop = useAction({
    run: (email: ReportEmail) =>
      onStop(email.id, () => stoppedRow.remove(email, intl.formatMessage(messages.stopped))),
    onStart: failure.clear,
    onFail: (_email, cause) => failure.show(intl.formatMessage(messages.stopFailed), cause),
  });

  if (stoppedRow.rows.length === 0) return null;

  return (
    <OptionSection title={intl.formatMessage(messages.listTitle)}>
      {failure.notice}
      <List variant="divided" density="compact">
        {stoppedRow.rows.map((email) => {
          const name = scheduleName(intl, email);
          const state = isReportEmailReport(email.report)
            ? reportEmailState(email.report, email.view)
            : null;
          return (
            <ListItem key={email.id}>
              <Row spacing="2u" alignX="spaceBetween" alignY="center" constrainChildren={false}>
                <Rows spacing="0.5u">
                  <Text size="small">{state ? renderReportLink(state, name) : name}</Text>
                  <Row
                    spacing="1.5u"
                    alignY="center"
                    wrap="wrap"
                    width="auto"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    {state ? <EmailFilters state={state} projects={projects} /> : null}
                    <IconText
                      icon={<CalendarBlankIcon aria-hidden className="size-3.5 shrink-0" />}
                    >
                      {intl.formatMessage(messages.next, { date: nextDate(intl, email) })}
                    </IconText>
                  </Row>
                  {email.lastError ? (
                    <Text size="xsmall" tone="critical">
                      {problem(intl, email.lastError)}
                    </Text>
                  ) : null}
                </Rows>
                {stoppedRow.markAt(email.id) ?? (
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={stop.isPending}
                    aria-label={intl.formatMessage(messages.stopLabel, { schedule: name })}
                    onClick={() => stop.start(email)}
                  >
                    {intl.formatMessage(messages.stop)}
                  </Button>
                )}
              </Row>
            </ListItem>
          );
        })}
      </List>
    </OptionSection>
  );
}
