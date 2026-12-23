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
import { PlusIcon } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import type { OrganizationCapability } from "@/api/auth/policy";
import {
  buildSettingsItemHref,
  filterVisibleSettingsNavGroups,
  settingsNavGroups,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/settings-nav-config";
import {
  settingsItemIcons,
  settingsItemMessages,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/settings-nav-items";
import { useCommandMenuSection } from "@/components/ui/command-menu/command-menu-context";
import {
  COMMAND_MENU_PRIORITY,
  type CommandMenuCommand,
  type CommandMenuSection,
} from "@/components/ui/command-menu/command-menu-store";
import { buildCreateHref } from "@/hooks/use-open-create-from-url";

import { appShellCommandMenuMessages as messages } from "./app-shell-command-menu.messages";
import {
  buildAutomationsPath,
  buildOrganizationPath,
  buildProjectPath,
  findNavigationPage,
  parseProjectRoute,
  type NavigationGroup,
} from "./navigation-config";

/** Pages with a create dialog, and who may use it. The checks are the ones the pages do. */
const CREATE_PAGES = [
  { page: "projects", capability: "projects:write", label: messages.newProject },
  { page: "issues", capability: "write_back:translation", label: messages.newQuery },
  { page: "glossaries", capability: "glossaries:write", label: messages.newGlossary },
  {
    page: "translation-memories",
    capability: "memories:write",
    label: messages.newTranslationMemory,
  },
  { page: "dictionaries", capability: "dictionaries:write", label: messages.newDictionary },
] as const satisfies readonly {
  page: string;
  capability: OrganizationCapability;
  label: MessageDescriptor;
}[];

/** Reads the messages that hold several search words. */
export function splitKeywords(keywords: string) {
  return keywords.split(",").map((keyword) => keyword.trim());
}

export function useCreateSection({
  organizationSlug,
  navigationGroups,
  capabilities,
}: {
  organizationSlug: string;
  navigationGroups: readonly NavigationGroup[];
  capabilities: readonly OrganizationCapability[];
}) {
  const intl = useIntl();
  const projectRoute = parseProjectRoute(usePathname());
  const projectId =
    projectRoute?.organizationSlug === organizationSlug ? projectRoute.projectId : null;

  const section = useMemo<CommandMenuSection>(() => {
    const keywords = splitKeywords(intl.formatMessage(messages.createKeywords));
    const create = (id: string, label: MessageDescriptor, href: string): CommandMenuCommand => ({
      id: `create.${id}`,
      label: intl.formatMessage(label),
      icon: PlusIcon,
      keywords,
      href,
    });
    const hasPage = (page: string) =>
      Boolean(findNavigationPage(navigationGroups, organizationSlug, page));
    return {
      id: "create",
      label: intl.formatMessage(messages.create),
      commands: [
        ...(projectId && capabilities.includes("jobs:write")
          ? [
              create(
                "job",
                messages.newJob,
                buildCreateHref(buildProjectPath(organizationSlug, projectId, "jobs")),
              ),
            ]
          : []),
        ...CREATE_PAGES.filter(
          ({ page, capability }) => hasPage(page) && capabilities.includes(capability),
        ).map(({ page, label }) =>
          create(page, label, buildCreateHref(buildOrganizationPath(organizationSlug, page))),
        ),
        ...(hasPage("automations") && capabilities.includes("integrations:write")
          ? [
              create(
                "automations",
                messages.newAutomation,
                buildAutomationsPath(organizationSlug, { section: "new" }),
              ),
            ]
          : []),
      ],
    };
  }, [capabilities, intl, navigationGroups, organizationSlug, projectId]);
  useCommandMenuSection(section);
}

/** Settings pages, found by typing. The first page of the menu links to Settings itself. */
export function useSettingsSection(
  organizationSlug: string,
  capabilities: readonly OrganizationCapability[],
) {
  const intl = useIntl();
  const section = useMemo<CommandMenuSection>(
    () => ({
      id: "settings",
      label: intl.formatMessage(messages.settings),
      priority: COMMAND_MENU_PRIORITY.low,
      commands: filterVisibleSettingsNavGroups(settingsNavGroups, capabilities)
        .flatMap((group) => group.items)
        .map((item) => ({
          id: `settings.${item.id}`,
          label: intl.formatMessage(settingsItemMessages[item.id]),
          icon: settingsItemIcons[item.id],
          searchOnly: true,
          href: buildSettingsItemHref(organizationSlug, item.href),
        })),
    }),
    [capabilities, intl, organizationSlug],
  );
  useCommandMenuSection(section);
}
