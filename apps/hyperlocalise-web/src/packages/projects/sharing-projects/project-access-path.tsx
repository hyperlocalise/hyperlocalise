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

import { LanguageList } from "@/components/ui/language";
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import { useIntl, type IntlShape } from "react-intl";

import type { ProjectAccessPath, ProjectGrantRole } from "./project-sharing";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { projectPeoplePanelMessages } from "./project-sharing.messages";

import { projectAccessPathMessages as messages } from "./project-access-path.messages";

const GRANT_ROLE_LABELS = {
  viewer: projectPeoplePanelMessages.roleViewer,
  translator: projectPeoplePanelMessages.roleTranslator,
  reviewer: projectPeoplePanelMessages.roleReviewer,
  manager: projectPeoplePanelMessages.roleManager,
} as const satisfies Record<ProjectGrantRole, typeof projectPeoplePanelMessages.roleViewer>;

/** How someone reaches a project, in a few words. */
export function formatProjectAccessPath(path: ProjectAccessPath, intl: IntlShape): string {
  const role = path.role ? intl.formatMessage(GRANT_ROLE_LABELS[path.role]) : "";
  switch (path.kind) {
    case "workspace_role":
      return intl.formatMessage(messages.workspaceRole);
    case "owning_team":
      return intl.formatMessage(messages.owningTeam, { team: path.teamName ?? "" });
    case "direct_grant":
      return intl.formatMessage(messages.directGrant, { role });
    case "team_grant":
      return intl.formatMessage(messages.teamGrant, { team: path.teamName ?? "", role });
  }
}

/**
 * One category per way in, so the kinds of access read apart at a glance. Categories carry no
 * status (DESIGN-TOKENS.md, Category tokens); keep this the only map for project access.
 */
const ACCESS_KIND_DOT = {
  workspace_role: "category-2",
  owning_team: "category-1",
  direct_grant: "category-4",
  team_grant: "category-5",
} as const satisfies Record<ProjectAccessPath["kind"], StatusDotTone>;

/** The ways someone reaches a project, each with its color dot. */
export function ProjectAccessPathList({
  paths,
  className,
}: {
  paths: readonly ProjectAccessPath[];
  className?: string;
}) {
  const intl = useIntl();
  return (
    <ul className={cn("flex min-w-0 flex-col gap-1", className)}>
      {paths.map((path, index) => (
        <Row
          tagName="li"
          key={`${path.kind}-${path.teamId ?? index}`}
          spacing="1u"
          alignY="center"
          width="auto"
          minWidth="0"
        >
          <StatusDot tone={ACCESS_KIND_DOT[path.kind]} />
          <Text tagName="span" minWidth="0" breakBehavior="word" size="inherit">
            {formatProjectAccessPath(path, intl)}
          </Text>
        </Row>
      ))}
    </ul>
  );
}

/**
 * The languages someone works on across their ways in: every language when any way covers
 * them all, otherwise every language any way names.
 */
export function projectAccessLocales(paths: readonly ProjectAccessPath[]): string[] | "all" {
  if (paths.some((path) => path.locales.length === 0)) {
    return "all";
  }
  return [...new Set(paths.flatMap((path) => path.locales))].sort();
}

export function ProjectAccessLanguages({
  paths,
  limit,
  className,
}: {
  paths: readonly ProjectAccessPath[];
  /** How many to show before "+3". All of them when left out. */
  limit?: number;
  className?: string;
}) {
  const intl = useIntl();
  const locales = projectAccessLocales(paths);
  if (locales === "all") {
    return (
      <span className={cn("text-muted-foreground", className)}>
        {intl.formatMessage(messages.allLanguages)}
      </span>
    );
  }
  return (
    <span className={className}>
      <LanguageList locales={locales} limit={limit} />
    </span>
  );
}
