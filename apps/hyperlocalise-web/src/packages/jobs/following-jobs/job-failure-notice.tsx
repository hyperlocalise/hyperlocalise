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
import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import type { JobLinkRenderer } from "./job-activity-view";

import { jobFailureCodeMessage } from "./job-failure-code";
import { jobFailureCodeMessages } from "./job-failure-code.messages";
import { jobFailureNoticeMessages as messages } from "./job-failure-notice.messages";

/**
 * One place that says why a job failed and what to do next. A known cause comes first, then the
 * recorded message; a known failure code fills in when neither was recorded.
 */
export type JobFailureNoticeDetails = {
  /** What was recorded, as a sentence. */
  reason: string | null;
  failedLocales: string[];
  followUpJobId: string | null;
  code: string | null;
  /** Why most of the job's failed strings failed. More exact than `code`, but often missing. */
  cause: string | null;
};

export function JobFailureNotice({
  details,
  renderJobLink,
  variant,
  action,
  actionNotice,
  showDetails = true,
}: {
  details: JobFailureNoticeDetails;
  /** Left out when the job that goes on with the rest can't be opened. */
  renderJobLink?: JobLinkRenderer;
  variant: "failed" | "partial";
  /** The next step, such as a Retry button. */
  action?: ReactNode;
  /** What `action` could not do, shown under it. */
  actionNotice?: ReactNode;
  /** Turn off when the failed run is on the page, which has the locales and the error code. */
  showDetails?: boolean;
}) {
  const intl = useIntl();
  const recorded = details.reason;
  const codeMessage = jobFailureCodeMessage(details.code);
  const causeMessage = jobFailureCodeMessage(details.cause);
  // A partly finished job needs no "No reason was recorded": its title already says what is left.
  const fallback = codeMessage ?? (variant === "failed" ? jobFailureCodeMessages.noReason : null);
  const headline = causeMessage
    ? intl.formatMessage(causeMessage)
    : (recorded ?? (fallback ? intl.formatMessage(fallback) : null));
  const followUp =
    renderJobLink && details.followUpJobId
      ? renderJobLink({
          jobId: details.followUpJobId,
          children: <FormattedMessage {...messages.followUpLink} />,
        })
      : null;

  const isFailed = variant === "failed";
  return (
    <Rows spacing="1u">
      <Alert intent={isFailed ? "destructive" : "warning"} announce="static">
        <Row spacing="2u" alignY="center" alignX="spaceBetween" collapseBelow="small">
          <Row spacing="1u" alignY="start" width="auto" minWidth="0">
            <Box paddingTop="0.25u">
              <WarningCircleIcon
                aria-hidden
                className={isFailed ? "size-4 text-destructive" : "size-4 text-warning"}
              />
            </Box>
            <Rows spacing="0.25u" minWidth="0">
              <Text weight="medium" size="small" tone={isFailed ? "critical" : "warn"}>
                <FormattedMessage {...(isFailed ? messages.failedTitle : messages.partialTitle)} />
              </Text>
              {headline ? (
                <Text size="small" tone="content">
                  {headline}
                </Text>
              ) : null}
              {showDetails && details.failedLocales.length > 0 ? (
                <Text size="small" tone="content">
                  <FormattedMessage
                    {...messages.failedLocales}
                    values={{ locales: <LanguageList locales={details.failedLocales} /> }}
                  />
                </Text>
              ) : null}
              {showDetails && details.code ? (
                <details className="text-xs text-foreground">
                  <summary className="w-fit cursor-pointer">
                    <FormattedMessage {...messages.technicalDetails} />
                  </summary>
                  <code className="mt-1 block wrap-anywhere">
                    {[details.code, details.cause].filter(Boolean).join(" · ")}
                  </code>
                </details>
              ) : null}
            </Rows>
          </Row>
          {action || followUp ? (
            <Row spacing="1.5u" alignY="center" width="auto">
              {followUp ? (
                <Text tagName="span" size="small" tone="content">
                  {followUp}
                </Text>
              ) : null}
              {action}
            </Row>
          ) : null}
        </Row>
      </Alert>
      {actionNotice}
    </Rows>
  );
}
