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
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { buildHyperlabKeysPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarActiveFilter,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { SearchField } from "@/components/ui/search-field";

import { paginate } from "../../projects/[projectId]/releases/_components/releases-overview-model";
import { ReleasesPagination } from "../../projects/[projectId]/releases/_components/releases-states";
import { hyperlabMessages } from "./hyperlab.messages";
import type { HyperlabFlag, HyperlabUsage } from "./hyperlab-api";
import { HyperlabCreateFlagDialog } from "./hyperlab-create-dialogs";
import {
  countRules,
  criterionToRuleGroup,
  summarizeCriterion,
} from "@/packages/hyperlab/building-audiences/audience-criterion";
import {
  EXPERIMENT_STATES,
  experimentState,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { useHyperlabAudiencesQuery, useHyperlabFlagsQuery } from "./hyperlab-queries";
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
import { libraryPaths, usageOf, usageProjects, usedInProject } from "./hyperlab-usage";

export const FLAG_KIND_BADGES = {
  experiment: messages.kindExperiment,
  config: messages.kindConfig,
} as const satisfies Record<HyperlabFlag["kind"], MessageDescriptor>;

type LibraryItem = { id: string; updatedAt: string; usage?: HyperlabUsage };
type FilterField = "state" | "kind";
type Filters = { query: string; state: string | null; kind: string | null };
type LibraryOrder = "updated" | "name" | "usage";

const NO_FILTERS: Filters = { query: "", state: null, kind: null };

type LibraryProps = {
  organizationSlug: string;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  canWrite: boolean;
};

/** The views, filters, sort order and pages of one shared library. */
function HyperlabLibrary<T extends LibraryItem>({
  items,
  projectId,
  nameOf,
  searchTextOf,
  kinds,
  searchLabel,
  headers,
  renderRow,
  createAction,
  footer,
}: {
  items: readonly T[];
  projectId?: string;
  nameOf: (item: T) => string;
  searchTextOf: (item: T) => string;
  kinds?: { labels: Record<string, MessageDescriptor>; of: (item: T) => string };
  searchLabel: MessageDescriptor;
  headers: ReactNode[];
  renderRow: (item: T) => ReactNode;
  createAction: ReactNode;
  footer: ReactNode;
}) {
  const intl = useIntl();
  const [view, setView] = useState("workspace");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [order, setOrder] = useState<LibraryOrder>("updated");
  const [descending, setDescending] = useState(true);
  const [page, setPage] = useState(1);

  const updateFilters = (next: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  };
  const reset = () => {
    setView("workspace");
    updateFilters(NO_FILTERS);
  };

  const query = filters.query.trim().toLocaleLowerCase();
  const visible = items
    .filter((item) => {
      const usage = usageOf(item);
      return (
        (view !== "unused" || usage.experiments.length === 0) &&
        (view !== "project" || (projectId !== undefined && usedInProject(usage, projectId))) &&
        (!filters.state ||
          usage.experiments.some((experiment) => experimentState(experiment) === filters.state)) &&
        (!filters.kind || kinds?.of(item) === filters.kind) &&
        searchTextOf(item).toLocaleLowerCase().includes(query)
      );
    })
    .sort((left, right) => {
      const byName = nameOf(left).localeCompare(nameOf(right), intl.locale);
      const compared =
        order === "name"
          ? byName
          : order === "usage"
            ? usageOf(left).experiments.length - usageOf(right).experiments.length
            : left.updatedAt.localeCompare(right.updatedAt);
      return (descending ? -compared : compared) || byName;
    });
  const current = paginate(visible, page);

  const categories: ViewToolbarFilterCategory<FilterField>[] = [
    {
      id: "state",
      label: intl.formatMessage(messages.filterState),
      options: EXPERIMENT_STATES.map((state) => ({
        value: state,
        label: intl.formatMessage(EXPERIMENT_STATE_MESSAGES[state]),
      })),
    },
    ...(kinds
      ? [
          {
            id: "kind" as const,
            label: intl.formatMessage(messages.filterKind),
            options: Object.entries(kinds.labels).map(([value, label]) => ({
              value,
              label: intl.formatMessage(label),
            })),
          },
        ]
      : []),
  ];
  const activeFilters: ViewToolbarActiveFilter<FilterField | "query">[] = [
    ...(query
      ? [
          {
            id: "query",
            field: "query" as const,
            fieldLabel: intl.formatMessage(messages.filterSearch),
            valueLabel: filters.query.trim(),
          },
        ]
      : []),
    ...categories.flatMap((category) => {
      const option = category.options.find((item) => item.value === filters[category.id]);
      return option
        ? [
            {
              id: category.id,
              field: category.id,
              fieldLabel: category.label,
              valueLabel: option.label,
            },
          ]
        : [];
    }),
  ];

  return (
    <Rows spacing="1.5u">
      <Rows spacing="0">
        <ViewToolbar variant="page">
          <ViewToolbarViews
            views={[
              {
                id: "workspace",
                label: intl.formatMessage(messages.viewWorkspace),
                kind: "system",
              },
              ...(projectId === undefined
                ? []
                : [
                    {
                      id: "project",
                      label: intl.formatMessage(messages.viewProject),
                      kind: "system" as const,
                    },
                  ]),
              { id: "unused", label: intl.formatMessage(messages.viewUnused), kind: "system" },
            ]}
            selectedViewId={view}
            onSelectView={(next) => {
              setView(next);
              setPage(1);
            }}
          />
          <ViewToolbarControls>
            <SearchField
              pageSearch
              size="compact"
              width="small"
              value={filters.query}
              onValueChange={(query) => updateFilters({ query })}
              label={intl.formatMessage(searchLabel)}
              placeholder={intl.formatMessage(searchLabel)}
            />
            <ViewToolbarFilterMenu
              categories={categories}
              selectedValues={{
                ...(filters.state ? { state: [filters.state] } : {}),
                ...(filters.kind ? { kind: [filters.kind] } : {}),
              }}
              onToggleValue={(field, value) =>
                updateFilters({ [field]: filters[field] === value ? null : value })
              }
              activeCount={(filters.state ? 1 : 0) + (filters.kind ? 1 : 0)}
            />
            <ViewToolbarDisplayMenu
              orderOptions={[
                { value: "updated", label: intl.formatMessage(messages.orderUpdated) },
                { value: "name", label: intl.formatMessage(messages.orderName) },
                { value: "usage", label: intl.formatMessage(messages.orderUsage) },
              ]}
              orderBy={order}
              onOrderByChange={(next) => {
                setOrder(next);
                setDescending(next !== "name");
              }}
              orderDirection={descending ? "desc" : "asc"}
              onOrderDirectionToggle={() => setDescending((value) => !value)}
            />
            {createAction}
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          variant="page"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: field === "query" ? "" : null })}
          onClearAll={() => updateFilters(NO_FILTERS)}
        />
      </Rows>
      {visible.length === 0 ? (
        <HyperlabEmptyState
          title={<FormattedMessage {...messages.noMatches} />}
          description={<FormattedMessage {...messages.noMatchesHint} />}
          action={
            <Button type="button" size="sm" variant="outline" onClick={reset}>
              <FormattedMessage {...messages.clearFilters} />
            </Button>
          }
        />
      ) : (
        <>
          <HyperlabTable headers={headers}>{current.items.map(renderRow)}</HyperlabTable>
          <ReleasesPagination page={current} onPageChange={setPage} />
        </>
      )}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        {footer}
      </Row>
    </Rows>
  );
}

function UpdatedCell({ value }: { value: string }) {
  const intl = useIntl();
  return (
    <HyperlabTableCell>
      <time dateTime={value} className="whitespace-nowrap">
        {intl.formatDate(value, { dateStyle: "medium" })}
      </time>
    </HyperlabTableCell>
  );
}

function ChevronCell() {
  return (
    <HyperlabTableCell width="icon" tone="subtlest">
      <CaretRightIcon aria-hidden className="rtl:rotate-180" />
    </HyperlabTableCell>
  );
}

function UsedBy({ usage }: { usage: HyperlabUsage }) {
  if (usage.experiments.length === 0) {
    return (
      <Text tagName="span" tone="subtlest" size="inherit">
        <FormattedMessage {...messages.unused} />
      </Text>
    );
  }
  const { projects, hasHidden } = usageProjects(usage);
  return (
    <Rows spacing="0">
      <FormattedMessage
        {...messages.usedByExperiments}
        values={{ count: usage.experiments.length }}
      />
      <Text tagName="span" size="xsmall" tone="subtlest">
        {projects.length > 0 ? (
          <FormattedMessage {...messages.usedByProjects} values={{ count: projects.length }} />
        ) : hasHidden ? null : (
          <FormattedMessage {...messages.usedByNoProject} />
        )}
        {hasHidden ? (
          <Text tagName="span" display="block" size="inherit">
            <FormattedMessage {...messages.usedByHidden} />
          </Text>
        ) : null}
      </Text>
    </Rows>
  );
}

export function RuleCount({ criterion }: { criterion: unknown }) {
  const count = countRules(criterion);
  if (count === 0) {
    return null;
  }
  const { type, rules, nested } = criterionToRuleGroup(criterion);
  const message =
    rules.length + nested.length < 2
      ? messages.rulesOne
      : type === "and"
        ? messages.rulesAll
        : messages.rulesAny;
  return <FormattedMessage {...message} values={{ count }} />;
}

export function HyperlabAudienceLibrary({ organizationSlug, projectId, canWrite }: LibraryProps) {
  const query = useHyperlabAudiencesQuery(organizationSlug);
  const paths = libraryPaths(organizationSlug, "audiences", projectId);
  const createAction = canWrite ? (
    <Button size="sm" render={<Link href={paths.item("new")} />}>
      <PlusIcon data-icon="inline-start" />
      <FormattedMessage {...messages.newAudienceTitle} />
    </Button>
  ) : null;

  if (query.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (!query.data) {
    return <HyperlabLoadError error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.data.length === 0) {
    return (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...hyperlabMessages.audiencesEmptyTitle} />}
        description={<FormattedMessage {...hyperlabMessages.audiencesEmpty} />}
        action={createAction}
      />
    );
  }
  return (
    <HyperlabLibrary
      items={query.data}
      projectId={projectId}
      nameOf={(audience) => audience.name}
      searchTextOf={(audience) =>
        `${audience.name} ${audience.description ?? ""} ${summarizeCriterion(audience.criterion)}`
      }
      searchLabel={messages.searchAudiences}
      createAction={createAction}
      headers={[
        <FormattedMessage key="name" {...messages.columnAudience} />,
        <FormattedMessage key="rules" {...messages.columnRules} />,
        <FormattedMessage key="usage" {...messages.columnUsedBy} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
        <VisuallyHidden>
          <FormattedMessage {...hyperlabMessages.actionsColumn} />
        </VisuallyHidden>,
      ]}
      renderRow={(audience) => (
        <HyperlabTableRow key={audience.id}>
          <HyperlabTableCell>
            <Link
              href={paths.item(audience.id)}
              className="font-medium break-words underline-offset-4 hover:underline"
            >
              {audience.name}
            </Link>
          </HyperlabTableCell>
          <HyperlabTableCell>
            <div className="flex max-w-md flex-col">
              <Text tagName="span" breakBehavior="word" size="inherit">
                {summarizeCriterion(audience.criterion) || (
                  <FormattedMessage {...messages.everyone} />
                )}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtlest">
                <RuleCount criterion={audience.criterion} />
              </Text>
            </div>
          </HyperlabTableCell>
          <HyperlabTableCell>
            <UsedBy usage={usageOf(audience)} />
          </HyperlabTableCell>
          <UpdatedCell value={audience.updatedAt} />
          <ChevronCell />
        </HyperlabTableRow>
      )}
      footer={
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.audienceCount} values={{ count: query.data.length }} />
          </TypographyP>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.audienceNote} />
          </TypographyP>
        </>
      }
    />
  );
}

export function HyperlabFlagLibrary({ organizationSlug, projectId, canWrite }: LibraryProps) {
  const query = useHyperlabFlagsQuery(organizationSlug);
  const paths = libraryPaths(organizationSlug, "flags", projectId);
  const createAction = canWrite ? (
    <HyperlabCreateFlagDialog organizationSlug={organizationSlug} projectId={projectId} />
  ) : null;

  if (query.isPending) {
    return <HyperlabLoadingRows />;
  }
  if (!query.data) {
    return <HyperlabLoadError error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.data.length === 0) {
    return (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...hyperlabMessages.flagsEmptyTitle} />}
        description={<FormattedMessage {...hyperlabMessages.flagsEmpty} />}
        action={createAction}
      />
    );
  }
  return (
    <HyperlabLibrary
      items={query.data}
      projectId={projectId}
      nameOf={(flag) => flag.key}
      searchTextOf={(flag) => `${flag.key} ${flag.description ?? ""}`}
      kinds={{ labels: FLAG_KIND_BADGES, of: (flag) => flag.kind }}
      searchLabel={messages.searchFlags}
      createAction={createAction}
      headers={[
        <FormattedMessage key="key" {...messages.columnFlag} />,
        <FormattedMessage key="kind" {...messages.filterKind} />,
        <FormattedMessage key="use" {...messages.columnUse} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
        <VisuallyHidden>
          <FormattedMessage {...hyperlabMessages.actionsColumn} />
        </VisuallyHidden>,
      ]}
      renderRow={(flag) => (
        <HyperlabTableRow key={flag.id}>
          <HyperlabTableCell>
            <Link
              href={paths.item(flag.id)}
              className="font-mono text-xs font-medium break-all underline-offset-4 hover:underline"
            >
              {flag.key}
            </Link>
            {flag.description ? (
              <Text
                tagName="span"
                display="block"
                size="xsmall"
                breakBehavior="word"
                tone="subtlest"
              >
                {flag.description}
              </Text>
            ) : null}
          </HyperlabTableCell>
          <HyperlabTableCell>
            <Badge variant="outline">
              <FormattedMessage {...FLAG_KIND_BADGES[flag.kind]} />
            </Badge>
          </HyperlabTableCell>
          <HyperlabTableCell>
            {flag.kind === "config" ? (
              flag.configPreview ? (
                <code className="block max-w-xs truncate font-mono text-xs">
                  {flag.configPreview}
                </code>
              ) : (
                <Text tagName="span" tone="subtlest" size="inherit">
                  <FormattedMessage {...messages.noValue} />
                </Text>
              )
            ) : (
              <FlagExperiments usage={usageOf(flag)} />
            )}
          </HyperlabTableCell>
          <UpdatedCell value={flag.updatedAt} />
          <ChevronCell />
        </HyperlabTableRow>
      )}
      footer={
        <>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.flagCount} values={{ count: query.data.length }} />
          </TypographyP>
          <Button
            size="sm"
            variant="link"
            render={<Link href={buildHyperlabKeysPath(organizationSlug)} />}
          >
            <FormattedMessage {...messages.manageKeys} />
          </Button>
        </>
      }
    />
  );
}

function FlagExperiments({ usage }: { usage: HyperlabUsage }) {
  // The one visitors see now says the most about the flag.
  const [first, ...others] = [...usage.experiments].sort(
    (left, right) =>
      EXPERIMENT_STATES.indexOf(experimentState(left)) -
      EXPERIMENT_STATES.indexOf(experimentState(right)),
  );
  if (!first) {
    return (
      <Text tagName="span" tone="subtlest" size="inherit">
        <FormattedMessage {...messages.unassigned} />
      </Text>
    );
  }
  return (
    <Rows spacing="0.25u">
      <Row tagName="span" spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {first.name}
        <HyperlabStatusBadge experiment={first} />
      </Row>
      {others.length > 0 ? (
        <Text tagName="span" size="xsmall" tone="subtlest">
          <FormattedMessage {...messages.moreExperiments} values={{ count: others.length }} />
        </Text>
      ) : null}
    </Rows>
  );
}
