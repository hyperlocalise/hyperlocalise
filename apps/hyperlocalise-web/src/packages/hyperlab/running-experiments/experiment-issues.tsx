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
import type { ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Box } from "@/components/ui/layout/box";
import { List } from "@/components/ui/list";

import type { HyperlabIssue, HyperlabIssueCode } from "./experiment";
import { experimentIssuesMessages as messages } from "./experiment-issues.messages";

export type RenderExperimentLink = (experimentId: string, name: string | undefined) => ReactNode;

const ISSUE_MESSAGES: Record<HyperlabIssueCode, MessageDescriptor> = {
  no_control: messages.issueNoControl,
  split_total: messages.issueSplitTotal,
  ended_schedule: messages.issueEndedSchedule,
  no_enabled_flag: messages.issueNoEnabledFlag,
  variant_without_flag: messages.issueVariantWithoutFlag,
  pack_without_flag: messages.issuePackWithoutFlag,
  pack_revoked: messages.issuePackRevoked,
  pack_unpublished: messages.issuePackUnpublished,
  pack_format_mismatch: messages.issuePackFormat,
  pack_locale_limited: messages.issuePackLocales,
  flag_conflict: messages.issueFlagConflict,
};

/** One problem as a sentence, or null for a code from a newer server that has no text here yet. */
export function issueText(intl: IntlShape, issue: HyperlabIssue): string | null {
  const message = ISSUE_MESSAGES[issue.code] as MessageDescriptor | undefined;
  return message
    ? intl.formatMessage(message, {
        variant: issue.variantKey ?? "",
        distribution: issue.distributionName ?? "",
        locales: intl.formatList(issue.locales ?? [], { type: "disjunction" }),
        flag: issue.flagKey ?? "",
        experiment: issue.experimentName ?? "",
      })
    : null;
}

/** What stops an experiment from running, then what changes its results. */
export function ExperimentIssues({
  renderExperimentLink,
  issues,
  title,
}: {
  /** Links to the experiment that uses the same flag. */
  renderExperimentLink: RenderExperimentLink;
  issues: readonly HyperlabIssue[];
  /** Replaces the heading above blocking problems, for an experiment that already runs. */
  title?: ReactNode;
}) {
  const blocking = issues.filter((issue) => issue.blocking);
  const warnings = issues.filter((issue) => !issue.blocking);
  return (
    <>
      {blocking.length > 0 ? (
        <Alert announce="static" variant="destructive">
          <WarningIcon aria-hidden />
          <AlertTitle>{title ?? <FormattedMessage {...messages.issuesBlocking} />}</AlertTitle>
          <AlertDescription>
            <IssueList renderExperimentLink={renderExperimentLink} issues={blocking} />
          </AlertDescription>
        </Alert>
      ) : null}
      {warnings.length > 0 ? (
        <Alert announce="static">
          <WarningIcon aria-hidden />
          <AlertTitle>
            <FormattedMessage {...messages.issuesWarning} />
          </AlertTitle>
          <AlertDescription>
            <IssueList renderExperimentLink={renderExperimentLink} issues={warnings} />
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}

function IssueList({
  renderExperimentLink,
  issues,
}: {
  /** Links to the experiment that uses the same flag. */
  renderExperimentLink: RenderExperimentLink;
  issues: readonly HyperlabIssue[];
}) {
  const intl = useIntl();
  return (
    <List marker="disc" spacing="0.5u">
      {issues.map((issue) => {
        // A newer server can send a code this page does not know yet.
        const message = ISSUE_MESSAGES[issue.code] as MessageDescriptor | undefined;
        return message ? (
          <Box
            tagName="li"
            key={[issue.code, issue.variantKey, issue.flagKey, issue.experimentId].join(":")}
          >
            <FormattedMessage
              {...message}
              values={{
                variant: issue.variantKey ?? "",
                distribution: issue.distributionName ?? "",
                locales: intl.formatList(issue.locales ?? [], { type: "disjunction" }),
                flag: issue.flagKey ?? "",
                experiment: issue.experimentId
                  ? renderExperimentLink(issue.experimentId, issue.experimentName)
                  : "",
              }}
            />
          </Box>
        ) : null;
      })}
    </List>
  );
}
