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
import { type IntlShape, useIntl } from "react-intl";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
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
import { ReportSelect } from "@/packages/reports/showing-figures/report-select";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { reportNamesMessages } from "@/packages/reports/filtering-reports/report-names.messages";
import type { ReportRead } from "@/packages/reports/showing-figures/report-read";
import { type ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";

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

/** A weekday's name; 1 is Monday, as 5 January 2026 was. */
function weekdayName(intl: IntlShape, weekday: number) {
  return intl.formatDate(new Date(Date.UTC(2026, 0, 4 + weekday)), {
    weekday: "long",
    timeZone: "UTC",
  });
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

/** What a report email is narrowed to, as the page's filter chips say it. */
function filtersOf(intl: IntlShape, state: ReportsUrlState, projects: ReportProject[]) {
  const project = projects.find(({ id }) => id === state.projectId);
  return [
    state.projectId
      ? (project?.name ?? intl.formatMessage(messages.deletedProject))
      : intl.formatMessage(messages.wholeWorkspace),
    ...(state.jobId ? [intl.formatMessage(messages.oneTask)] : []),
    ...(state.targetLocale ? [state.targetLocale] : []),
    ...(state.step === "review" ? [stepLabel(intl, state.step)] : []),
    ...(state.person ? [intl.formatMessage(reportsFiltersMessages.onePerson)] : []),
    ...(Object.keys(state.aiFilters).length > 0 ? [intl.formatMessage(messages.moreFilters)] : []),
  ];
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
  const [error, setError] = useState<string | null>(null);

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
    onStart: () => setError(null),
    run: onSave,
    onDone: (saved) => {
      onScheduled(saved);
      onClose();
    },
    onFail: (_schedule, cause) => setError(cause instanceof Error ? cause.message : String(cause)),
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
    <Dialog open onOpenChange={(open) => (open || save.isPending ? null : onClose())}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage(messages.title)}</DialogTitle>
          <DialogDescription>{intl.formatMessage(messages.description)}</DialogDescription>
        </DialogHeader>
        <Rows spacing="2u">
          <Text size="small" weight="medium">
            {[
              intl.formatMessage(REPORT_NAMES[report]),
              ...filtersOf(intl, reportEmailState(report, view), projects),
            ].join(" · ")}
          </Text>
          {emails.isPending ? <Skeleton shape="control" height={9} width="full" /> : null}
          {emails.isError ? (
            <ReportLoadFailed error={emails.error} kept={kept} retry={emails.refetch} />
          ) : null}
          {emails.data ? (
            <>
              <Box display="grid" spacing="2u">
                <ReportSelect
                  width="full"
                  label={intl.formatMessage(messages.frequency)}
                  value={frequency}
                  options={REPORT_EMAIL_FREQUENCIES.map((value) => ({
                    value,
                    label: intl.formatMessage(messages[value]),
                  }))}
                  onChange={(value) =>
                    setChosen({ ...chosen, frequency: value as ReportEmailFrequency })
                  }
                />
                {frequency === "weekly" ? (
                  <ReportSelect
                    width="full"
                    label={intl.formatMessage(messages.weekday)}
                    value={String(weekday)}
                    options={WEEKDAYS.map((value) => ({
                      value: String(value),
                      label: weekdayName(intl, value),
                    }))}
                    onChange={(value) => setChosen({ ...chosen, weekday: Number(value) })}
                  />
                ) : null}
              </Box>
              <Text size="xsmall" tone="subtle">
                {intl.formatMessage(
                  report === "budgets" ? messages.budgetsCover : covers[frequency],
                )}
              </Text>
              {error ? <FieldError data-slot="field-error">{error}</FieldError> : null}
              <ReportEmailsList
                emails={emails.data}
                projects={projects}
                renderReportLink={renderReportLink}
                onStop={onStop}
              />
            </>
          ) : null}
        </Rows>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            {intl.formatMessage(messages.close)}
          </Button>
          <Button
            pending={save.isPending}
            pendingLabel={intl.formatMessage(messages.saving)}
            disabled={!emails.data}
            onClick={() => submit()}
          >
            {intl.formatMessage(existing ? messages.save : messages.schedule)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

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
  const stoppedRow = useRemovedRow(emails, emailKey);
  const stop = useAction({
    run: (email: ReportEmail) =>
      onStop(email.id, () => stoppedRow.remove(email, intl.formatMessage(messages.stopped))),
    onFail: (_email, cause) => toast.error(cause instanceof Error ? cause.message : String(cause)),
  });

  if (stoppedRow.rows.length === 0) return null;

  return (
    <Rows spacing="1u">
      <Title tagName="h3" typographyRole="label-title">
        {intl.formatMessage(messages.listTitle)}
      </Title>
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
                  <Text size="xsmall" tone="subtle">
                    {[
                      ...(state ? filtersOf(intl, state, projects) : []),
                      intl.formatMessage(messages.next, { date: nextDate(intl, email) }),
                    ].join(" · ")}
                  </Text>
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
    </Rows>
  );
}
