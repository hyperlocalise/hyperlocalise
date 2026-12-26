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
import { render } from "@react-email/render";
import { Resend } from "resend";

import { brandLogomarkDarkModePngSrc } from "@/lib/brand/brand-assets";
import { reportEmailQuery } from "@/components/reports/report-email-query";
import {
  isReportEmailReport,
  REPORT_EMAILS_HASH,
  reportEmailState,
  type ReportEmailReport,
} from "@/packages/reports/emailing-reports/report-email-view";
import { buildReportsHref } from "@/packages/reports/filtering-reports/reports-url-state";
import { ReportEmail, reportEmailPlainText, reportEmailSubject } from "@/emails/report-email";
import { env } from "@/lib/env";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { DueReportEmail, ReportEmailOutcome } from "@/lib/go-svc/go-svc-reports-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  formatReportDates,
  formatReportDay,
  REPORT_EMAIL_TITLES,
  reportEmailContent,
  reportEmailFilters,
} from "@/lib/reporting/report-email-content";
import { reportWeekStart } from "@/lib/user-preferences/user-preferences";

const logger = createLogger("report-emails");

/** Reports are heavy reads that go-svc runs two at a time per workspace. */
const CONCURRENCY = 2;
/** A longer CSV is left out, so the email still arrives; the report itself has all of it. */
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Settling an email may run past the time for sending, but not for long. */
const FINISH_TIME_LIMIT_MS = 10_000;

type Mailer = { resend: Resend; from: string };
type ReportsApi = GoSvcClient["reports"];

function mailer(): Mailer | null {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_ADDRESS) return null;
  return {
    resend: new Resend(env.RESEND_API_KEY),
    from: env.RESEND_FROM_NAME
      ? `${env.RESEND_FROM_NAME} <${env.RESEND_FROM_ADDRESS}>`
      : env.RESEND_FROM_ADDRESS,
  };
}

function appOrigin() {
  return env.HYPERLOCALISE_PUBLIC_APP_URL ?? "http://localhost:3000";
}

async function buildEmail(
  due: DueReportEmail,
  report: ReportEmailReport,
  reports: ReportsApi,
  signal: AbortSignal,
) {
  // The days an email covers have all ended, so "today" is only the day it is due.
  const today = due.runAt.slice(0, 10);
  const state = reportEmailState(report, due.view, { from: due.from, to: due.to });
  const body = {
    organizationId: due.organizationId,
    userId: due.userId,
    query: reportEmailQuery(
      due.organizationSlug,
      report,
      state,
      today,
      reportWeekStart(due.weekStart ?? "auto"),
    ),
  };
  const answer = await reports.internal(report, body, { signal });
  const file = await reports.internalCsv(report, body, { signal });
  const attached = file.blob.size <= MAX_ATTACHMENT_BYTES;

  const reportsPath = `${appOrigin()}/org/${encodeURIComponent(due.organizationSlug)}/reports`;
  const reportUrl = buildReportsHref(reportsPath, state);
  const props = {
    title: REPORT_EMAIL_TITLES[report],
    workspaceName: due.organizationName,
    // Budgets are read as they stand, not for the days the email covers.
    dates: report === "budgets" ? `As of ${formatReportDay(today)}` : formatReportDates(due),
    filters: reportEmailFilters(state, due.projectName),
    frequency: due.frequency,
    content: reportEmailContent(report, answer),
    stillUpdating: answer.stillUpdating,
    attached,
    reportUrl,
    settingsUrl: `${reportUrl}#${REPORT_EMAILS_HASH}`,
    // Not the SVG: Gmail and Outlook do not show one.
    brandLogoUrl: `${appOrigin()}${brandLogomarkDarkModePngSrc}`,
  };
  return {
    subject: reportEmailSubject(props),
    html: await render(ReportEmail(props)),
    text: reportEmailPlainText(props),
    attachments: attached
      ? [
          {
            filename: `${report}-${report === "budgets" ? today : `${due.from}-to-${due.to}`}.csv`,
            content: Buffer.from(await file.blob.arrayBuffer()),
            contentType: "text/csv",
          },
        ]
      : [],
  };
}

/** Whether trying again later may work: not when go-svc understood the request and refused it. */
function outcomeOfFailedRead(error: unknown): ReportEmailOutcome {
  if (
    error instanceof GoSvcClientError &&
    error.status !== null &&
    [400, 403, 404].includes(error.status)
  )
    return { outcome: "skipped", error: error.code };
  return { outcome: "retry", error: "report_unavailable" };
}

async function deliver(
  due: DueReportEmail,
  { resend, from }: Mailer,
  reports: ReportsApi,
  signal: AbortSignal,
): Promise<ReportEmailOutcome> {
  if (!isReportEmailReport(due.report)) return { outcome: "skipped", error: "report_not_found" };
  if (reportEmailState(due.report, due.view).projectId && due.projectName === null)
    return { outcome: "skipped", error: "project_not_found" };

  let email: Awaited<ReturnType<typeof buildEmail>>;
  try {
    email = await buildEmail(due, due.report, reports, signal);
  } catch (error) {
    logger.warn({ reportEmailId: due.id, error }, "report could not be read for its email");
    return outcomeOfFailedRead(error);
  }

  // The same key for every try of one email, so one that was accepted is never sent twice.
  const { error } = await resend.emails.send(
    { from, to: [due.email], ...email },
    { idempotencyKey: `report-email/${due.id}/${due.runAt}` },
  );
  // An earlier try was accepted, with figures that have changed since.
  if (!error || error.name === "invalid_idempotent_request") return { outcome: "sent" };
  logger.warn(
    { reportEmailId: due.id, reason: error.name, status: error.statusCode },
    "report email was not accepted",
  );
  const refused = error.name === "validation_error" || error.name === "invalid_parameter";
  return refused
    ? { outcome: "skipped", error: "email_refused" }
    : { outcome: "retry", error: "email_not_sent" };
}

/** Sends the report emails that are due, until none is left or `signal` says to stop. */
export async function sendDueReportEmails({ signal }: { signal: AbortSignal }) {
  const results = { sent: 0, retry: 0, skipped: 0, failed: 0 };
  const mail = mailer();
  // Nothing is taken, so the emails stay due until there is a way to send them.
  if (!mail) return { ...results, configured: false };

  const { reports } = createGoSvcServerClient();
  while (!signal.aborted) {
    const due = await reports.claimEmails({ signal }).catch((error: unknown) => {
      if (signal.aborted) return [];
      throw error;
    });
    if (due.length === 0) break;
    await mapWithConcurrency(due, CONCURRENCY, async (email) => {
      // What this run has no time for is taken again once go-svc's lease on it ends.
      if (signal.aborted) return;
      try {
        const outcome = await deliver(email, mail, reports, signal);
        // Not the run's own signal: an email cut short by it still has to be handed back.
        await reports.finishEmail(email, outcome, {
          signal: AbortSignal.timeout(FINISH_TIME_LIMIT_MS),
        });
        results[outcome.outcome] += 1;
      } catch (error) {
        results.failed += 1;
        logger.error({ reportEmailId: email.id, error }, "report email failed");
      }
    });
  }
  return { ...results, configured: true };
}
