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
import {
  CodeIcon,
  PenNibIcon,
  TableIcon,
  TerminalWindowIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsMenu } from "@/components/settings/settings-menu";
import {
  ContentEditorIcon,
  MembersIcon,
  ProjectsIcon,
  QueriesIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { StatusDot } from "@/components/ui/status-dot";

import { projectSettingsNavMessages as messages } from "./project-settings-nav.messages";

export type ProjectSettingsNavItemId =
  | "general"
  | "style-guide"
  | "locales"
  | "people"
  | "issue-templates"
  | "issue-columns"
  | "content-editor"
  | "translation-memories"
  | "repositories"
  | "cli";

type ProjectSettingsNavGroupId = "project" | "workflow" | "developer";

const PROJECT_SETTINGS_NAV_GROUPS: {
  id: ProjectSettingsNavGroupId;
  items: ProjectSettingsNavItemId[];
}[] = [
  { id: "project", items: ["general", "style-guide", "locales", "people"] },
  {
    id: "workflow",
    items: ["issue-templates", "issue-columns", "content-editor", "translation-memories"],
  },
  { id: "developer", items: ["repositories", "cli"] },
];

const groupMessages = {
  project: messages.projectGroup,
  workflow: messages.workflowGroup,
  developer: messages.developerGroup,
} as const satisfies Record<ProjectSettingsNavGroupId, typeof messages.projectGroup>;

const itemMessages = {
  general: messages.general,
  "style-guide": messages.styleGuide,
  locales: messages.locales,
  people: messages.people,
  "issue-templates": messages.issueTemplates,
  "issue-columns": messages.issueColumns,
  "content-editor": messages.contentEditor,
  "translation-memories": messages.translationMemories,
  repositories: messages.repositories,
  cli: messages.cli,
} as const satisfies Record<ProjectSettingsNavItemId, typeof messages.general>;

const itemIcons = {
  general: ProjectsIcon,
  "style-guide": PenNibIcon,
  locales: TranslateIcon,
  people: MembersIcon,
  "issue-templates": QueriesIcon,
  "issue-columns": TableIcon,
  "content-editor": ContentEditorIcon,
  "translation-memories": TranslationMemoriesIcon,
  repositories: CodeIcon,
  cli: TerminalWindowIcon,
} as const satisfies Record<ProjectSettingsNavItemId, typeof CodeIcon>;

/** The menu of a project's settings, with a mark on what is not saved yet. */
export function ProjectSettingsNav({
  visibleItems,
  activeItem,
  dirtyItems,
  onSelect,
}: {
  visibleItems: ReadonlySet<ProjectSettingsNavItemId>;
  activeItem: ProjectSettingsNavItemId;
  dirtyItems: ReadonlySet<ProjectSettingsNavItemId>;
  onSelect: (item: ProjectSettingsNavItemId) => void;
}) {
  const intl = useIntl();

  return (
    <SettingsMenu
      aria-label={intl.formatMessage(messages.navAriaLabel)}
      phoneLayout="strip"
      groups={PROJECT_SETTINGS_NAV_GROUPS.map((group) => ({
        id: group.id,
        label: <FormattedMessage {...groupMessages[group.id]} />,
        items: group.items
          .filter((id) => visibleItems.has(id))
          .map((id) => ({
            id,
            icon: itemIcons[id],
            label: <FormattedMessage {...itemMessages[id]} />,
            mark: dirtyItems.has(id) ? (
              <StatusDot
                tone="primary"
                size="small"
                label={intl.formatMessage(messages.unsavedChanges)}
              />
            ) : null,
          })),
      })).filter((group) => group.items.length > 0)}
      activeItem={activeItem}
      renderItem={(id, props) => <button type="button" onClick={() => onSelect(id)} {...props} />}
    />
  );
}
