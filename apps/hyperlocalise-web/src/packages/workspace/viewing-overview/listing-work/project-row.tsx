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
import { LanguageRoute } from "@/components/ui/language";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";

import type { OverviewProjectItem } from "../overview";
import { overviewProjectDueAt } from "../overview-format";
import type { OverviewJobNames, OverviewLinkRenderer } from "../overview-links";
import type { OverviewProgressState } from "../overview-mode";
import { overviewPageMessages as messages } from "../overview-page.messages";
import { overviewStateMessages as stateMessages } from "../overview-state.messages";
import { OverviewListRow } from "./list-row";
import { OverviewProjectProgress } from "./project-progress";

export function OverviewProjectRow({
  project,
  avatar,
  progress,
  assignedCount,
  showAwaitingLanguages,
  now,
  onOpen,
  jobNames,
  renderLink,
}: {
  project: OverviewProjectItem;
  avatar: ReactNode;
  progress: OverviewProgressState;
  assignedCount: number;
  showAwaitingLanguages: boolean;
  now: number;
  onOpen?: () => void;
  jobNames: OverviewJobNames;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const failedCount = Math.max(project.failedCount, project.deliveryFailed ? 1 : 0);
  const isReviewed =
    progress.status === "ready" && progress.progress.isComplete && project.openCount === 0;
  const badge: { status: StatusKind; label: string } =
    failedCount > 0
      ? {
          status: "failed",
          label: intl.formatMessage(messages.projectFailedCount, {
            count: failedCount,
          }),
        }
      : assignedCount > 0
        ? {
            status: "running",
            label: intl.formatMessage(stateMessages.projectAssigned, { count: assignedCount }),
          }
        : isReviewed
          ? { status: "done", label: intl.formatMessage(stateMessages.projectReviewed) }
          : {
              status: "running",
              label: intl.formatMessage(messages.projectOpenCount, {
                count: project.openCount,
              }),
            };
  const latestJob = project.latestJobTitle ? jobNames.title(project.latestJobTitle) : undefined;
  const hasLanguages = Boolean(project.sourceLocale) || project.targetLocales.length > 0;
  return (
    <OverviewListRow
      title={project.name}
      description={project.description ?? ""}
      secondary={
        latestJob ? (
          <>
            {latestJob}
            {hasLanguages ? (
              <>
                {" · "}
                <LanguageRoute
                  source={project.sourceLocale}
                  targets={project.targetLocales}
                  show="code"
                  limit={2}
                />
              </>
            ) : null}
          </>
        ) : undefined
      }
      avatar={avatar}
      badge={<StatusBadge status={badge.status}>{badge.label}</StatusBadge>}
      footer={
        <OverviewProjectProgress
          state={progress}
          nextDueAt={overviewProjectDueAt(project, now)}
          deliveryFailed={project.deliveryFailed ?? false}
          showAwaitingLanguages={showAwaitingLanguages}
          now={now}
        />
      }
      timestamp={project.latestJobTitle ? project.latestJobAt : null}
      href={project.href}
      onClick={onOpen}
      renderLink={renderLink}
    />
  );
}
