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
import { NoValue } from "@/components/ui/no-value";
import { PlusIcon } from "@phosphor-icons/react";
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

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
import type {
  HyperlabExperimentListItem,
  HyperlabOtaDistribution,
} from "@/packages/hyperlab/running-experiments/experiment";
import {
  EXPERIMENT_STATES,
  filterExperiments,
  type ExperimentListFilters,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import {
  EXPERIMENT_STATE_MESSAGES,
  HyperlabStatusBadge,
} from "@/packages/hyperlab/running-experiments/status-badge";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { HyperlabEmptyState } from "@/packages/hyperlab/showing-pages/empty-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "@/packages/hyperlab/showing-pages/table";
import { allocationBarMessages } from "@/packages/hyperlab/splitting-traffic/allocation-bar.messages";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { audienceSelectorMessages } from "@/packages/hyperlab/building-audiences/audience-selector.messages";
import { experimentPageMessages } from "@/packages/hyperlab/editing-experiments/experiment-page.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { experimentsPageMessages as messages } from "./experiments-page.messages";

const WORKSPACE_SCOPE = "workspace";

export function HyperlabExperimentsPage({
  experiments: loaded,
  distributions,
  filters,
  onFiltersChange: updateFilters,
  createLink,
  renderExperimentLink,
}: {
  experiments: Loaded<readonly HyperlabExperimentListItem[]>;
  /** Name the projects that the list can be narrowed to. */
  distributions: readonly HyperlabOtaDistribution[];
  filters: ExperimentListFilters;
  onFiltersChange: (next: ExperimentListFilters) => void;
  /** A link without content, or null when this person can't create an experiment. */
  createLink: ReactElement | null;
  renderExperimentLink: (experiment: { id: string; name: string }) => ReactNode;
}) {
  const intl = useIntl();
  const experiments = loaded.data ?? [];
  const visible = filterExperiments(experiments, filters);

  const createAction = createLink ? (
    <Button render={createLink}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.createExperiment} />
    </Button>
  ) : null;

  const isEmpty = !loaded.error && loaded.data?.length === 0;

  return (
    <HyperlabPageShell
      testId="page-hyperlab-experiments"
      title={intl.formatMessage(experimentPageMessages.experimentsTitle)}
      actions={isEmpty ? null : createAction}
    >
      {loaded.error ? <HyperlabLoadError error={loaded.error} onRetry={loaded.onRetry} /> : null}
      {loaded.isPending ? <HyperlabLoadingRows /> : null}
      {isEmpty ? (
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
                  label: intl.formatMessage(messages.viewAll),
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
              title={<FormattedMessage {...messages.noMatchesTitle} />}
              description={<FormattedMessage {...messages.noMatchesBody} />}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => updateFilters({ state: "all", projectId: null })}
                >
                  <FormattedMessage {...messages.showAll} />
                </Button>
              }
            />
          ) : (
            <ExperimentsTable renderExperimentLink={renderExperimentLink} experiments={visible} />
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
    { value: WORKSPACE_SCOPE, label: intl.formatMessage(messages.scopeWorkspace) },
    ...[...names].map(([value, label]) => ({ value, label })),
  ];
  return (
    <Select
      value={projectId ?? WORKSPACE_SCOPE}
      items={items}
      onValueChange={(next) => onChange(!next || next === WORKSPACE_SCOPE ? null : next)}
    >
      <SelectTrigger width="md" aria-label={intl.formatMessage(messages.scopeLabel)}>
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
  renderExperimentLink,
  experiments,
}: {
  renderExperimentLink: (experiment: { id: string; name: string }) => ReactNode;
  experiments: readonly HyperlabExperimentListItem[];
}) {
  const intl = useIntl();
  return (
    <HyperlabTable
      rows="stack"
      headers={[
        intl.formatMessage(experimentWordsMessages.experimentNameLabel),
        intl.formatMessage(messages.columnControl),
        intl.formatMessage(messages.columnAudience),
        intl.formatMessage(messages.columnSplit),
        intl.formatMessage(messages.experimentStatusLabel),
      ]}
    >
      {experiments.map((experiment) => (
        <HyperlabTableRow key={experiment.id}>
          <HyperlabTableCell>
            {renderExperimentLink(experiment)}
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage
                {...(experiment.kind === "toggle"
                  ? experimentWordsMessages.experimentKindToggle
                  : experimentWordsMessages.experimentKindAb)}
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
          <HyperlabTableCell label={intl.formatMessage(messages.columnControl)}>
            {experiment.controlDistributionName ??
              (experiment.projectIds.length === 0 ? (
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage {...experimentWordsMessages.flagOnly} />
                </Text>
              ) : (
                <NoValue />
              ))}
          </HyperlabTableCell>
          <HyperlabTableCell label={intl.formatMessage(messages.columnAudience)}>
            {experiment.audienceName ?? (
              <FormattedMessage {...audienceSelectorMessages.audienceEveryone} />
            )}
          </HyperlabTableCell>
          <HyperlabTableCell label={intl.formatMessage(messages.columnSplit)}>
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
          <HyperlabTableCell label={intl.formatMessage(messages.experimentStatusLabel)}>
            <HyperlabStatusBadge experiment={experiment} />
          </HyperlabTableCell>
        </HyperlabTableRow>
      ))}
    </HyperlabTable>
  );
}
