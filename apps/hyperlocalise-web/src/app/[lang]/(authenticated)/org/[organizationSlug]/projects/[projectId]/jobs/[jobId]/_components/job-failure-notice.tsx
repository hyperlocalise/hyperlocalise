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
import Link from "next/link";
import type { ReactNode } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  formatJobFailureReason,
  type JobFailureDetails,
} from "@/lib/projects/jobs/job-failure-details";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import type { JobActivityRun } from "./build-job-activity";
import { jobActivityViewMessages as timeline } from "./job-activity-view.messages";
import { jobFailureCodeMessage } from "./job-failure-code";
import { jobFailureCodeMessages } from "./job-failure-code.messages";
import { jobFailureNoticeMessages as messages } from "./job-failure-notice.messages";
import { retryStartedAt } from "./job-run-timeline";

/**
 * One place that says why a job failed and what to do next. A known cause comes first, then the
 * recorded message; a known failure code fills in when neither was recorded.
 */
export function JobFailureNotice({
  details,
  followUpHref,
  variant,
  action,
  run,
}: {
  run?: JobActivityRun;
  details: JobFailureDetails;
  followUpHref?: string | null;
  variant: "failed" | "partial";
  /** The next step, such as a Retry button. */
  action?: ReactNode;
}) {
  const intl = useIntl();
  const recorded = details.reason ? formatJobFailureReason(details.reason) : null;
  const codeMessage = jobFailureCodeMessage(details.code);
  const causeMessage = jobFailureCodeMessage(details.cause);
  const headline = causeMessage
    ? intl.formatMessage(causeMessage)
    : (recorded ?? intl.formatMessage(codeMessage ?? jobFailureCodeMessages.noReason));

  const utc = (date: string) =>
    intl.formatTime(date, { timeZone: "UTC", timeStyle: "medium", hour12: false }) + " UTC";
  const checkpoints = (run?.locales ?? []).flatMap(({ locale, status }) => {
    if (status !== "failed" || !run) return [];
    const progress = run.steps.findLast(
      (event) => event.type === "locale_progress" && event.locale === locale,
    );
    if (progress?.type !== "locale_progress") return [];
    const retry = run.steps.findLast(
      (event) => event.type === "locale_retrying" && event.locale === locale,
    );
    return [{ locale, progress, retry }];
  });
  const unreported = details.failedLocales.filter(
    (locale) => !checkpoints.some((item) => item.locale === locale),
  );
  return (
    <Alert intent={variant === "failed" ? "destructive" : "neutral"} announce="static">
      <WarningCircleIcon />
      <AlertTitle>
        <FormattedMessage
          {...(variant === "failed" ? messages.failedTitle : messages.partialTitle)}
        />
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2 [&_p:not(:last-child)]:mb-0">
        <Text tone="content" size="inherit">
          {headline}
        </Text>
        {checkpoints.map(({ locale, progress, retry }) => {
          return (
            <Box key={locale} textColor="foreground">
              <p>
                <FormattedMessage
                  {...timeline.progressUpdate}
                  values={{
                    locale,
                    done: progress.payload.translatedCount,
                    total: progress.payload.totalCount,
                  }}
                />
              </p>
              <Text size="xsmall" numeric="tabular">
                <FormattedMessage {...timeline.lastCheckpoint} /> {utc(progress.createdAt)}
                {retry?.type === "locale_retrying" && (
                  <>
                    {" "}
                    · <FormattedMessage {...timeline.retryStarted} /> {utc(retryStartedAt(retry))}
                  </>
                )}
              </Text>
            </Box>
          );
        })}
        {checkpoints.length > 0
          ? run?.locales
              .filter((item) => item.status === "completed")
              .map((item) => (
                <Text tone="content" size="inherit" key={item.locale}>
                  <FormattedMessage {...timeline.savedLocale} values={{ locale: item.locale }} />
                </Text>
              ))
          : null}
        {unreported.length > 0 ? (
          <p>
            <FormattedMessage
              {...messages.failedLocales}
              values={{ locales: unreported.join(", ") }}
            />
          </p>
        ) : null}
        {details.code ? (
          <details className="text-xs">
            <summary className="w-fit cursor-pointer">
              <FormattedMessage {...messages.technicalDetails} />
            </summary>
            <code className="mt-1 block break-all">
              {[details.code, details.cause].filter(Boolean).join(" · ")}
            </code>
          </details>
        ) : null}
        {action || (followUpHref && details.followUpJobId) ? (
          <Box display="flex" flexWrap="wrap" alignY="center" spacing="1.5u" paddingTop="0.5u">
            {action}
            {followUpHref && details.followUpJobId ? (
              <Link href={followUpHref} className="text-sm underline underline-offset-4">
                <FormattedMessage {...messages.followUpLink} />
              </Link>
            ) : null}
          </Box>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
