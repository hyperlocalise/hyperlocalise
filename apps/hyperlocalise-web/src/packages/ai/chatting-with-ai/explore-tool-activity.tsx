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
import { CaretDownIcon } from "@phosphor-icons/react";
import { ScrambleText } from "dot-anime-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Task, TaskContent, TaskTrigger } from "./showing-activity/task";
import { Text } from "@/components/ui/typography";
import {
  getExploreRollupStats,
  getToolName,
  getToolPartSubject,
  isToolPartFailed,
  isToolPartRunning,
  type ToolPart,
} from "./tool-activity";
import { toolActivityMessages } from "./tool-activity.messages";

function formatLiveExploreLabel(intl: ReturnType<typeof useIntl>, part: ToolPart): string {
  const toolName = getToolName(part);
  const detail = getToolPartSubject(part);

  switch (toolName) {
    case "grep":
    case "fuzzySearch":
      return detail
        ? intl.formatMessage(toolActivityMessages.searchingDetail, { detail })
        : intl.formatMessage(toolActivityMessages.searching);
    case "read":
      return detail
        ? intl.formatMessage(toolActivityMessages.readingDetail, { detail })
        : intl.formatMessage(toolActivityMessages.reading);
    case "glob":
      return detail
        ? intl.formatMessage(toolActivityMessages.findingDetail, { detail })
        : intl.formatMessage(toolActivityMessages.findingFiles);
    case "detectRepoConfig":
      return intl.formatMessage(toolActivityMessages.checkingRepoConfig);
    case "gitHistory":
      return intl.formatMessage(toolActivityMessages.checkingGitHistory);
    default:
      return intl.formatMessage(toolActivityMessages.working);
  }
}

function formatExploreRollupLabel(
  intl: ReturnType<typeof useIntl>,
  parts: ToolPart[],
  hasFailed: boolean,
): string {
  const { subject, readCount, onlyReads, count } = getExploreRollupStats(parts);

  if (hasFailed) {
    return subject
      ? intl.formatMessage(toolActivityMessages.exploreFailedSubject, { subject })
      : intl.formatMessage(toolActivityMessages.exploreFailed);
  }

  if (onlyReads) {
    if (readCount === 1 && subject) {
      return intl.formatMessage(toolActivityMessages.openedFile, { subject });
    }
    return intl.formatMessage(toolActivityMessages.openedFiles, {
      count: readCount || parts.length,
    });
  }

  if (subject) {
    return intl.formatMessage(toolActivityMessages.exploredSubject, { subject, count });
  }
  return intl.formatMessage(toolActivityMessages.exploredCodebase, { count });
}

/**
 * Puts an agent's reading and searching on one line, because each call alone says little. For a call
 * that changes something, use `Tool`.
 */
export function ExploreToolActivity({
  parts,
  renderToolPart,
}: {
  parts: ToolPart[];
  renderToolPart: (part: ToolPart, index: number) => ReactNode;
}) {
  const intl = useIntl();
  const shouldReduceMotion = useReducedMotion();
  const latestPart = parts.at(-1);
  const isLive = parts.some(isToolPartRunning);
  const hasFailed = parts.some(isToolPartFailed);
  // Controlled: defaultOpen would not reopen when a mounted rollup later fails.
  const [open, setOpen] = useState(hasFailed);

  useEffect(() => {
    if (hasFailed) {
      setOpen(true);
    }
  }, [hasFailed]);

  if (!latestPart) {
    return null;
  }

  // Prefer the failure rollup while any grouped tool has already failed/denied,
  // even if a sibling explore call is still pending.
  if (isLive && !hasFailed) {
    const liveLabel = formatLiveExploreLabel(intl, latestPart);
    return (
      <div
        className="mb-1 min-w-0 py-0.5 text-sm text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        <ScrambleText
          key={`${latestPart.toolCallId}:${liveLabel}`}
          text={liveLabel}
          duration={600}
          interval={28}
          animate={!shouldReduceMotion}
          className="block truncate"
        />
      </div>
    );
  }

  const rollupLabel = formatExploreRollupLabel(intl, parts, hasFailed);

  return (
    <Task open={open} onOpenChange={setOpen}>
      <TaskTrigger title={rollupLabel} tone={hasFailed ? "critical" : "subtle"}>
        <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
          {rollupLabel}
        </Text>
        <CaretDownIcon className="size-3.5 shrink-0 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 group-aria-expanded:rotate-180 group-aria-expanded:opacity-100" />
      </TaskTrigger>
      <TaskContent>{parts.map((part, index) => renderToolPart(part, index))}</TaskContent>
    </Task>
  );
}
