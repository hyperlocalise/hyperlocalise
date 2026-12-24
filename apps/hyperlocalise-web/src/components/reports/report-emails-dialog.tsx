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

import { EnvelopeIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { type IntlShape, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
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
import {
  REPORT_EMAIL_FREQUENCIES,
  type ReportEmail,
  type ReportEmailFrequency,
} from "@/lib/go-svc/go-svc-reports-api";
import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import {
  isReportEmailReport,
  REPORT_EMAILS_HASH,
  reportEmailState,
  reportEmailView,
  type ReportEmailReport,
} from "./report-email-view";
import { reportEmailsMessages as messages } from "./report-emails.messages";
import { stepLabel } from "./report-format";
import { ReportLoadFailed } from "./report-section";
import { ReportSelect } from "./reports-filter-bar";
import { reportsPageMessages } from "./reports-page.messages";
import {
  isRefusedRead,
  useReportEmails,
  useSaveReportEmail,
  useStopReportEmail,
  type ReportSettings,
} from "./reports-queries";
import { buildReportsHref, type ReportsUrlState } from "./reports-url-state";

const REPORT_NAMES = {
  activity: reportsPageMessages.tabActivity,
  words: reportsPageMessages.tabWords,
  contributors: reportsPageMessages.tabContributors,
  time: reportsPageMessages.tabTime,
  ai: reportsPageMessages.tabAi,
  costs: reportsPageMessages.tabCosts,
  budgets: reportsPageMessages.tabBudgets,
} satisfies Record<ReportEmailReport, unknown>;

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** A weekday's name; 1 is Monday, as 5 January 2026 was. */
function weekdayName(intl: IntlShape, weekday: number) {
  return intl.formatDate(new Date(Date.UTC(2026, 0, 4 + weekday)), {
    weekday: "long",
    timeZone: "UTC",
  });
}

function nextDate(intl: IntlShape, email: ReportEmail) {
  return intl.formatDate(email.nextRunAt, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: displayTimeZone(intl),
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
function filtersOf(intl: IntlShape, state: ReportsUrlState, settings: ReportSettings) {
  const project = settings.projects.find(({ id }) => id === state.projectId);
  return [
    state.projectId
      ? (project?.name ?? intl.formatMessage(messages.deletedProject))
      : intl.formatMessage(messages.wholeWorkspace),
    ...(state.jobId ? [intl.formatMessage(messages.oneTask)] : []),
    ...(state.targetLocale ? [state.targetLocale] : []),
    ...(state.step === "review" ? [stepLabel(intl, state.step)] : []),
    ...(state.person ? [intl.formatMessage(reportsPageMessages.onePerson)] : []),
    ...(Object.keys(state.aiFilters).length > 0 ? [intl.formatMessage(messages.moreFilters)] : []),
  ];
}

/**
 * Opens the schedule for getting the open report by email. The link in each email ends in
 * `#report-emails`, which opens it with the page.
 */
export function ReportEmailsButton(props: {
  organizationSlug: string;
  report: ReportEmailReport;
  state: ReportsUrlState;
  settings: ReportSettings;
}) {
  const intl = useIntl();
  const scheduledMark = useDoneMark();
  // Rendered once the page's settings have loaded, so never on the server.
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && window.location.hash === `#${REPORT_EMAILS_HASH}`,
  );

  function close() {
    setOpen(false);
    // Reloading or sharing the page afterwards should not open this again.
    if (window.location.hash === `#${REPORT_EMAILS_HASH}`)
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  return (
    <>
      {scheduledMark.markAt()}
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <EnvelopeIcon data-icon="inline-start" />
        {intl.formatMessage(messages.open)}
      </Button>
      {open ? (
        // A link in the list opens another report behind the dialog, which then starts from that
        // report's own schedule.
        <ReportEmailsDialog
          key={`${props.report}?${reportEmailView(props.report, props.state)}`}
          {...props}
          onScheduled={(saved) =>
            scheduledMark.show(
              intl.formatMessage(messages.scheduled, { date: nextDate(intl, saved) }),
            )
          }
          onClose={close}
        />
      ) : null}
    </>
  );
}

export function ReportEmailsDialog({
  organizationSlug,
  report,
  state,
  settings,
  onScheduled,
  onClose,
}: {
  organizationSlug: string;
  report: ReportEmailReport;
  state: ReportsUrlState;
  settings: ReportSettings;
  onScheduled: (saved: ReportEmail) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const emails = useReportEmails(organizationSlug);
  const save = useSaveReportEmail(organizationSlug);
  const [chosen, setChosen] = useState<{ frequency?: ReportEmailFrequency; weekday?: number }>({});
  const [error, setError] = useState<string | null>(null);

  const view = reportEmailView(report, state);
  const existing = emails.data?.find((email) => email.report === report && email.view === view);
  const frequency = chosen.frequency ?? existing?.frequency ?? "weekly";
  const weekday = chosen.weekday ?? existing?.weekday ?? 1;
  const kept = Boolean(emails.data) && emails.isError && !isRefusedRead(emails.error);

  const covers = {
    daily: messages.dailyCovers,
    weekly: messages.weeklyCovers,
    monthly: messages.monthlyCovers,
  } satisfies Record<ReportEmailFrequency, unknown>;

  async function submit() {
    setError(null);
    try {
      const saved = await save.mutateAsync({
        report,
        view,
        frequency,
        weekday: frequency === "weekly" ? weekday : null,
        timeZone: displayTimeZone(intl),
      });
      onScheduled(saved);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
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
              ...filtersOf(intl, reportEmailState(report, view), settings),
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
                organizationSlug={organizationSlug}
                emails={emails.data}
                settings={settings}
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
            onClick={() => void submit()}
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
  organizationSlug,
  emails,
  settings,
}: {
  organizationSlug: string;
  emails: ReportEmail[];
  settings: ReportSettings;
}) {
  const intl = useIntl();
  const stoppedRow = useRemovedRow(emails, emailKey);
  const stop = useStopReportEmail(organizationSlug, (id) => {
    const email = emails.find((row) => row.id === id);
    if (email) stoppedRow.remove(email, intl.formatMessage(messages.stopped));
  });
  const reportsPath = `/org/${organizationSlug}/reports`;

  async function stopEmail(id: string) {
    try {
      await stop.mutateAsync(id);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : String(failure));
    }
  }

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
                  <Text size="small">
                    {state ? (
                      <Link
                        className="underline-offset-4 hover:underline"
                        href={buildReportsHref(reportsPath, state)}
                      >
                        {name}
                      </Link>
                    ) : (
                      name
                    )}
                  </Text>
                  <Text size="xsmall" tone="subtle">
                    {[
                      ...(state ? filtersOf(intl, state, settings) : []),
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
                    onClick={() => void stopEmail(email.id)}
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
