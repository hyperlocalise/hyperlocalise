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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useState } from "react";

import { HyperlabExperimentsPage as ExperimentsPage } from "@/packages/hyperlab/browsing-experiments/experiments-page";
import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import {
  EXPERIMENT_STATES,
  type ExperimentListFilters,
} from "@/packages/hyperlab/running-experiments/experiment-state";

import { hyperlabLinks } from "./hyperlab-links";
import {
  loadedFrom,
  useHyperlabDistributionsQuery,
  useHyperlabExperimentsQuery,
} from "./hyperlab-queries";

function readFilters(): ExperimentListFilters {
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const view = params.get("view");
  return {
    state: EXPERIMENT_STATES.find((state) => state === view) ?? "all",
    projectId: params.get("project"),
  };
}

const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

export function HyperlabExperimentsPage({
  organizationSlug,
  canWrite,
}: {
  organizationSlug: string;
  canWrite: boolean;
}) {
  // In the URL too, so the chosen view survives opening an experiment and coming back. The toolbar
  // only shows once the list has loaded, which never happens on the server.
  const [filters, setFilters] = useState(readFilters);
  const experimentsQuery = useHyperlabExperimentsQuery(organizationSlug);
  const distributions = useHyperlabDistributionsQuery(organizationSlug).data ?? EMPTY_DISTRIBUTIONS;

  function updateFilters(next: ExperimentListFilters) {
    setFilters(next);
    const url = new URL(window.location.href);
    for (const [name, value] of [
      ["view", next.state === "all" ? null : next.state],
      ["project", next.projectId],
    ] as const) {
      if (value) {
        url.searchParams.set(name, value);
      } else {
        url.searchParams.delete(name);
      }
    }
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <ExperimentsPage
      experiments={loadedFrom(experimentsQuery)}
      distributions={distributions}
      filters={filters}
      onFiltersChange={updateFilters}
      createLink={
        canWrite ? (
          <OrgNavLink href={buildHyperlabPath(organizationSlug, "experiments/new")} />
        ) : null
      }
      renderExperimentLink={hyperlabLinks(organizationSlug).renderExperimentLink}
    />
  );
}
