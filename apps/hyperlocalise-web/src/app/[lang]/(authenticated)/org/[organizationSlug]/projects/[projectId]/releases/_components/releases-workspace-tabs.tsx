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
"use client";

import { useState, type ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FlagIcon, FlaskIcon, UsersThreeIcon, type Icon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { IconTile } from "@/components/ui/icon-tile";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { NothingFound } from "@/components/ui/nothing-found";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text, TypographyP } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import type {
  HyperlabExperiment,
  HyperlabExperimentListItem,
} from "@/packages/hyperlab/running-experiments/experiment";
import {
  EXPERIMENT_STATES,
  experimentState,
  experimentUsesProject,
} from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
} from "@/packages/releases/browsing-distributions/releases-states";
import { releasesStatesMessages } from "@/packages/releases/browsing-distributions/releases-states.messages";

import {
  hyperlabQueryKeys,
  useHyperlabClient,
} from "../../../../hyperlab/_components/hyperlab-api";
import {
  HyperlabAudienceLibrary,
  HyperlabFlagLibrary,
} from "../../../../hyperlab/_components/hyperlab-library";
import { isReleasesAccessDenied, ReleasesLoadFailure } from "./distributions-api";
import type { ReleasesHyperlabAccess } from "./releases-access";
import { releasesOverviewMessages as messages } from "./releases-overview.messages";

type WorkspaceResource = "experiments" | "audiences" | "flags";

const EXPERIMENT_KIND_MESSAGES = {
  toggle: messages.experimentKindToggle,
  ab: messages.experimentKindAb,
} as const satisfies Record<HyperlabExperiment["kind"], MessageDescriptor>;

function useWorkspaceResourceQuery<T>(
  organizationSlug: string,
  resource: WorkspaceResource,
  access: ReleasesHyperlabAccess,
) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys[resource](organizationSlug),
    enabled: access === "enabled",
    retry: (failureCount, error) => !isReleasesAccessDenied(error) && failureCount < 2,
    queryFn: async (): Promise<T[]> => {
      const response = await client[resource].$get({ param: { organizationSlug } });
      if (!response.ok) {
        throw new ReleasesLoadFailure(
          intl.formatMessage(releasesStatesMessages.loadError),
          response.status,
        );
      }
      const body = (await response.json()) as Record<string, unknown>;
      const items = body[resource];
      return Array.isArray(items) ? (items as T[]) : [];
    },
  });
}

/** How many there are for the names of the views. Undefined until known. */
export function useWorkspaceResourceCounts({
  organizationSlug,
  projectId,
  access,
}: {
  organizationSlug: string;
  projectId: string;
  access: ReleasesHyperlabAccess;
}): Record<WorkspaceResource, number | undefined> {
  const experiments = useWorkspaceResourceQuery<HyperlabExperimentListItem>(
    organizationSlug,
    "experiments",
    access,
  ).data;
  const audiences = useWorkspaceResourceQuery(organizationSlug, "audiences", access).data;
  const flags = useWorkspaceResourceQuery(organizationSlug, "flags", access).data;
  return {
    // The list starts with this project's.
    experiments: experiments?.filter((item) => experimentUsesProject(item, projectId)).length,
    audiences: audiences?.length,
    flags: flags?.length,
  };
}

/** Who else a shared list belongs to. */
function WorkspaceNote({ icon: NoteIcon, children }: { icon: Icon; children: ReactNode }) {
  return (
    <TypographyP size="small">
      <Row tagName="span" spacing="1u" alignY="center" constrainChildren={false}>
        <NoteIcon className="size-4 shrink-0 text-primary" aria-hidden />
        <Text tagName="span" size="inherit">
          {children}
        </Text>
      </Row>
    </TypographyP>
  );
}

type WorkspaceTabProps = {
  organizationSlug: string;
  projectId: string;
  access: ReleasesHyperlabAccess;
  canCreate: boolean;
  /** The views of the page, which start the line above the list. */
  views: ReactNode;
};

type ExperimentScope = "project" | "workspace";

export function ReleasesExperimentsTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
  views,
}: WorkspaceTabProps) {
  const intl = useIntl();
  const [scope, setScope] = useState<ExperimentScope>("project");
  const [query, setQuery] = useState("");
  const table = useTableLayout("release-experiments");
  const listQuery = useWorkspaceResourceQuery<HyperlabExperimentListItem>(
    organizationSlug,
    "experiments",
    access,
  );
  const hyperlabHref = buildHyperlabPath(organizationSlug, "experiments");
  const scopes = [
    { value: "project", label: intl.formatMessage(messages.experimentScopeProject) },
    { value: "workspace", label: intl.formatMessage(messages.experimentScopeWorkspace) },
  ];
  const usesProject = (experiment: HyperlabExperimentListItem) =>
    experimentUsesProject(experiment, projectId);

  const items = listQuery.data ?? [];
  let instead: ReactNode;
  if (access === "access_denied" || isReleasesAccessDenied(listQuery.error)) {
    instead = <ReleasesAccessDenied />;
  } else if (listQuery.isPending) {
    instead = <ReleasesLoadingRows />;
  } else if (listQuery.isError) {
    instead = <ReleasesLoadError onRetry={() => void listQuery.refetch()} />;
  } else if (items.length === 0) {
    instead = (
      <ReleasesFirstUse
        title={<FormattedMessage {...messages.experimentsEmptyTitle} />}
        description={<FormattedMessage {...messages.experimentsEmptyDescription} />}
        action={
          canCreate ? (
            <Button size="sm" render={<OrgNavLink href={hyperlabHref} />}>
              <FormattedMessage {...messages.createInHyperlab} />
            </Button>
          ) : null
        }
      />
    );
  }

  const scoped = scope === "workspace" ? items : items.filter(usesProject);
  const visible = scoped.filter(({ name }) => matchesWords(query, [name]));

  const columns: GroupedTableColumn<HyperlabExperimentListItem>[] = [
    {
      id: "experiment",
      label: intl.formatMessage(messages.columnExperiment),
      primary: true,
      sortValue: ({ name }) => name,
      cell: (experiment) => (
        <RowName
          leading={
            <IconTile size="xs" tone="category-3">
              <FlaskIcon />
            </IconTile>
          }
          name={
            <OrgNavLink
              href={buildHyperlabPath(
                organizationSlug,
                `experiments/${encodeURIComponent(experiment.id)}`,
              )}
            >
              <SearchMatch text={experiment.name} />
            </OrgNavLink>
          }
          fullName={experiment.name}
          mark={
            // The project's own list has no others to tell them from.
            scope === "workspace" && usesProject(experiment) ? (
              <Badge variant="outline">
                <FormattedMessage {...messages.usesThisProject} />
              </Badge>
            ) : undefined
          }
          detail={
            experiment.projectIds.length > 1 ? (
              <FormattedMessage
                {...messages.experimentSpansProjects}
                values={{ count: experiment.projectIds.length }}
              />
            ) : null
          }
        />
      ),
    },
    {
      id: "kind",
      label: intl.formatMessage(messages.columnKind),
      kind: "choice",
      width: "compact",
      minRem: 6.5,
      sortValue: ({ kind }) => intl.formatMessage(EXPERIMENT_KIND_MESSAGES[kind]),
      cell: ({ kind }) => <FormattedMessage {...EXPERIMENT_KIND_MESSAGES[kind]} />,
    },
    {
      id: "status",
      label: intl.formatMessage(messages.columnStatus),
      kind: "status",
      width: "compact",
      minRem: 7.5,
      sortValue: (experiment) => EXPERIMENT_STATES.indexOf(experimentState(experiment)),
      cell: (experiment) => <HyperlabStatusBadge experiment={experiment} />,
    },
    {
      id: "rollout",
      label: intl.formatMessage(messages.columnRollout),
      numeric: true,
      width: "narrow",
      sortValue: ({ rolloutPercentage }) => rolloutPercentage,
      cell: ({ rolloutPercentage }) =>
        intl.formatMessage(messages.rolloutValue, { value: rolloutToPercent(rolloutPercentage) }),
    },
    {
      id: "updated",
      label: intl.formatMessage(messages.columnUpdated),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ updatedAt }) => Date.parse(updatedAt),
      cell: ({ updatedAt }) => <RelativeTime value={updatedAt} />,
    },
  ];

  return (
    <Rows spacing="1.5u">
      <ListToolbar
        views={views}
        search={
          instead
            ? undefined
            : {
                value: query,
                onChange: setQuery,
                label: intl.formatMessage(messages.searchExperiments),
                placeholder: intl.formatMessage(messages.searchExperiments),
              }
        }
        controls={
          instead ? undefined : (
            <>
              <Select
                value={scope}
                items={scopes}
                onValueChange={(next) => setScope(next === "project" ? "project" : "workspace")}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={intl.formatMessage(messages.experimentScopeLabel)}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {scopes.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <TableColumnsMenu columns={columns} table={table} />
            </>
          )
        }
        actions={
          instead ? undefined : (
            <Button size="sm" variant="outline" render={<OrgNavLink href={hyperlabHref} />}>
              <FormattedMessage {...messages.openInHyperlab} />
            </Button>
          )
        }
      />
      {instead ? null : (
        <WorkspaceNote icon={FlaskIcon}>
          <FormattedMessage {...messages.experimentsNote} />
        </WorkspaceNote>
      )}
      {instead ??
        (scoped.length === 0 ? (
          <ReleasesEmpty
            icon={FlaskIcon}
            title={<FormattedMessage {...messages.projectExperimentsEmptyTitle} />}
            description={<FormattedMessage {...messages.projectExperimentsEmptyDescription} />}
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setScope("workspace")}
              >
                <FormattedMessage {...messages.showWorkspaceExperiments} />
              </Button>
            }
          />
        ) : visible.length === 0 ? (
          <NothingFound things="experiments" query={query} onClearSearch={() => setQuery("")} />
        ) : (
          <SearchMatchProvider matcher={wordsMatcher(query)}>
            <ListTable
              ariaLabel={intl.formatMessage(messages.experimentsTableLabel)}
              columns={columns}
              table={table}
              rows={visible}
              things="experiments"
              resetKey={JSON.stringify([scope, query])}
              getRowId={({ id }) => id}
            />
          </SearchMatchProvider>
        ))}
    </Rows>
  );
}

/** The views, and why the list under them is missing. */
function NoWorkspaceAccess({ views }: { views: ReactNode }) {
  return (
    <Rows spacing="1.5u">
      <ListToolbar views={views} />
      <ReleasesAccessDenied />
    </Rows>
  );
}

export function ReleasesAudiencesTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
  views,
}: WorkspaceTabProps) {
  if (access === "access_denied") return <NoWorkspaceAccess views={views} />;
  return (
    <HyperlabAudienceLibrary
      organizationSlug={organizationSlug}
      projectId={projectId}
      canWrite={canCreate}
      views={views}
      note={
        <WorkspaceNote icon={UsersThreeIcon}>
          <FormattedMessage {...messages.audiencesNote} />
        </WorkspaceNote>
      }
    />
  );
}

export function ReleasesFlagsTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
  views,
}: WorkspaceTabProps) {
  if (access === "access_denied") return <NoWorkspaceAccess views={views} />;
  return (
    <HyperlabFlagLibrary
      organizationSlug={organizationSlug}
      projectId={projectId}
      canWrite={canCreate}
      views={views}
      note={
        <WorkspaceNote icon={FlagIcon}>
          <FormattedMessage {...messages.flagsNote} />
        </WorkspaceNote>
      }
    />
  );
}
