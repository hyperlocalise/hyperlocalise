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
import Link from "next/link";
import { FlagIcon, FlaskIcon, UsersIcon, type Icon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TypographyP } from "@/components/ui/typography";
import { experimentUsesProject } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { paginate } from "@/packages/releases/browsing-distributions/release-pages";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesFirstUse,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
  ReleasesPagination,
} from "@/packages/releases/browsing-distributions/releases-states";
import { releasesStatesMessages } from "@/packages/releases/browsing-distributions/releases-states.messages";

import {
  hyperlabQueryKeys,
  useHyperlabClient,
  type HyperlabExperiment,
  type HyperlabExperimentListItem,
} from "../../../../hyperlab/_components/hyperlab-api";
import {
  HyperlabAudienceLibrary,
  HyperlabFlagLibrary,
} from "../../../../hyperlab/_components/hyperlab-library";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "../../../../hyperlab/_components/hyperlab-ui";
import { HyperlabWorkspaceProvider } from "../../../../hyperlab/store/hyperlab-workspace-context";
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
  enabled: boolean,
) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys[resource](organizationSlug),
    enabled,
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

export function HyperlabDisabled({
  organizationSlug,
  icon,
}: {
  organizationSlug: string;
  icon: Icon;
}) {
  return (
    <ReleasesEmpty
      icon={icon}
      title={<FormattedMessage {...messages.featureDisabledTitle} />}
      description={<FormattedMessage {...messages.featureDisabledDescription} />}
      action={
        <Button
          size="sm"
          variant="outline"
          render={<Link href={buildHyperlabPath(organizationSlug)} />}
        >
          <FormattedMessage {...messages.learnMore} />
        </Button>
      }
    />
  );
}

/** Search, paginate and render the loading, error, first-use and no-match states. */
function WorkspaceResourceList<T extends { id: string }>({
  organizationSlug,
  resource,
  access,
  icon,
  searchLabel,
  emptyTitle,
  emptyDescription,
  canCreate,
  matches,
  headers,
  renderRow,
  scope,
  controls,
}: {
  organizationSlug: string;
  resource: WorkspaceResource;
  access: ReleasesHyperlabAccess;
  icon: Icon;
  searchLabel: MessageDescriptor;
  emptyTitle: MessageDescriptor;
  emptyDescription: MessageDescriptor;
  canCreate: boolean;
  matches: (item: T, query: string) => boolean;
  headers: ReactNode[];
  renderRow: (item: T) => ReactNode;
  /** Narrows the list before the search, such as to one project. `empty` shows when none match. */
  scope?: { matches: (item: T) => boolean; empty: ReactNode };
  /** Shown beside the search box. */
  controls?: ReactNode;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const listQuery = useWorkspaceResourceQuery<T>(organizationSlug, resource, access === "enabled");
  const hyperlabHref = buildHyperlabPath(organizationSlug, resource);

  if (access === "access_denied") {
    return <ReleasesAccessDenied />;
  }
  if (access === "feature_disabled") {
    return <HyperlabDisabled organizationSlug={organizationSlug} icon={icon} />;
  }
  if (listQuery.isPending) {
    return <ReleasesLoadingRows />;
  }
  if (listQuery.isError) {
    return isReleasesAccessDenied(listQuery.error) ? (
      <ReleasesAccessDenied />
    ) : (
      <ReleasesLoadError onRetry={() => void listQuery.refetch()} />
    );
  }

  const items = listQuery.data;
  if (items.length === 0) {
    return (
      <ReleasesFirstUse
        title={<FormattedMessage {...emptyTitle} />}
        description={<FormattedMessage {...emptyDescription} />}
        action={
          canCreate ? (
            <Button size="sm" render={<Link href={hyperlabHref} />}>
              <FormattedMessage {...messages.createInHyperlab} />
            </Button>
          ) : null
        }
      />
    );
  }

  const normalized = query.trim().toLocaleLowerCase();
  const scoped = scope ? items.filter(scope.matches) : items;
  const filtered = normalized === "" ? scoped : scoped.filter((item) => matches(item, normalized));
  const current = paginate(filtered, page);

  return (
    <Rows spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <SearchField
          pageSearch
          width="medium"
          value={query}
          label={intl.formatMessage(searchLabel)}
          placeholder={intl.formatMessage(searchLabel)}
          onValueChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
        />
        {controls}
        <Button size="sm" variant="outline" render={<Link href={hyperlabHref} />}>
          <FormattedMessage {...messages.openInHyperlab} />
        </Button>
      </Row>
      {scope && scoped.length === 0 ? (
        scope.empty
      ) : filtered.length === 0 ? (
        <ReleasesNoMatches
          onClear={() => {
            setQuery("");
            setPage(1);
          }}
        />
      ) : (
        <>
          <HyperlabTable headers={headers}>{current.items.map(renderRow)}</HyperlabTable>
          <ReleasesPagination page={current} onPageChange={setPage} />
        </>
      )}
    </Rows>
  );
}

function UpdatedCell({ value }: { value: string }) {
  const intl = useIntl();
  return (
    <HyperlabTableCell>
      <time dateTime={value}>{intl.formatDate(value, { dateStyle: "medium" })}</time>
    </HyperlabTableCell>
  );
}

function NameLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium break-words hover:underline">
      {children}
    </Link>
  );
}

type WorkspaceTabProps = {
  organizationSlug: string;
  access: ReleasesHyperlabAccess;
  canCreate: boolean;
};

type ExperimentScope = "project" | "workspace";

export function ReleasesExperimentsTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
}: WorkspaceTabProps & { projectId: string }) {
  const intl = useIntl();
  const [scope, setScope] = useState<ExperimentScope>("project");
  const scopes = [
    { value: "project", label: intl.formatMessage(messages.experimentScopeProject) },
    { value: "workspace", label: intl.formatMessage(messages.experimentScopeWorkspace) },
  ];
  return (
    <WorkspaceResourceList<HyperlabExperimentListItem>
      organizationSlug={organizationSlug}
      resource="experiments"
      access={access}
      icon={FlaskIcon}
      canCreate={canCreate}
      searchLabel={messages.searchExperiments}
      emptyTitle={messages.experimentsEmptyTitle}
      emptyDescription={messages.experimentsEmptyDescription}
      scope={{
        matches: (experiment) =>
          scope === "workspace" || experimentUsesProject(experiment, projectId),
        empty: (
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
        ),
      }}
      controls={
        <Box flexSize="grow">
          <Select
            value={scope}
            items={scopes}
            onValueChange={(next) => setScope(next === "project" ? "project" : "workspace")}
          >
            <SelectTrigger
              width="md"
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
        </Box>
      }
      matches={(experiment, query) => experiment.name.toLocaleLowerCase().includes(query)}
      headers={[
        <FormattedMessage key="name" {...messages.columnName} />,
        <FormattedMessage key="kind" {...messages.columnKind} />,
        <FormattedMessage key="status" {...messages.columnStatus} />,
        <FormattedMessage key="rollout" {...messages.columnRollout} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
      ]}
      renderRow={(experiment) => (
        <HyperlabTableRow key={experiment.id}>
          <HyperlabTableCell>
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <NameLink
                href={buildHyperlabPath(
                  organizationSlug,
                  `experiments/${encodeURIComponent(experiment.id)}`,
                )}
              >
                {experiment.name}
              </NameLink>
              {experimentUsesProject(experiment, projectId) ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.usesThisProject} />
                </Badge>
              ) : null}
            </Row>
            {experiment.projectIds.length > 1 ? (
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.experimentSpansProjects}
                  values={{ count: experiment.projectIds.length }}
                />
              </TypographyP>
            ) : null}
          </HyperlabTableCell>
          <HyperlabTableCell>
            <FormattedMessage {...EXPERIMENT_KIND_MESSAGES[experiment.kind]} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            <HyperlabStatusBadge experiment={experiment} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            {intl.formatMessage(messages.rolloutValue, {
              value: rolloutToPercent(experiment.rolloutPercentage),
            })}
          </HyperlabTableCell>
          <UpdatedCell value={experiment.updatedAt} />
        </HyperlabTableRow>
      )}
    />
  );
}

/** The shared library itself, once this member can open Hyperlab in this workspace. */
function WorkspaceLibraryTab({
  organizationSlug,
  access,
  icon,
  children,
}: {
  organizationSlug: string;
  access: ReleasesHyperlabAccess;
  icon: Icon;
  children: ReactNode;
}) {
  if (access === "access_denied") {
    return <ReleasesAccessDenied />;
  }
  if (access === "feature_disabled") {
    return <HyperlabDisabled organizationSlug={organizationSlug} icon={icon} />;
  }
  return <HyperlabWorkspaceProvider>{children}</HyperlabWorkspaceProvider>;
}

export function ReleasesAudiencesTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
}: WorkspaceTabProps & { projectId: string }) {
  return (
    <WorkspaceLibraryTab organizationSlug={organizationSlug} access={access} icon={UsersIcon}>
      <HyperlabAudienceLibrary
        organizationSlug={organizationSlug}
        projectId={projectId}
        canWrite={canCreate}
      />
    </WorkspaceLibraryTab>
  );
}

export function ReleasesFlagsTab({
  organizationSlug,
  projectId,
  access,
  canCreate,
}: WorkspaceTabProps & { projectId: string }) {
  return (
    <WorkspaceLibraryTab organizationSlug={organizationSlug} access={access} icon={FlagIcon}>
      <HyperlabFlagLibrary
        organizationSlug={organizationSlug}
        projectId={projectId}
        canWrite={canCreate}
      />
    </WorkspaceLibraryTab>
  );
}
