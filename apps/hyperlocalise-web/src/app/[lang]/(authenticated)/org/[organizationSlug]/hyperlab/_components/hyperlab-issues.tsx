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
import { useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import {
  ExperimentIssues,
  issueText,
} from "@/packages/hyperlab/running-experiments/experiment-issues";

import { HyperlabRequestError, type HyperlabIssue } from "./hyperlab-api";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";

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
    const reasons = issuesFromError(error).flatMap((issue) => issueText(intl, issue) ?? []);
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
  title?: ReactNode;
}) {
  return (
    <ExperimentIssues
      issues={issues}
      title={title}
      renderExperimentLink={(experimentId, name) => (
        <Link
          href={`/org/${organizationSlug}/hyperlab/experiments/${experimentId}`}
          className="underline underline-offset-4"
        >
          {name}
        </Link>
      )}
    />
  );
}
