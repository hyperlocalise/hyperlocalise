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
import { usePathname } from "next/navigation";
import { FolderSimpleIcon, PaletteIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useRef } from "react";
import { useIntl } from "react-intl";

import { useActiveTmsProvider } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-active-tms-provider";
import { useTmsLiveProjects } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-live-projects";
import { THEME_OPTIONS, useThemeChoice } from "@/components/theme-toggle/theme-toggle";
import { CommandMenu } from "@/components/ui/command-menu/command-menu";
import {
  useCommandMenu,
  useCommandMenuSection,
} from "@/components/ui/command-menu/command-menu-context";
import {
  COMMAND_MENU_PRIORITY,
  type CommandMenuCommand,
  type CommandMenuSection,
} from "@/components/ui/command-menu/command-menu-store";
import {
  annotateNavigationByWorkspaceFlags,
  annotateNavigationItemsWithWorkspaceFlags,
} from "@/lib/flags/workspace-flag-navigation";
import type { WorkspaceFeatureFlagState } from "@/lib/flags/workos-flag-entities";
import { localizeOrgHref } from "@/lib/navigation/localize-org-href";
import { useOrgRouter } from "@/lib/navigation/use-org-router";

import { appShellCommandMenuMessages as messages } from "./app-shell-command-menu.messages";
import {
  buildDomainNavigationItems,
  buildProjectNavigationGroups,
  buildProjectPath,
  parseDomainRoute,
  parseProjectRoute,
  type NavigationGroup,
  type NavigationItem,
} from "./navigation-config";
import { useOrganizationProjectOptions } from "./use-organization-project-options";

const THEME_PAGE_ID = "theme";

type AppShellCommandMenuProps = {
  organizationSlug: string;
  navigationGroups: readonly NavigationGroup[];
  workspaceFeatureFlags: WorkspaceFeatureFlagState;
  canManageGuidelines: boolean;
  /** Pass null where the page already uses the shortcut. */
  shortcut?: string | null;
};

/** The workspace's command menu, with the commands that every page has. */
export function AppShellCommandMenu({
  organizationSlug,
  navigationGroups,
  workspaceFeatureFlags,
  canManageGuidelines,
  shortcut,
}: AppShellCommandMenuProps) {
  const pathname = usePathname();
  const router = useOrgRouter();

  useCurrentPageSection({ organizationSlug, workspaceFeatureFlags, canManageGuidelines });
  useGoToSection(navigationGroups);
  useThemeSections();

  return (
    <>
      <ProjectsSection organizationSlug={organizationSlug} />
      <CommandMenu
        shortcut={shortcut}
        onNavigate={(href) => router.push(href)}
        resolveHref={(href) => localizeOrgHref(href, pathname)}
      />
    </>
  );
}

function navigationCommands(scope: string, items: readonly NavigationItem[]): CommandMenuCommand[] {
  return items
    .filter((item) => !item.preview && !item.disabled)
    .map((item) => ({
      // The path, so a page keeps its place in Recent whatever language the label is in.
      id: `${scope}:${item.href}`,
      label: item.label,
      icon: item.icon,
      keywords: item.description ? [item.description] : undefined,
      href: item.href,
      shortcut: item.shortcut,
    }));
}

function useGoToSection(navigationGroups: readonly NavigationGroup[]) {
  const intl = useIntl();
  const section = useMemo<CommandMenuSection>(
    () => ({
      id: "go-to",
      label: intl.formatMessage(messages.goTo),
      commands: navigationCommands(
        "go-to",
        navigationGroups.flatMap((group) => group.items),
      ),
    }),
    [intl, navigationGroups],
  );
  useCommandMenuSection(section);
}

function useCurrentPageSection({
  organizationSlug,
  workspaceFeatureFlags,
  canManageGuidelines,
}: Pick<
  AppShellCommandMenuProps,
  "organizationSlug" | "workspaceFeatureFlags" | "canManageGuidelines"
>) {
  const intl = useIntl();
  const pathname = usePathname();
  const projectRoute = parseProjectRoute(pathname);
  const domainRoute = parseDomainRoute(pathname);
  const projectId =
    projectRoute?.organizationSlug === organizationSlug ? projectRoute.projectId : null;
  const linkedDomainId =
    domainRoute?.organizationSlug === organizationSlug ? domainRoute.linkedDomainId : null;

  const section = useMemo<CommandMenuSection | null>(() => {
    if (projectId) {
      const groups = annotateNavigationByWorkspaceFlags(
        buildProjectNavigationGroups(organizationSlug, projectId, intl, {
          showGuideline: canManageGuidelines,
        }),
        workspaceFeatureFlags,
      );
      return {
        id: "current-page",
        label: intl.formatMessage(messages.thisProject),
        priority: COMMAND_MENU_PRIORITY.page,
        commands: navigationCommands(
          "project",
          groups.flatMap((group) => group.items),
        ),
      };
    }
    if (linkedDomainId) {
      return {
        id: "current-page",
        label: intl.formatMessage(messages.thisDomain),
        priority: COMMAND_MENU_PRIORITY.page,
        commands: navigationCommands(
          "domain",
          annotateNavigationItemsWithWorkspaceFlags(
            buildDomainNavigationItems(organizationSlug, linkedDomainId, intl),
            workspaceFeatureFlags,
          ),
        ),
      };
    }
    return null;
  }, [
    canManageGuidelines,
    intl,
    linkedDomainId,
    organizationSlug,
    projectId,
    workspaceFeatureFlags,
  ]);
  useCommandMenuSection(section);
}

/**
 * Loads projects when the menu opens, and lists them once someone types. Projects in a connected
 * TMS come from their own endpoint, so either list can show while the other loads or fails.
 */
const ProjectsSection = observer(function ProjectsSection({
  organizationSlug,
}: {
  organizationSlug: string;
}) {
  const intl = useIntl();
  const menu = useCommandMenu();
  const enabled = menu.isOpen && Boolean(organizationSlug);
  const native = useOrganizationProjectOptions(organizationSlug, { enabled });
  const connection = useActiveTmsProvider(organizationSlug, { enabled });
  const connected = useTmsLiveProjects(organizationSlug, {
    enabled: enabled && Boolean(connection.data),
  });

  const queries = [native, connection, connected];
  const status = queries.some((query) => query.isLoading)
    ? "loading"
    : queries.some((query) => query.isLoadingError)
      ? "error"
      : undefined;
  // The section keeps one function, so it only registers again when what it shows changes.
  const retryRef = useRef<() => void>(() => {});
  useEffect(() => {
    retryRef.current = () => {
      queries.filter((query) => query.isLoadingError).forEach((query) => void query.refetch());
    };
  });

  const section = useMemo<CommandMenuSection>(() => {
    const projects = [
      ...(connected.data ?? []).map(({ id, name }) => ({ id, name })),
      ...(native.data ?? []).map(({ value, label }) => ({ id: value, name: label })),
    ];
    return {
      id: "projects",
      label: intl.formatMessage(messages.projects),
      status,
      onRetry: () => retryRef.current(),
      commands: projects.map(({ id, name }) => ({
        id: `project:${id}`,
        label: name,
        icon: FolderSimpleIcon,
        searchOnly: true,
        href: buildProjectPath(organizationSlug, id),
      })),
    };
  }, [connected.data, intl, native.data, organizationSlug, status]);
  useCommandMenuSection(section);
  return null;
});

function useThemeSections() {
  const intl = useIntl();
  const { activeTheme, changeTheme } = useThemeChoice();

  const preferences = useMemo<CommandMenuSection>(
    () => ({
      id: "preferences",
      label: intl.formatMessage(messages.preferences),
      priority: COMMAND_MENU_PRIORITY.low,
      commands: [
        {
          id: "preferences.theme",
          label: intl.formatMessage(messages.changeTheme),
          icon: PaletteIcon,
          keywords: intl
            .formatMessage(messages.themeKeywords)
            .split(",")
            .map((keyword) => keyword.trim()),
          opens: {
            id: THEME_PAGE_ID,
            title: intl.formatMessage(messages.theme),
            placeholder: intl.formatMessage(messages.themePlaceholder),
          },
        },
      ],
    }),
    [intl],
  );
  useCommandMenuSection(preferences);

  const themes = useMemo<CommandMenuSection>(
    () => ({
      id: "preferences.themes",
      label: intl.formatMessage(messages.theme),
      priority: COMMAND_MENU_PRIORITY.low,
      page: THEME_PAGE_ID,
      commands: THEME_OPTIONS.map(({ value, icon, label }) => ({
        id: `preferences.theme.${value}`,
        label: intl.formatMessage(label),
        icon,
        checked: value === activeTheme,
        run: () => changeTheme(value),
      })),
    }),
    [activeTheme, changeTheme, intl],
  );
  useCommandMenuSection(themes);
}
