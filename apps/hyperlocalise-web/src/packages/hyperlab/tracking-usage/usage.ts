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

import { HyperlabRequestError } from "@/packages/hyperlab/explaining-failures/request-error";
import type { HyperlabExperiment } from "@/packages/hyperlab/running-experiments/experiment";

/** One variant that uses a shared audience or flag. */
export type HyperlabUsageVariant = {
  id: string;
  key: string;
  rolloutPercentage: number;
  isControl: boolean;
  /** Set for a flag: the link between the flag and this variant. */
  assignmentId: string | null;
  enabled: boolean | null;
  payload: unknown;
  distribution: {
    id: string;
    name: string;
    branchName: string;
    projectId: string;
    releaseSequence: number | null;
  } | null;
  /** The variant links a distribution of a project this member cannot open. */
  distributionHidden: boolean;
};

export type HyperlabUsageExperiment = {
  id: string;
  name: string;
  status: HyperlabExperiment["status"];
  startAt: string;
  endAt: string;
  audienceName: string | null;
  /** The experiment itself uses the audience, not only some of its variants. */
  wholeExperiment: boolean;
  variants: HyperlabUsageVariant[];
  projects: { id: string; name: string }[];
  /** Projects this member cannot open. The API does not say which. */
  hiddenProjectCount: number;
};

/** What uses a shared audience or flag, drafts and archived experiments included. */
export type HyperlabUsage = {
  /** Changes with the experiments that use the item, so a save can tell its review is outdated. */
  revision: string;
  experiments: HyperlabUsageExperiment[];
};

/** Links to an experiment, with its name. */
export type RenderUsageLink = (experiment: { id: string; name: string }) => ReactNode;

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
