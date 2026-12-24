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
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { List } from "@/components/ui/list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Box } from "@/components/ui/layout/box";

import { HyperlabRequestError, type HyperlabIssue, type HyperlabIssueCode } from "./hyperlab-api";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";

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

/** The problems a refused change lists, or none when it was refused for another reason. */
export function issuesFromError(error: unknown): HyperlabIssue[] {
  if (!(error instanceof HyperlabRequestError) || error.code !== "experiment_not_ready") {
    return [];
  }
  const issues = (error.details as { issues?: HyperlabIssue[] } | undefined)?.issues;
  return Array.isArray(issues) ? issues : [];
}

/**
 * `useFailureNotice` for Hyperlab: `show` also lists the problems that a running experiment would
 * get from a refused change. `explain` gives that reason alone, for a dialog.
 */
export function useHyperlabFailure() {
  const intl = useIntl();
  const { show, clear, notice } = useFailureNotice();
  const explain = (error: Error) => {
    const reasons = issuesFromError(error).flatMap((issue) => {
      const message = ISSUE_MESSAGES[issue.code] as MessageDescriptor | undefined;
      return message
        ? [
            intl.formatMessage(message, {
              variant: issue.variantKey ?? "",
              distribution: issue.distributionName ?? "",
              locales: intl.formatList(issue.locales ?? [], { type: "disjunction" }),
              flag: issue.flagKey ?? "",
              experiment: issue.experimentName ?? "",
            }),
          ]
        : [];
    });
    return reasons.length > 0
      ? intl.formatMessage(messages.refusedReason, { reasons: reasons.join(" ") })
      : error.message;
  };
  return {
    clear,
    notice,
    explain,
    show: (title: MessageDescriptor, error: Error) =>
      show(intl.formatMessage(title), explain(error)),
  };
}

export function HyperlabIssues({
  organizationSlug,
  issues,
  title,
}: {
  organizationSlug: string;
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
            <IssueList organizationSlug={organizationSlug} issues={blocking} />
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
            <IssueList organizationSlug={organizationSlug} issues={warnings} />
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}

function IssueList({
  organizationSlug,
  issues,
}: {
  organizationSlug: string;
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
                experiment: issue.experimentId ? (
                  <Link
                    href={`/org/${organizationSlug}/hyperlab/experiments/${issue.experimentId}`}
                    className="underline underline-offset-4"
                  >
                    {issue.experimentName}
                  </Link>
                ) : (
                  ""
                ),
              }}
            />
          </Box>
        ) : null;
      })}
    </List>
  );
}
