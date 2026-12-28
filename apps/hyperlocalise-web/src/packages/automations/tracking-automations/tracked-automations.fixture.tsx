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
import { ClockIcon, GithubLogoIcon, HandTapIcon } from "@phosphor-icons/react";

import type { AutomationLinkRenderer, TrackedAutomation } from "./tracked-automation";

export const storyNow = Date.UTC(2026, 5, 7, 12, 0, 0);

export const storyProjectNames = new Map([["project-1", "Marketing Site"]]);

export const trackedAutomations: TrackedAutomation[] = [
  {
    type: "agent",
    id: "validate",
    name: "Validate localisation on push",
    summary: "GitHub event → GitHub, Slack",
    projectId: "project-1",
    status: "active",
    triggerIcon: <GithubLogoIcon aria-hidden className="size-4" />,
    lastRun: { status: "succeeded", at: "2026-06-07T10:00:00.000Z" },
    href: "#validate",
  },
  {
    type: "workflow",
    id: "release-check",
    name: "Release localisation check",
    summary: "Manual → 2 steps",
    projectId: null,
    status: "draft",
    triggerIcon: <HandTapIcon aria-hidden className="size-4" />,
    lastRun: null,
    href: "#release-check",
  },
  {
    type: "agent",
    id: "weekly-sync",
    name: "Weekly translation sync",
    summary: "Schedule → GitHub, Slack",
    projectId: "deleted-project",
    status: "active",
    triggerIcon: <ClockIcon aria-hidden className="size-4" />,
    lastRun: { status: "failed", at: "2026-06-06T09:00:00.000Z" },
    href: "#weekly-sync",
  },
  {
    type: "agent",
    id: "checklist",
    name: "Manual release checklist",
    summary: "Manual",
    projectId: "project-1",
    status: "paused",
    triggerIcon: <HandTapIcon aria-hidden className="size-4" />,
    lastRun: { status: null, at: null },
    href: "#checklist",
  },
];

export const renderStoryAutomationLink: AutomationLinkRenderer = ({
  href,
  className,
  children,
}) => (
  <a href={href} className={className}>
    {children}
  </a>
);
