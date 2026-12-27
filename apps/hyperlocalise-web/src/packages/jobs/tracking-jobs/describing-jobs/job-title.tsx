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

import { ProblemIcon } from "@/components/ui/app-icons";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { jobListMessages as messages } from "../job-list.messages";
import type { TrackedJob } from "../tracked-job";
import { JobUrgentBadge } from "../urgent-badge";

function jobFailureSummary(job: TrackedJob) {
  if (job.status !== "failed" && job.status !== "succeeded") return "";
  return [job.status === "failed" ? job.failureReason : null, job.unfinishedLocales]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

/** The name of a job, with its kind, ID and languages under it, and why it failed. */
export function JobTitle({
  job,
  showLanguages = true,
}: {
  job: TrackedJob;
  /** Off where the languages have a place of their own. */
  showLanguages?: boolean;
}) {
  const { locales } = job;
  const failureSummary = jobFailureSummary(job);

  return (
    <Box tagName="span" minWidth="0">
      <Row tagName="span" spacing="0.5u" alignY="center" constrainChildren={false} width="auto">
        <Text tagName="span" lineClamp={1} weight="medium" tone="content" size="inherit">
          {job.name}
        </Text>
        <JobUrgentBadge job={job} />
      </Row>
      <Box tagName="span" display="block" paddingTop="0.25u">
        <Text
          tagName="span"
          display="block"
          lineClamp={1}
          size="xsmall"
          weight="regular"
          tone="subtle"
        >
          <FormattedMessage
            {...messages.kindWithTaskId}
            values={{
              kind: job.kind,
              taskId: job.taskId,
            }}
          />
          {showLanguages && locales.length ? (
            <>
              {" "}
              · <LanguageList locales={locales} show="code" limit={4} />
            </>
          ) : null}
        </Text>
      </Box>
      {failureSummary ? (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <Row
                tagName="span"
                spacing="0.5u"
                alignY="center"
                width="auto"
                minWidth="0"
                textSize="xsmall"
                textTone="critical"
              />
            }
          >
            <ProblemIcon aria-hidden className="size-3.5 shrink-0" weight="fill" />
            <Text tagName="span" lineClamp={1} size="inherit" weight="regular">
              {failureSummary}
            </Text>
          </TooltipTrigger>
          <TooltipContent>{failureSummary}</TooltipContent>
        </Tooltip>
      ) : null}
    </Box>
  );
}
