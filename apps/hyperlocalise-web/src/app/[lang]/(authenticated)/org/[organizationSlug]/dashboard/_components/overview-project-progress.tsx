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
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

import {
  APPROVED_TONE_CLASS,
  AWAITING_TONE_CLASS,
  UNTRANSLATED_TONE_CLASS,
} from "../../projects/[projectId]/_components/project-overview-word-progress";
import { formatDueLabel, formatTimeAgo } from "./overview-format";
import type { OverviewProgressState } from "./overview-state-model";
import { overviewStateMessages as messages } from "./overview-state.messages";

function LegendItem({ toneClassName, children }: { toneClassName: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-1.5 rounded-full", toneClassName)} aria-hidden />
      {children}
    </span>
  );
}

/**
 * How far a project's translations are, with its languages and what comes next. A value that is not
 * available is left out rather than shown as zero.
 */
export function OverviewProjectProgress({
  state,
  nextDueAt,
  deliveryFailed,
  showAwaitingLanguages,
  now,
}: {
  state: OverviewProgressState;
  nextDueAt: string | null;
  deliveryFailed: boolean;
  showAwaitingLanguages: boolean;
  now: number;
}) {
  const intl = useIntl();

  if (state.status === "loading") {
    return (
      <Box display="flex" flexDirection="column" spacing="1u" paddingTop="0.5u" aria-hidden>
        <Skeleton shape="round" height={1.25} width="full" />
        <Skeleton shape="tile" height={4} width="1/2" />
      </Box>
    );
  }

  const progress = state.status === "ready" ? state.progress : null;
  const due = nextDueAt ? formatDueLabel(nextDueAt, now, intl) : null;
  let next: string[] = [];
  if (deliveryFailed) {
    next = [intl.formatMessage(messages.syncBlocked)];
  } else if (progress && showAwaitingLanguages && progress.awaitingLanguageCount > 0) {
    next = [
      intl.formatMessage(messages.languagesAwaiting, { count: progress.awaitingLanguageCount }),
    ];
  } else {
    if (progress) {
      next.push(intl.formatMessage(messages.languageCount, { count: progress.locales.length }));
    }
    if (due) {
      next.push(due);
    } else if (progress?.isComplete && progress.lastActivityAt) {
      next.push(
        intl.formatMessage(messages.updatedAgo, {
          time: formatTimeAgo(progress.lastActivityAt, now, intl),
        }),
      );
    }
  }
  if (!progress && next.length === 0) return null;

  return (
    <Box display="flex" flexDirection="column" spacing="1u" paddingTop="0.5u">
      {progress ? (
        <div
          role="img"
          aria-label={intl.formatMessage(messages.progressLabel, {
            reviewed: progress.approvedPercent,
            awaiting: progress.awaitingPercent,
            untranslated: progress.untranslatedPercent,
          })}
          className="flex h-[5px] w-full overflow-hidden rounded-full bg-muted"
        >
          <span className={APPROVED_TONE_CLASS} style={{ width: `${progress.approvedPercent}%` }} />
          <span className={AWAITING_TONE_CLASS} style={{ width: `${progress.awaitingPercent}%` }} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs leading-4 text-muted-foreground tabular-nums">
        {progress ? (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <LegendItem toneClassName={APPROVED_TONE_CLASS}>
              {intl.formatMessage(messages.reviewedPercent, { percent: progress.approvedPercent })}
            </LegendItem>
            {progress.awaitingPercent > 0 ? (
              <LegendItem toneClassName={AWAITING_TONE_CLASS}>
                {intl.formatMessage(messages.awaitingPercent, {
                  percent: progress.awaitingPercent,
                })}
              </LegendItem>
            ) : null}
            {progress.untranslatedPercent > 0 ? (
              <LegendItem toneClassName={UNTRANSLATED_TONE_CLASS}>
                {intl.formatMessage(messages.untranslatedPercent, {
                  percent: progress.untranslatedPercent,
                })}
              </LegendItem>
            ) : null}
          </span>
        ) : null}
        <span>{next.join(" · ")}</span>
      </div>
    </Box>
  );
}
