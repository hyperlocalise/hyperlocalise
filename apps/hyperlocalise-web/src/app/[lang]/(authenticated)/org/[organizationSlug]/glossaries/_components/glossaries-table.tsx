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
import { Text } from "@/components/ui/typography";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WorkspaceGroupedTableColumn } from "../../_components/workspace-grouped-table";
import { ResourceIdentity } from "@/packages/choosing-project-icons/resource-identity";
import { providerLabel, type GlossaryListRow } from "./glossary-list";
import { glossariesTableMessages } from "./glossaries-table.messages";

export type GlossariesTableQuery = {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  refetch?: () => void;
};

export function useGlossariesTableColumns(
  organizationSlug: string,
): WorkspaceGroupedTableColumn<GlossaryListRow>[] {
  const intl = useIntl();

  return [
    {
      id: "name",
      label: intl.formatMessage(glossariesTableMessages.nameColumn),
      primary: true,
      cell: (glossary) => (
        <GlossaryNameCell glossary={glossary} organizationSlug={organizationSlug} />
      ),
    },
    {
      id: "source",
      label: intl.formatMessage(glossariesTableMessages.sourceLabel),
      width: "compact",
      cell: (glossary) => (
        <Badge variant="secondary" maxWidth="full">
          <Text tagName="span" size="inherit" lineClamp={1}>
            {glossary.source === "native"
              ? intl.formatMessage(glossariesTableMessages.sourceWorkspace)
              : `${providerLabel(glossary.externalProviderKind ?? "") || intl.formatMessage(glossariesTableMessages.sourceExternalTms)} · ${intl.formatMessage(glossariesTableMessages.sourceReadOnly)}`}
          </Text>
        </Badge>
      ),
    },
    {
      id: "terms",
      label: intl.formatMessage(glossariesTableMessages.termsLabel),
      width: "narrow",
      numeric: true,
      cell: (glossary) => glossary.termCountLabel,
    },
    {
      id: "languages",
      label: intl.formatMessage(glossariesTableMessages.languagesLabel),
      width: "wide",
      cell: (glossary) => {
        const languages = glossaryLanguagesLabel(glossary);
        return languages ? (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Box tagName="span" />}>{languages}</TooltipTrigger>
            <TooltipContent>{languages}</TooltipContent>
          </Tooltip>
        ) : null;
      },
    },
    {
      id: "projects",
      label: intl.formatMessage(glossariesTableMessages.projectsColumn),
      width: "medium",
      cell: (glossary) => {
        const projects = glossaryProjectsLabel(glossary, intl);
        return projects ? (
          <GlossaryProjectsCell
            glossary={glossary}
            projects={projects}
            organizationSlug={organizationSlug}
          />
        ) : null;
      },
    },
    {
      id: "updated",
      label: intl.formatMessage(glossariesTableMessages.updatedColumn),
      width: "medium",
      cell: (glossary) => {
        if (!glossary.updatedAtIso) return null;
        const time = <RelativeTime value={glossary.updatedAtIso} />;
        if (!glossary.updatedBy) return time;
        return (
          <FormattedMessage
            {...glossariesTableMessages.updatedBy}
            values={{ time, name: glossary.updatedBy }}
          />
        );
      },
    },
  ];
}

function glossaryLanguagesLabel(glossary: GlossaryListRow) {
  return [glossary.sourceLocaleLabel, glossary.secondaryLocaleSummary].filter(Boolean).join(", ");
}

function GlossaryNameCell({
  glossary,
  organizationSlug,
}: {
  glossary: GlossaryListRow;
  organizationSlug: string;
}) {
  const name = glossary.detailId ? (
    <OrgNavLink href={`/org/${organizationSlug}/glossaries/${glossary.detailId}`} prefetch>
      {glossary.name}
    </OrgNavLink>
  ) : glossary.externalUrl ? (
    <a href={glossary.externalUrl} target="_blank" rel="noreferrer">
      {glossary.name}
    </a>
  ) : (
    glossary.name
  );

  return (
    <ResourceIdentity
      id={glossary.id}
      kind="glossary"
      name={name}
      description={glossary.description}
    />
  );
}

function glossaryProjectsLabel(glossary: GlossaryListRow, intl: ReturnType<typeof useIntl>) {
  return glossary.source === "native"
    ? intl.formatMessage(glossariesTableMessages.usedInProjects, {
        count: glossary.projectCount ?? 0,
      })
    : (glossary.externalProjectName ??
        (glossary.externalProjectId
          ? intl.formatMessage(glossariesTableMessages.projectId, {
              projectId: glossary.externalProjectId,
            })
          : null));
}

function GlossaryProjectsCell({
  glossary,
  projects,
  organizationSlug,
}: {
  glossary: GlossaryListRow;
  projects: string;
  organizationSlug: string;
}) {
  if (glossary.projectLinkId) {
    return (
      <Tooltip whenTruncated>
        <TooltipTrigger
          render={
            <OrgNavLink
              href={`/org/${organizationSlug}/projects/${glossary.projectLinkId}`}
              prefetch
              className="underline-offset-2 hover:text-foreground hover:underline"
            />
          }
        >
          {projects}
        </TooltipTrigger>
        <TooltipContent>{projects}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Tooltip whenTruncated>
      <TooltipTrigger render={<Box tagName="span" />}>{projects}</TooltipTrigger>
      <TooltipContent>{projects}</TooltipContent>
    </Tooltip>
  );
}

export function GlossariesEmptyAction({
  organizationSlug,
  label,
}: {
  organizationSlug: string;
  label?: string;
}) {
  return (
    <Button
      render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
      variant="outline"
      size="sm"
    >
      {label ?? <FormattedMessage {...glossariesTableMessages.connectProvider} />}
    </Button>
  );
}
