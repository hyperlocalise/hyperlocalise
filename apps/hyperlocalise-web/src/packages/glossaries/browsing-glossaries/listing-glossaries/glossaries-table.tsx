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
import { LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { Row } from "@/components/ui/layout/row";
import { LockedMark } from "@/components/ui/locked";
import { Text } from "@/components/ui/typography";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { FormattedMessage, useIntl } from "react-intl";

import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { GroupedTableColumn } from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
import { SearchMatch } from "@/components/ui/search-match";
import { ResourceIdentity } from "@/packages/projects/choosing-project-icons/resource-identity";
import { providerLabel, type GlossaryListLinks, type GlossaryListRow } from "../glossary-list";
import { glossariesTableMessages } from "./glossaries-table.messages";

export function useGlossariesTableColumns(
  links: GlossaryListLinks,
  { showsSource }: { showsSource: boolean },
): GroupedTableColumn<GlossaryListRow>[] {
  const intl = useIntl();

  const columns: GroupedTableColumn<GlossaryListRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(glossariesTableMessages.nameColumn),
      primary: true,
      sortValue: (glossary) => glossary.name,
      loadingShape: "identity",
      cell: (glossary) => <GlossaryNameCell glossary={glossary} renderLink={links.glossary} />,
    },
    {
      id: "source",
      label: intl.formatMessage(glossariesTableMessages.sourceLabel),
      width: "compact",
      cell: (glossary) => (
        <Row spacing="0.5u" alignY="center">
          <Badge variant="secondary" maxWidth="full">
            <Text tagName="span" size="inherit" lineClamp={1}>
              {glossary.source === "native"
                ? intl.formatMessage(glossariesTableMessages.sourceWorkspace)
                : providerLabel(glossary.externalProviderKind ?? "") ||
                  intl.formatMessage(glossariesTableMessages.sourceExternalTms)}
            </Text>
          </Badge>
          {glossary.source === "native" ? null : (
            <LockedMark
              kind="viewOnly"
              reason={intl.formatMessage(glossariesTableMessages.sourceViewOnly)}
            />
          )}
        </Row>
      ),
    },
    {
      id: "languages",
      label: intl.formatMessage(glossariesTableMessages.languagesLabel),
      ...LANGUAGES_COLUMN_SIZE,
      cell: (glossary) => <LanguageList locales={glossaryLocales(glossary)} collapses />,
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
            renderLink={links.project}
          />
        ) : null;
      },
    },
    {
      id: "terms",
      label: intl.formatMessage(glossariesTableMessages.termsLabel),
      width: "narrow",
      numeric: true,
      cell: (glossary) => glossary.termCountLabel,
    },
    {
      id: "updated",
      label: intl.formatMessage(glossariesTableMessages.updatedColumn),
      kind: "date",
      width: "medium",
      cell: (glossary) => {
        if (!glossary.updatedAtIso) return null;
        const time = <RelativeTime value={glossary.updatedAtIso} />;
        if (!glossary.updatedBy) return time;
        const updatedBy = (
          <FormattedMessage
            {...glossariesTableMessages.updatedBy}
            values={{ time, name: glossary.updatedBy }}
          />
        );
        return (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text tagName="span" size="inherit" lineClamp={1} />}>
              {updatedBy}
            </TooltipTrigger>
            <TooltipContent>{updatedBy}</TooltipContent>
          </Tooltip>
        );
      },
    },
  ];

  // Everything is the workspace's own when no TMS is there.
  return showsSource ? columns : columns.filter((column) => column.id !== "source");
}

/** The source first, then what the glossary has terms in. */
function glossaryLocales(glossary: GlossaryListRow) {
  return [...new Set([glossary.sourceLocale, ...glossary.localeCoverage])].filter(Boolean);
}

function GlossaryNameCell({
  glossary,
  renderLink,
}: {
  glossary: GlossaryListRow;
  renderLink: GlossaryListLinks["glossary"];
}) {
  const label = <SearchMatch text={glossary.name} />;
  const name = glossary.detailId ? (
    renderLink({ glossaryId: glossary.detailId, children: label })
  ) : glossary.externalUrl ? (
    <a href={glossary.externalUrl} target="_blank" rel="noreferrer">
      {label}
    </a>
  ) : (
    label
  );

  return (
    <ResourceIdentity
      id={glossary.id}
      kind="glossary"
      icon={resolveProjectIcon(glossary.icon, glossary.id)}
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
  renderLink,
}: {
  glossary: GlossaryListRow;
  projects: string;
  renderLink: GlossaryListLinks["project"];
}) {
  if (glossary.projectLinkId) {
    return (
      <Tooltip whenTruncated>
        <TooltipTrigger render={renderLink(glossary.projectLinkId)}>{projects}</TooltipTrigger>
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
