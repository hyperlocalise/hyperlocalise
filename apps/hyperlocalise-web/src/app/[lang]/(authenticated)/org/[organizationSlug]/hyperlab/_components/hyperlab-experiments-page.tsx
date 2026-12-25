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
import { useState } from "react";
import Link from "next/link";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { allocationBarMessages } from "@/packages/hyperlab/splitting-traffic/allocation-bar.messages";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, TypographyP } from "@/components/ui/typography";
import { ViewToolbar, ViewToolbarViews } from "@/components/ui/view-toolbar";

import type { HyperlabExperimentListItem, HyperlabOtaDistribution } from "./hyperlab-api";
import { hyperlabMessages as messages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as experimentMessages } from "./hyperlab-experiment.messages";
import {
  EXPERIMENT_STATES,
  filterExperiments,
  type ExperimentListFilters,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import { useHyperlabDistributionsQuery, useHyperlabExperimentsQuery } from "./hyperlab-queries";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import {
  EXPERIMENT_STATE_MESSAGES,
  HyperlabStatusBadge,
} from "@/packages/hyperlab/running-experiments/status-badge";
import {
  HyperlabEmptyState,
  HyperlabLoadError,
  HyperlabLoadingRows,
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "./hyperlab-ui";

const WORKSPACE_SCOPE = "workspace";
const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

function readFilters(): ExperimentListFilters {
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const view = params.get("view");
  return {
    state: EXPERIMENT_STATES.find((state) => state === view) ?? "all",
    projectId: params.get("project"),
  };
}

export function HyperlabExperimentsPage({
  organizationSlug,
  canWrite,
}: {
  organizationSlug: string;
  canWrite: boolean;
}) {
  const intl = useIntl();
  // In the URL too, so the chosen view survives opening an experiment and coming back. The toolbar
  // only shows once the list has loaded, which never happens on the server.
  const [filters, setFilters] = useState(readFilters);
  const experimentsQuery = useHyperlabExperimentsQuery(organizationSlug);
  const distributions = useHyperlabDistributionsQuery(organizationSlug).data ?? EMPTY_DISTRIBUTIONS;
  const experiments = experimentsQuery.data ?? [];
  const visible = filterExperiments(experiments, filters);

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

  const createAction = canWrite ? (
    <Button render={<Link href={`/org/${organizationSlug}/hyperlab/experiments/new`} />}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.createExperiment} />
    </Button>
  ) : null;

  return (
    <HyperlabPageShell
      testId="page-hyperlab-experiments"
      title={intl.formatMessage(messages.experimentsTitle)}
      actions={createAction}
    >
      {experimentsQuery.isError ? (
        <HyperlabLoadError
          error={experimentsQuery.error}
          onRetry={() => void experimentsQuery.refetch()}
        />
      ) : null}
      {experimentsQuery.isPending ? <HyperlabLoadingRows /> : null}
      {experimentsQuery.isSuccess && experiments.length === 0 ? (
        <HyperlabEmptyState
          scene="files"
          title={<FormattedMessage {...messages.experimentsEmptyTitle} />}
          description={<FormattedMessage {...messages.experimentsEmpty} />}
          action={createAction}
        />
      ) : null}
      {experiments.length > 0 ? (
        <>
          <ViewToolbar variant="page">
            <ViewToolbarViews
              views={[
                {
                  id: "all",
                  kind: "system",
                  label: intl.formatMessage(experimentMessages.viewAll),
                },
                ...EXPERIMENT_STATES.map((state) => ({
                  id: state,
                  kind: "system" as const,
                  label: intl.formatMessage(EXPERIMENT_STATE_MESSAGES[state]),
                })),
              ]}
              selectedViewId={filters.state}
              onSelectView={(view) =>
                updateFilters({
                  ...filters,
                  state: EXPERIMENT_STATES.find((state) => state === view) ?? "all",
                })
              }
            />
            <ScopeSelect
              experiments={experiments}
              distributions={distributions}
              projectId={filters.projectId}
              onChange={(projectId) => updateFilters({ ...filters, projectId })}
            />
          </ViewToolbar>
          {visible.length === 0 ? (
            <HyperlabEmptyState
              title={<FormattedMessage {...experimentMessages.noMatchesTitle} />}
              description={<FormattedMessage {...experimentMessages.noMatchesBody} />}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => updateFilters({ state: "all", projectId: null })}
                >
                  <FormattedMessage {...experimentMessages.showAll} />
                </Button>
              }
            />
          ) : (
            <ExperimentsTable organizationSlug={organizationSlug} experiments={visible} />
          )}
        </>
      ) : null}
    </HyperlabPageShell>
  );
}

function ScopeSelect({
  experiments,
  distributions,
  projectId,
  onChange,
}: {
  experiments: readonly HyperlabExperimentListItem[];
  distributions: readonly HyperlabOtaDistribution[];
  projectId: string | null;
  onChange: (projectId: string | null) => void;
}) {
  const intl = useIntl();
  const used = new Set(experiments.flatMap((experiment) => experiment.projectIds));
  const names = new Map(
    distributions
      .filter((distribution) => used.has(distribution.projectId))
      .map((distribution) => [distribution.projectId, distribution.projectName]),
  );
  // Keeps a project from a link selectable even when none of its experiments can be named.
  if (projectId && !names.has(projectId)) {
    names.set(projectId, projectId);
  }
  if (names.size === 0) {
    return null;
  }
  const items = [
    { value: WORKSPACE_SCOPE, label: intl.formatMessage(experimentMessages.scopeWorkspace) },
    ...[...names].map(([value, label]) => ({ value, label })),
  ];
  return (
    <Select
      value={projectId ?? WORKSPACE_SCOPE}
      items={items}
      onValueChange={(next) => onChange(!next || next === WORKSPACE_SCOPE ? null : next)}
    >
      <SelectTrigger width="md" aria-label={intl.formatMessage(experimentMessages.scopeLabel)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function ExperimentsTable({
  organizationSlug,
  experiments,
}: {
  organizationSlug: string;
  experiments: readonly HyperlabExperimentListItem[];
}) {
  const intl = useIntl();
  return (
    <HyperlabTable
      headers={[
        intl.formatMessage(messages.experimentNameLabel),
        intl.formatMessage(experimentMessages.columnControl),
        intl.formatMessage(experimentMessages.columnAudience),
        intl.formatMessage(experimentMessages.columnSplit),
        intl.formatMessage(messages.experimentStatusLabel),
      ]}
    >
      {experiments.map((experiment) => (
        <HyperlabTableRow key={experiment.id}>
          <HyperlabTableCell>
            <Link
              href={`/org/${organizationSlug}/hyperlab/experiments/${experiment.id}`}
              className="font-medium underline-offset-4 hover:underline"
            >
              {experiment.name}
            </Link>
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage
                {...(experiment.kind === "toggle"
                  ? messages.experimentKindToggle
                  : messages.experimentKindAb)}
              />
              {" · "}
              {formatScheduleRange(
                experiment.startAt,
                experiment.endAt,
                experiment.timezone || "UTC",
                intl.locale,
              )}
            </TypographyP>
          </HyperlabTableCell>
          <HyperlabTableCell>
            {experiment.controlDistributionName ??
              (experiment.projectIds.length === 0 ? (
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage {...experimentMessages.flagOnly} />
                </Text>
              ) : (
                "–"
              ))}
          </HyperlabTableCell>
          <HyperlabTableCell>
            {experiment.audienceName ?? <FormattedMessage {...messages.audienceEveryone} />}
          </HyperlabTableCell>
          <HyperlabTableCell>
            <Text tagName="span" numeric="tabular" size="inherit">
              {(experiment.kind === "toggle"
                ? [experiment.rolloutPercentage]
                : experiment.variants.map((variant) => variant.rolloutPercentage)
              )
                .map((share) =>
                  intl.formatMessage(allocationBarMessages.percent, {
                    value: rolloutToPercent(share),
                  }),
                )
                .join(" / ")}
            </Text>
          </HyperlabTableCell>
          <HyperlabTableCell>
            <HyperlabStatusBadge experiment={experiment} />
          </HyperlabTableCell>
        </HyperlabTableRow>
      ))}
    </HyperlabTable>
  );
}
