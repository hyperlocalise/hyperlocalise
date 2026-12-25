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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { issuesFromError } from "@/packages/hyperlab/explaining-failures/request-error";
import { SaveErrorAlert } from "@/packages/hyperlab/explaining-failures/save-error-alert";
import {
  ExperimentIssues,
  type RenderExperimentLink,
} from "@/packages/hyperlab/running-experiments/experiment-issues";
import { saveErrorAlertMessages } from "@/packages/hyperlab/explaining-failures/save-error-alert.messages";

/** A refused change to a running experiment lists its problems; anything else gives one reason. */
export function AssignmentError({
  error,
  renderIssueLink,
}: {
  error: Error;
  renderIssueLink: RenderExperimentLink;
}) {
  const issues = issuesFromError(error);
  return issues.length > 0 ? (
    <Box role="alert">
      <ExperimentIssues
        renderExperimentLink={renderIssueLink}
        issues={issues}
        title={<FormattedMessage {...saveErrorAlertMessages.saveFailedTitle} />}
      />
    </Box>
  ) : (
    <SaveErrorAlert error={error} />
  );
}
