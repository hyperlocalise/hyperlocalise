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
import { FlagIcon, FlaskIcon, UsersIcon, type Icon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  hyperlabQueryKeys,
  useHyperlabClient,
  type HyperlabAudience,
  type HyperlabExperiment,
  type HyperlabExperimentListItem,
  type HyperlabFlag,
} from "../../../../hyperlab/_components/hyperlab-api";
import { rolloutToPercent } from "../../../../hyperlab/_components/hyperlab-schedule";
import { HyperlabStatusBadge } from "../../../../hyperlab/_components/hyperlab-status-badge";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "../../../../hyperlab/_components/hyperlab-ui";
import { ReleasesLoadFailure, isReleasesAccessDenied } from "./distributions-api";
import type { ReleasesHyperlabAccess } from "./releases-access";
import { releasesOverviewMessages as messages } from "./releases-overview.messages";
import { paginate } from "./releases-overview-model";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
  ReleasesPagination,
} from "./releases-states";

type WorkspaceResource = "experiments" | "audiences" | "flags";

const EXPERIMENT_KIND_MESSAGES = {
  toggle: messages.experimentKindToggle,
  ab: messages.experimentKindAb,
} as const satisfies Record<HyperlabExperiment["kind"], MessageDescriptor>;

const FLAG_KIND_MESSAGES = {
  experiment: messages.flagKindExperiment,
  config: messages.flagKindConfig,
} as const satisfies Record<HyperlabFlag["kind"], MessageDescriptor>;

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
        throw new ReleasesLoadFailure(intl.formatMessage(messages.loadError), response.status);
      }
      const body = (await response.json()) as Record<string, unknown>;
      const items = body[resource];
      return Array.isArray(items) ? (items as T[]) : [];
    },
  });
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
  filter,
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
  /** Narrows the list before the search, such as to one project. */
  filter?: { matches: (item: T) => boolean; onClear: () => void };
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
    return (
      <ReleasesEmpty
        icon={icon}
        title={<FormattedMessage {...messages.featureDisabledTitle} />}
        description={<FormattedMessage {...messages.featureDisabledDescription} />}
        action={
          <Button
            size="sm"
            variant="outline"
            nativeButton={false}
            render={<Link href={buildHyperlabPath(organizationSlug)} />}
          >
            <FormattedMessage {...messages.learnMore} />
          </Button>
        }
      />
    );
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
      <ReleasesEmpty
        icon={icon}
        title={<FormattedMessage {...emptyTitle} />}
        description={<FormattedMessage {...emptyDescription} />}
        action={
          canCreate ? (
            <Button size="sm" nativeButton={false} render={<Link href={hyperlabHref} />}>
              <FormattedMessage {...messages.createInHyperlab} />
            </Button>
          ) : null
        }
      />
    );
  }

  const normalized = query.trim().toLocaleLowerCase();
  const filtered = items.filter(
    (item) => (!filter || filter.matches(item)) && (normalized === "" || matches(item, normalized)),
  );
  const current = paginate(filtered, page);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          type="search"
          className="w-full sm:w-64"
          value={query}
          aria-label={intl.formatMessage(searchLabel)}
          placeholder={intl.formatMessage(searchLabel)}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        {controls}
        <Button
          size="sm"
          variant="outline"
          nativeButton={false}
          render={<Link href={hyperlabHref} />}
        >
          <FormattedMessage {...messages.openInHyperlab} />
        </Button>
      </div>
      {filtered.length === 0 ? (
        <ReleasesNoMatches
          onClear={() => {
            setQuery("");
            setPage(1);
            filter?.onClear();
          }}
        />
      ) : (
        <>
          <HyperlabTable headers={headers}>{current.items.map(renderRow)}</HyperlabTable>
          <ReleasesPagination page={current} onPageChange={setPage} />
        </>
      )}
    </div>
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
  const [scope, setScope] = useState<ExperimentScope>("workspace");
  const scopes = [
    { value: "workspace", label: intl.formatMessage(messages.experimentScopeWorkspace) },
    { value: "project", label: intl.formatMessage(messages.experimentScopeProject) },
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
      filter={{
        matches: (experiment) => scope === "workspace" || experiment.projectIds.includes(projectId),
        onClear: () => setScope("workspace"),
      }}
      controls={
        <Select
          value={scope}
          items={scopes}
          onValueChange={(next) => setScope(next === "project" ? "project" : "workspace")}
        >
          <SelectTrigger
            className="w-60 sm:me-auto"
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
            <NameLink
              href={buildHyperlabPath(
                organizationSlug,
                `experiments/${encodeURIComponent(experiment.id)}`,
              )}
            >
              {experiment.name}
            </NameLink>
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

export function ReleasesAudiencesTab({ organizationSlug, access, canCreate }: WorkspaceTabProps) {
  const intl = useIntl();
  return (
    <WorkspaceResourceList<HyperlabAudience>
      organizationSlug={organizationSlug}
      resource="audiences"
      access={access}
      icon={UsersIcon}
      canCreate={canCreate}
      searchLabel={messages.searchAudiences}
      emptyTitle={messages.audiencesEmptyTitle}
      emptyDescription={messages.audiencesEmptyDescription}
      matches={(audience, query) =>
        `${audience.name} ${audience.description ?? ""}`.toLocaleLowerCase().includes(query)
      }
      headers={[
        <FormattedMessage key="name" {...messages.columnName} />,
        <FormattedMessage key="description" {...messages.columnDescription} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
      ]}
      renderRow={(audience) => (
        <HyperlabTableRow key={audience.id}>
          <HyperlabTableCell>
            <NameLink
              href={buildHyperlabPath(
                organizationSlug,
                `audiences/${encodeURIComponent(audience.id)}`,
              )}
            >
              {audience.name}
            </NameLink>
          </HyperlabTableCell>
          <HyperlabTableCell>
            {audience.description || intl.formatMessage(messages.noDescription)}
          </HyperlabTableCell>
          <UpdatedCell value={audience.updatedAt} />
        </HyperlabTableRow>
      )}
    />
  );
}

export function ReleasesFlagsTab({ organizationSlug, access, canCreate }: WorkspaceTabProps) {
  const intl = useIntl();
  return (
    <WorkspaceResourceList<HyperlabFlag>
      organizationSlug={organizationSlug}
      resource="flags"
      access={access}
      icon={FlagIcon}
      canCreate={canCreate}
      searchLabel={messages.searchFlags}
      emptyTitle={messages.flagsEmptyTitle}
      emptyDescription={messages.flagsEmptyDescription}
      matches={(flag, query) =>
        `${flag.key} ${flag.description ?? ""}`.toLocaleLowerCase().includes(query)
      }
      headers={[
        <FormattedMessage key="key" {...messages.columnKey} />,
        <FormattedMessage key="kind" {...messages.columnKind} />,
        <FormattedMessage key="description" {...messages.columnDescription} />,
        <FormattedMessage key="updated" {...messages.columnUpdated} />,
      ]}
      renderRow={(flag) => (
        <HyperlabTableRow key={flag.id}>
          <HyperlabTableCell>
            <NameLink
              href={buildHyperlabPath(organizationSlug, `flags/${encodeURIComponent(flag.id)}`)}
            >
              <code className="font-mono text-xs">{flag.key}</code>
            </NameLink>
          </HyperlabTableCell>
          <HyperlabTableCell>
            <FormattedMessage {...FLAG_KIND_MESSAGES[flag.kind]} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            {flag.description || intl.formatMessage(messages.noDescription)}
          </HyperlabTableCell>
          <UpdatedCell value={flag.updatedAt} />
        </HyperlabTableRow>
      )}
    />
  );
}
