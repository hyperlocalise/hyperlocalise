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
import type { ReactNode } from "react";

/** The two ways to build an automation: an agent that works out the steps, or drawn steps. */
export type AutomationType = "agent" | "workflow";

export type AutomationStatus = "draft" | "active" | "paused";

/** One automation, with everything the list shows. The app makes it from its own records. */
export type TrackedAutomation = {
  type: AutomationType;
  id: string;
  name: string;
  /** What starts it and what it does, in one line. */
  summary: string;
  /** Null for an automation of the whole workspace. */
  projectId: string | null;
  status: AutomationStatus;
  /** The icon of what starts it. */
  triggerIcon: ReactNode;
  /** Null when the app doesn't know about its runs. `at` is null before the first one. */
  lastRun: { status: string | null; at: string | null } | null;
  href: string;
};

export type AutomationFilters = {
  status: AutomationStatus | "all";
  type: AutomationType | "all";
  /** A project, `null` for automations of the whole workspace, or left out for all of them. */
  projectId?: string | null;
  query: string;
};

export const NO_AUTOMATION_FILTERS: AutomationFilters = { status: "all", type: "all", query: "" };

export type AutomationLinkRenderer = (props: {
  href: string;
  children: ReactNode;
  className?: string;
}) => ReactNode;

/** Project names by id, or undefined while they load. */
export type ProjectNames = ReadonlyMap<string, string> | undefined;

export function countAutomations(automations: readonly Pick<TrackedAutomation, "status">[]) {
  const count = (status: AutomationStatus) =>
    automations.filter((automation) => automation.status === status).length;
  return {
    all: automations.length,
    active: count("active"),
    paused: count("paused"),
    draft: count("draft"),
  };
}

export type AutomationProjectLabel =
  | { kind: "project"; name: string }
  /** The automation belongs to the whole workspace, not one project. */
  | { kind: "workspace" }
  /** The project was deleted or is not visible to this person. */
  | { kind: "unknown" }
  /** Project names are still loading. */
  | { kind: "loading" };

export function resolveAutomationProjectLabel(
  automation: Pick<TrackedAutomation, "projectId">,
  projectNames: ProjectNames,
): AutomationProjectLabel {
  if (!automation.projectId) {
    return { kind: "workspace" };
  }
  if (!projectNames) {
    return { kind: "loading" };
  }
  const name = projectNames.get(automation.projectId);
  return name ? { kind: "project", name } : { kind: "unknown" };
}

export function filterAutomations<
  T extends Pick<TrackedAutomation, "name" | "projectId" | "status" | "type">,
>(automations: readonly T[], filters: AutomationFilters, projectNames?: ProjectNames): T[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const matchesQuery = (automation: T) => {
    if (!query || automation.name.toLocaleLowerCase().includes(query)) {
      return true;
    }
    const projectName = automation.projectId ? projectNames?.get(automation.projectId) : undefined;
    return Boolean(projectName?.toLocaleLowerCase().includes(query));
  };

  return automations.filter(
    (automation) =>
      (filters.status === "all" || automation.status === filters.status) &&
      (filters.type === "all" || automation.type === filters.type) &&
      (filters.projectId === undefined || automation.projectId === filters.projectId) &&
      matchesQuery(automation),
  );
}
