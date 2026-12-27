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
import { FolderIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import type { JobLinkRenderer, TrackedJob } from "./tracked-job";

/** The time in the stories. */
export const storyNow = Date.parse("2026-06-15T12:00:00.000Z");

function trackedJob(job: Partial<TrackedJob> & Pick<TrackedJob, "id" | "name">): TrackedJob {
  return {
    kind: "translation · file",
    taskId: job.id,
    status: "queued",
    statusLabel: "Queued",
    projectName: "Website",
    source: { name: "Hyperlocalise", mark: <FolderIcon />, label: "Hyperlocalise" },
    locales: ["de-DE", "ja-JP"],
    dueDate: null,
    updatedAt: "2026-06-15T09:30:00.000Z",
    completedAt: null,
    assigneeNames: [],
    isAgent: false,
    failureReason: null,
    unfinishedLocales: null,
    detailHref: `#${job.id}`,
    editorHref: null,
    ...job,
  };
}

export const trackedJobs: TrackedJob[] = [
  trackedJob({
    id: "job-101",
    name: "Pricing page",
    status: "waiting_for_review",
    statusLabel: "Waiting for review",
    urgent: true,
    dueDate: "2026-06-16T09:00:00.000Z",
    assigneeNames: ["Mina Chen", "Otto Berg", "Lena Ruiz"],
    editorHref: "#job-101-editor",
  }),
  trackedJob({
    id: "job-102",
    name: "Release notes for the summer update, with every change to the mobile app",
    status: "running",
    statusLabel: "Running",
    isAgent: true,
    locales: ["de-DE", "ja-JP", "fr-FR", "pt-BR", "ar"],
  }),
  trackedJob({
    id: "job-103",
    name: "Help center articles",
    status: "failed",
    statusLabel: "Failed",
    isAgent: true,
    failureReason: "The model took too long to answer",
    unfinishedLocales: "Unfinished: Japanese (Japan)",
    updatedAt: "2026-06-14T15:00:00.000Z",
  }),
  trackedJob({
    id: "job-104",
    name: "Onboarding emails",
    status: "succeeded",
    statusLabel: "Succeeded",
    assigneeNames: ["Otto Berg"],
    updatedAt: "2026-06-10T15:00:00.000Z",
    completedAt: "2026-06-10T15:00:00.000Z",
    editorHref: "#job-104-editor",
  }),
  trackedJob({
    id: "job-105",
    name: "Legal terms",
    urgentFileCount: 2,
    dueDate: "2026-06-12T09:00:00.000Z",
    updatedAt: "2026-05-02T15:00:00.000Z",
  }),
];

/** Plain links, where the app has its own router's. */
export const renderStoryJobLink: JobLinkRenderer = ({
  href,
  kind,
  children,
  className,
  ariaLabel,
}) => {
  if (kind === "card") {
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  if (kind === "title") {
    return (
      <Button
        render={<a href={href} />}
        variant="ghost"
        align="start"
        width="shrink"
        height="line"
        flushStart
      >
        {children}
      </Button>
    );
  }
  if (kind === "card-content-editor") {
    return (
      <Button render={<a href={href} aria-label={ariaLabel} />} size="icon-compact" height="line">
        <FolderIcon />
        <VisuallyHidden>{children}</VisuallyHidden>
      </Button>
    );
  }
  return (
    <Button
      render={<a href={href} />}
      variant="outline"
      size={kind === "row-content-editor" ? "xs" : "sm"}
      width="content"
    >
      {children}
    </Button>
  );
};
