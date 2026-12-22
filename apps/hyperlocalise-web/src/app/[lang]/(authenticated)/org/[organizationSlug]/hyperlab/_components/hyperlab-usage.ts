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
import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";

import { HyperlabRequestError, type HyperlabUsage } from "./hyperlab-api";

const NO_USAGE: HyperlabUsage = { revision: "", experiments: [] };

/** An older API sends no usage. It still refuses to delete what is in use. */
export function usageOf(item: { usage?: HyperlabUsage } | null | undefined): HyperlabUsage {
  return item?.usage ?? NO_USAGE;
}

/** The current usage a refused save or delete carries. */
export function usageFromError(error: unknown): HyperlabUsage | null {
  if (!(error instanceof HyperlabRequestError)) {
    return null;
  }
  return (error.details as { usage?: HyperlabUsage } | null | undefined)?.usage ?? null;
}

export function usageProjects(usage: HyperlabUsage) {
  const projects = new Map(
    usage.experiments.flatMap((experiment) =>
      experiment.projects.map((project) => [project.id, project] as const),
    ),
  );
  return {
    projects: [...projects.values()],
    // Two experiments can hide the same project, so only whether there are any is known.
    hasHidden: usage.experiments.some((experiment) => experiment.hiddenProjectCount > 0),
  };
}

export function usedInProject(usage: HyperlabUsage, projectId: string) {
  return usage.experiments.some((experiment) =>
    experiment.projects.some((project) => project.id === projectId),
  );
}

/**
 * Where a shared library lives: in one project's Releases, or in Hyperlab. The items are the same
 * workspace items in both.
 */
export function libraryPaths(
  organizationSlug: string,
  resource: "audiences" | "flags",
  projectId?: string,
) {
  const releases = projectId && buildProjectPath(organizationSlug, projectId, "releases");
  const base = releases ? `${releases}/${resource}` : buildHyperlabPath(organizationSlug, resource);
  return {
    list: releases ? `${releases}?tab=${resource}` : base,
    item: (id: string) => `${base}/${encodeURIComponent(id)}`,
  };
}
