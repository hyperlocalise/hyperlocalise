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
import { useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { issueText } from "@/packages/hyperlab/running-experiments/experiment-issues";

import { issuesFromError } from "./request-error";
import { useHyperlabFailureMessages as messages } from "./use-hyperlab-failure.messages";

/**
 * `useFailureNotice` for Hyperlab: `show` also lists the problems that a running experiment would
 * get from a refused change. `explain` gives that reason alone, for a dialog.
 */
export function useHyperlabFailure() {
  const intl = useIntl();
  const { show, clear, notice } = useFailureNotice();
  const explain = (error: unknown) => {
    const reasons = issuesFromError(error).flatMap((issue) => issueText(intl, issue) ?? []);
    return reasons.length > 0
      ? intl.formatMessage(messages.refusedReason, { reasons: reasons.join(" ") })
      : error instanceof Error
        ? error.message
        : String(error);
  };
  return {
    clear,
    notice,
    explain,
    show: (title: MessageDescriptor, error: unknown) =>
      show(intl.formatMessage(title), explain(error)),
  };
}
