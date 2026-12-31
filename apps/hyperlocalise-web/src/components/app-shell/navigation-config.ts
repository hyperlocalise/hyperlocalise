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
  AutomationsIcon,
  BranchesIcon,
  ChatIcon,
  ContentEditorIcon,
  DictionariesIcon,
  GlossariesIcon,
  GuidelineIcon,
  InboxIcon,
  JobsIcon,
  MembersIcon,
  OverviewIcon,
  ProjectFilesIcon,
  ProjectsIcon,
  QaIcon,
  QueriesIcon,
  ReleasesIcon,
  ReportsIcon,
  ScreenshotsIcon,
  SettingsIcon,
  SyncIcon,
  TranslationMemoriesIcon,
  UxAuditIcon,
} from "@/components/ui/app-icons";
import type { Icon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { IntlShape } from "react-intl";

import { normalizeAppLocale } from "@/lib/app-i18n/locales";
import {
  isDomainResearchSurface,
  type DomainResearchSurface,
} from "@/lib/domains/research-prototype";
import { RELEASE_CAT_ALL_FILES_FLAG } from "@/lib/flags/release-flag-keys";
import {
  WORKSPACE_AUTOMATIONS_FLAG,
  WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
  WORKSPACE_KNOWLEDGE_FLAG,
  WORKSPACE_QUERIES_BOARD_FLAG,
  WORKSPACE_UX_AUDIT_FLAG,
} from "@/lib/flags/workos-flag-entities";
import {
  isEncodedProviderProjectId,
  isLiveProviderMemoryId,
  isLiveProviderGlossaryId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import { supportsContentEditorAllFilesProvider } from "@/lib/projects/content-editor-all-files";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  ClipboardTextIcon,
  FlagIcon,
  FlaskIcon,
  GlobeIcon,
  KeyIcon,
  ListMagnifyingGlassIcon,
  MagnifyingGlassIcon,
  PlusCircleIcon,
  TrendUpIcon,
} from "@phosphor-icons/react/ssr";

export type NavigationIcon = Icon;

export type NavigationItem = {
  label: string;
  href: string;
  icon: NavigationIcon;
  description?: string;
  badge?: string;
  /** The page's section, when it can carry a New mark (`whats-new/product-updates.ts`). */
  newPage?: string;
  /** Keys that open the page from anywhere: `"g>i"` is G, then I. */
  shortcut?: string;
  /** When true, only the exact href is active (not nested paths). */
  exact?: boolean;
  featureFlagKey?:
    | typeof WORKSPACE_AUTOMATIONS_FLAG
    | typeof WORKSPACE_DOMAIN_SEARCH_DATA_FLAG
    | typeof WORKSPACE_KNOWLEDGE_FLAG
    | typeof WORKSPACE_QUERIES_BOARD_FLAG
    | typeof WORKSPACE_UX_AUDIT_FLAG
    | typeof RELEASE_CAT_ALL_FILES_FLAG;
  /** When true, the feature flag is off and the nav item links to a teaser page. */
  preview?: boolean;
  /** When true, the item is visible but not navigable. */
  disabled?: boolean;
};

export type NavigationGroup = {
  collapsible?: boolean;
  label?: string;
  items: readonly NavigationItem[];
};

/** The workspace page's item, unless this person has only a preview of it. */
export function findNavigationPage(
  groups: readonly NavigationGroup[],
  organizationSlug: string,
  page: string,
) {
  const href = buildOrganizationPath(organizationSlug, page);
  return groups
    .flatMap((group) => group.items)
    .find((item) => item.href === href && !item.preview && !item.disabled);
}

export function buildOrganizationPath(organizationSlug: string, section: string) {
  return `/org/${organizationSlug}/${section}`;
}

export function buildProjectPath(organizationSlug: string, projectId: string, section?: string) {
  const base = `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}`;
  return section ? `${base}/${section}` : base;
}

export function buildHyperlabPath(organizationSlug: string, section?: string) {
  const base = `/org/${organizationSlug}/hyperlab`;
  return section ? `${base}/${section}` : base;
}

/** Hyperlab keys sit with the workspace's other API keys. */
export function buildHyperlabKeysPath(organizationSlug: string) {
  return `/org/${organizationSlug}/settings/api-keys?view=hyperlab`;
}

export function buildTeamPath(organizationSlug: string, teamId: string) {
  return `/org/${organizationSlug}/settings/teams/${encodeURIComponent(teamId)}`;
}

export function buildDomainPath(
  organizationSlug: string,
  linkedDomainId: string,
  surface?: DomainResearchSurface,
) {
  const base = `/org/${organizationSlug}/domains/${encodeURIComponent(linkedDomainId)}`;
  return surface && surface !== "overview" ? `${base}/${surface}` : base;
}

export function buildAutomationsPath(
  organizationSlug: string,
  options?: {
    automationId?: string;
    projectId?: string;
    section?: "new";
  },
) {
  const suffix = options?.section === "new" ? "new" : options?.automationId;
  if (options?.projectId) {
    return suffix
      ? buildProjectPath(organizationSlug, options.projectId, `automations/${suffix}`)
      : buildProjectPath(organizationSlug, options.projectId, "automations");
  }

  return suffix
    ? buildOrganizationPath(organizationSlug, `automations/${suffix}`)
    : buildOrganizationPath(organizationSlug, "automations");
}

export type NavigationAudience = {
  /** False for people who do not manage guidelines: the Guideline pages are closed to them. */
  showGuideline?: boolean;
};

export function buildGlobalNavigationGroups(
  organizationSlug: string,
  intl: IntlShape,
  options: NavigationAudience = {},
): readonly NavigationGroup[] {
  const org = (section: string) => buildOrganizationPath(organizationSlug, section);
  const guideline: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Guideline",
      id: "D6HJDahz6H",
      description: "Sidebar navigation item for workspace guideline",
    }),
    href: org("knowledge"),
    icon: GuidelineIcon,
    description: intl.formatMessage({
      defaultMessage: "Shared guidance for agents and teams",
      id: "dEzuHMWHq4",
      description: "Sidebar description for the Guideline navigation item",
    }),
    featureFlagKey: WORKSPACE_KNOWLEDGE_FLAG,
  };

  return [
    {
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "New Request",
            id: "VtO24sqmBM",
            description: "Sidebar navigation item to start a new localisation request",
          }),
          href: org("inbox/new"),
          shortcut: "c",
          exact: true,
          icon: PlusCircleIcon,
          description: intl.formatMessage({
            defaultMessage: "Ask the localisation agent to prepare work",
            id: "z45OPLD254",
            description: "Sidebar description for the New Request navigation item",
          }),
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Overview",
            id: "M1acCMedpF",
            description: "Sidebar navigation item for the workspace dashboard overview",
          }),
          href: org("dashboard"),
          shortcut: "g>o",
          icon: OverviewIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Projects",
            id: "WXz3UNteSC",
            description: "Sidebar navigation item for the projects list",
          }),
          href: org("projects"),
          shortcut: "g>p",
          icon: ProjectsIcon,
        },
      ],
    },
    {
      collapsible: false,
      label: intl.formatMessage({
        defaultMessage: "Workspace",
        id: "VMLVh0fGup",
        description: "Sidebar group label for workspace-level navigation items",
      }),
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "Inbox",
            id: "qYH/VTnW7r",
            description: "Sidebar navigation item for the workspace inbox",
          }),
          href: org("inbox"),
          shortcut: "g>i",
          icon: InboxIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "My Jobs",
            id: "7VRqQJwWUI",
            description: "Sidebar navigation item for the current user’s jobs",
          }),
          href: org("my-work"),
          shortcut: "g>j",
          icon: JobsIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Queries",
            id: "lo142sTjcF",
            description: "Sidebar navigation item for workspace Queries",
          }),
          href: org("issues"),
          shortcut: "g>q",
          icon: QueriesIcon,
          featureFlagKey: WORKSPACE_QUERIES_BOARD_FLAG,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Reports",
            id: "0wXT++q3xO",
            description: "Workspace translation reports",
          }),
          href: org("reports"),
          shortcut: "g>r",
          icon: ReportsIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "QA",
            id: "zb6LNN3XG2",
            description: "Sidebar navigation item for workspace translation QA reports",
          }),
          href: org("qa"),
          shortcut: "g>c",
          icon: QaIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "UX audit",
            id: "AZFm+vVXA5",
            description:
              "Sidebar navigation item for checking a website as visitors from several markets",
          }),
          href: org("ux-audit"),
          icon: UxAuditIcon,
          featureFlagKey: WORKSPACE_UX_AUDIT_FLAG,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Automations",
            id: "87mk4HgY5S",
            description: "Sidebar navigation item for workspace automations",
          }),
          href: org("automations"),
          shortcut: "g>a",
          icon: AutomationsIcon,
          featureFlagKey: WORKSPACE_AUTOMATIONS_FLAG,
        },
      ],
    },
    {
      collapsible: false,
      label: intl.formatMessage({
        defaultMessage: "Content Intelligence",
        id: "x4rENGJxzk",
        description: "Sidebar group label for content intelligence navigation items",
      }),
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "Glossaries",
            id: "p2ZEW4INMa",
            description: "Sidebar navigation item for glossaries",
          }),
          href: org("glossaries"),
          shortcut: "g>g",
          icon: GlossariesIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Translation Memories",
            id: "x6PqOisw0g",
            description: "Sidebar navigation item for translation memories",
          }),
          href: org("translation-memories"),
          shortcut: "g>m",
          icon: TranslationMemoriesIcon,
        },
        {
          label: intl.formatMessage({
            defaultMessage: "Dictionaries",
            id: "AHkrOWSoWW",
            description: "Sidebar navigation item for spellcheck dictionaries",
          }),
          href: org("dictionaries"),
          shortcut: "g>d",
          icon: DictionariesIcon,
        },
        ...(options.showGuideline === false ? [] : [guideline]),
      ],
    },
    {
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "Settings",
            id: "3cDDnXngWu",
            description: "Sidebar navigation item for workspace settings",
          }),
          href: org("settings"),
          shortcut: "g>s",
          icon: SettingsIcon,
        },
      ],
    },
  ] as const;
}

export function buildProjectNavigationGroups(
  organizationSlug: string,
  projectId: string,
  intl: IntlShape,
  options: NavigationAudience = {},
): readonly NavigationGroup[] {
  const project = (section: string) => buildProjectPath(organizationSlug, projectId, section);
  const providerKind = parseProviderProjectId(projectId)?.providerKind ?? null;
  const showContentEditor = supportsContentEditorAllFilesProvider(providerKind);
  // Branches, Releases, Screenshots, QA and Reports need native project data.
  const isNative = !providerKind;
  const native = (item: NavigationItem) => (isNative ? [item] : []);

  const files: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Files",
      id: "IMr6sfD/7/",
      description: "Project sidebar navigation item for project files",
    }),
    href: project("files"),
    icon: ProjectFilesIcon,
  };
  const sync: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Sync",
      id: "g4eddfffTt",
      description: "Project sidebar navigation item for what feeds the project",
    }),
    href: project("sync"),
    newPage: "sync",
    icon: SyncIcon,
  };
  const contentEditor: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Content Editor",
      id: "1XfD1U3TWk",
      description: "Project sidebar navigation item for the Content Editor",
    }),
    href: project("strings"),
    icon: ContentEditorIcon,
    featureFlagKey: RELEASE_CAT_ALL_FILES_FLAG,
  };
  const branches: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Branches",
      id: "u/XC3md7V9",
      description: "Project sidebar navigation item for native version branches",
    }),
    href: project("branches"),
    icon: BranchesIcon,
  };
  const releases: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Releases",
      id: "2+azzvwwBt",
      description:
        "Project sidebar navigation item for over-the-air distributions, experiments and release activity",
    }),
    href: project("releases"),
    icon: ReleasesIcon,
  };
  const automations: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Automations",
      id: "Weqt7PXrnL",
      description: "Project sidebar navigation item for project automations",
    }),
    href: project("automations"),
    icon: AutomationsIcon,
    featureFlagKey: WORKSPACE_AUTOMATIONS_FLAG,
  };
  const qa: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "QA",
      id: "jDgpB2Pv9x",
      description: "Project sidebar navigation item for translation QA reports",
    }),
    href: project("qa"),
    icon: QaIcon,
  };
  const screenshots: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Screenshots",
      id: "MIqkWiDFln",
      description: "Project sidebar navigation item for project screenshots",
    }),
    href: project("screenshots"),
    icon: ScreenshotsIcon,
  };
  const guideline: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Guideline",
      id: "6dq9jGfioL",
      description: "Project sidebar navigation item for project guideline",
    }),
    href: project("knowledge"),
    icon: GuidelineIcon,
    description: intl.formatMessage({
      defaultMessage: "Project guidance for agents and teams",
      id: "+RGsVNsQWz",
      description: "Sidebar description for the project Guideline navigation item",
    }),
    featureFlagKey: WORKSPACE_KNOWLEDGE_FLAG,
  };
  const jobs: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Jobs",
      id: "8HNfmSDv7C",
      description: "Project sidebar navigation item for project jobs",
    }),
    href: project("jobs"),
    icon: JobsIcon,
  };
  const queries: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Queries",
      id: "j3S46APZAg",
      description: "Project sidebar navigation item for project Queries",
    }),
    href: project("issue-sheet"),
    icon: QueriesIcon,
    featureFlagKey: WORKSPACE_QUERIES_BOARD_FLAG,
  };
  const reports: NavigationItem = {
    label: intl.formatMessage({
      defaultMessage: "Reports",
      id: "/IWIHpUnhW",
      description: "Project sidebar navigation item for the project's Reports page",
    }),
    href: project("reports"),
    icon: ReportsIcon,
  };

  const groups: NavigationGroup[] = [
    {
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "Overview",
            id: "w6stmLL+C3",
            description: "Project sidebar navigation item for the project overview",
          }),
          href: buildProjectPath(organizationSlug, projectId),
          icon: OverviewIcon,
        },
      ],
    },
    {
      collapsible: false,
      label: intl.formatMessage({
        defaultMessage: "Content Studio",
        id: "GCOyt/P/VO",
        description: "Sidebar group label for content studio navigation items",
      }),
      items: [files, ...native(sync), ...(showContentEditor ? [contentEditor] : [])],
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Delivery",
        id: "ARyrFhIF9K",
        description:
          "Project sidebar group label for branches, releases and automations that deliver translations",
      }),
      items: [...native(branches), ...native(releases), automations],
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Review",
        id: "/iuxI1vy1W",
        description: "Project sidebar group label for QA, screenshots and guideline",
      }),
      items: [
        ...native(qa),
        ...native(screenshots),
        ...(options.showGuideline === false ? [] : [guideline]),
      ],
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Management",
        id: "/REDiqG6z7",
        description: "Project sidebar group label for jobs, queries and reports",
      }),
      items: [jobs, queries, ...native(reports)],
    },
    {
      items: [
        {
          label: intl.formatMessage({
            defaultMessage: "Settings",
            id: "Ly3jSjXVvC",
            description: "Project sidebar navigation item for project settings",
          }),
          href: project("settings"),
          icon: SettingsIcon,
        },
      ],
    },
  ];

  return groups.filter((group) => group.items.length > 0);
}

export function buildProjectNavigationItems(
  organizationSlug: string,
  projectId: string,
  intl: IntlShape,
): readonly NavigationItem[] {
  return buildProjectNavigationGroups(organizationSlug, projectId, intl).flatMap(
    (group) => group.items,
  );
}

export function buildDomainNavigationItems(
  organizationSlug: string,
  linkedDomainId: string,
  intl: IntlShape,
): readonly NavigationItem[] {
  return [
    {
      label: intl.formatMessage({
        defaultMessage: "Overview",
        id: "anZA7El/dn",
        description: "Domain sidebar navigation item for domain overview",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId),
      icon: GlobeIcon,
      featureFlagKey: WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Keyword research",
        id: "nTrVg4wzwz",
        description: "Domain sidebar navigation item for keyword research",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "keywords"),
      icon: MagnifyingGlassIcon,
      featureFlagKey: WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Rank tracking",
        id: "Msc3y2PRr9",
        description: "Domain sidebar navigation item for rank tracking",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "ranks"),
      icon: TrendUpIcon,
      featureFlagKey: WORKSPACE_DOMAIN_SEARCH_DATA_FLAG,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "AI visibility",
        id: "5/dmhZm327",
        description: "Domain sidebar navigation item for AI visibility",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "brand"),
      icon: UnicornIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Prompt explorer",
        id: "qLDfc32277",
        description: "Domain sidebar navigation item for prompt explorer",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "prompts"),
      icon: ChatIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Search Console",
        id: "HOp+NlewtC",
        description: "Domain sidebar navigation item for Google Search Console",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "search-console"),
      icon: ListMagnifyingGlassIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Localisation audit",
        id: "2rdPBn+ho/",
        description: "Domain sidebar navigation item for the deep localisation audit",
      }),
      href: buildDomainPath(organizationSlug, linkedDomainId, "audit"),
      icon: ClipboardTextIcon,
    },
  ];
}

export function buildHyperlabNavigationItems(
  organizationSlug: string,
  intl: IntlShape,
): readonly NavigationItem[] {
  const hyperlab = (section?: string) => buildHyperlabPath(organizationSlug, section);

  return [
    {
      label: intl.formatMessage({
        defaultMessage: "Home",
        id: "lrOpO6sjSs",
        description: "Hyperlab sub-navigation item for the home page",
      }),
      href: hyperlab(),
      icon: OverviewIcon,
      exact: true,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Experiments",
        id: "A6hxrVxwgZ",
        description: "Hyperlab sub-navigation item for experiments",
      }),
      href: hyperlab("experiments"),
      icon: FlaskIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Audiences",
        id: "ZJI5SD947D",
        description: "Hyperlab sub-navigation item for audiences",
      }),
      href: hyperlab("audiences"),
      icon: MembersIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "Flags",
        id: "IpQ4vzh2L9",
        description: "Hyperlab sub-navigation item for flags",
      }),
      href: hyperlab("flags"),
      icon: FlagIcon,
    },
    {
      label: intl.formatMessage({
        defaultMessage: "API keys",
        id: "AyY17qkMp3",
        description: "Hyperlab sub-navigation item for API keys",
      }),
      href: hyperlab("keys"),
      icon: KeyIcon,
    },
  ];
}

export function stripAppLocalePrefix(pathname: string | null | undefined) {
  if (!pathname) {
    return "/";
  }

  const [, firstSegment, ...rest] = pathname.split("/");
  const locale = firstSegment ? normalizeAppLocale(firstSegment) : null;

  if (!locale) {
    return pathname;
  }

  return `/${rest.join("/")}`.replace(/\/+$/, "") || "/";
}

export function isOrganizationSettingsPath(pathname: string | null | undefined) {
  return /^\/org\/[^/]+\/settings(?:\/|$)/.test(stripAppLocalePrefix(pathname));
}

export function isExternalTmsRoute(pathname: string | null) {
  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/[^/]+\/(projects|glossaries|translation-memories)\/([^/]+)/,
  );
  if (!match) return false;
  const id = decodePathSegment(match[2]);
  if (match[1] === "projects") return isEncodedProviderProjectId(id);
  if (match[1] === "glossaries") return isLiveProviderGlossaryId(id);
  return isLiveProviderMemoryId(id);
}

export function parseProjectRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/([^/]+)\/projects\/([^/]+)(?:\/(.*))?$/,
  );
  if (!match) return null;

  const [, organizationSlug, projectIdSegment, remainder] = match;
  const section = remainder?.split("/").filter(Boolean)[0] ?? null;

  return {
    organizationSlug,
    projectId: decodePathSegment(projectIdSegment),
    section,
  };
}

/** Content Editor workspaces use breadcrumbs in place of the desktop project menu. */
export function parseContentEditorRoute(pathname: string | null) {
  const project = parseProjectRoute(pathname);
  if (!project) return null;

  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/[^/]+\/projects\/[^/]+\/(?:strings|files\/content-editor|jobs\/([^/]+)\/strings)\/?$/,
  );
  if (!match) return null;

  return { ...project, jobId: match[1] ? decodePathSegment(match[1]) : null };
}

export function parseTeamRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(/^\/org\/([^/]+)\/settings\/teams\/([^/]+)$/);
  if (!match) return null;

  const [, organizationSlug, teamIdSegment] = match;

  return {
    organizationSlug,
    teamId: decodePathSegment(teamIdSegment),
  };
}

export function parseDomainRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/([^/]+)\/domains\/([^/]+)(?:\/([^/]+))?\/?$/,
  );
  if (!match) return null;

  const [, organizationSlug, linkedDomainIdSegment, surfaceSegment] = match;
  const surface =
    surfaceSegment && isDomainResearchSurface(surfaceSegment) ? surfaceSegment : undefined;

  return {
    organizationSlug,
    linkedDomainId: decodePathSegment(linkedDomainIdSegment),
    ...(surface ? { surface } : {}),
  };
}

export function parseGlossaryRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/([^/]+)\/glossaries\/([^/]+)(?:\/(.*))?\/?$/,
  );
  if (!match) return null;

  const [, organizationSlug, glossaryIdSegment, remainder] = match;
  const subSegments = remainder?.split("/").filter(Boolean) ?? [];

  return {
    organizationSlug,
    glossaryId: decodePathSegment(glossaryIdSegment),
    subSection: subSegments[0] ?? null,
    subResourceId: subSegments[1] ?? null,
  };
}

export function parseGuidelineRoute(pathname: string | null) {
  if (!pathname) return null;

  const path = stripAppLocalePrefix(pathname);
  const projectMatch = path.match(
    /^\/org\/([^/]+)\/projects\/([^/]+)\/knowledge(?:\/([^/]+))?\/?$/,
  );
  if (projectMatch) {
    const [, organizationSlug, projectIdSegment, detailSegment] = projectMatch;
    return {
      organizationSlug,
      projectId: decodePathSegment(projectIdSegment),
      ...guidelineRouteDetail(detailSegment),
    };
  }

  const orgMatch = path.match(/^\/org\/([^/]+)\/knowledge(?:\/([^/]+))?\/?$/);
  if (!orgMatch) return null;

  const [, organizationSlug, detailSegment] = orgMatch;
  return {
    organizationSlug,
    projectId: undefined,
    ...guidelineRouteDetail(detailSegment),
  };
}

function guidelineRouteDetail(detailSegment: string | undefined) {
  if (!detailSegment) {
    return { documentId: null as string | null, page: "list" as const };
  }
  if (detailSegment === "upload") {
    return { documentId: null as string | null, page: "upload" as const };
  }
  return { documentId: decodePathSegment(detailSegment), page: "document" as const };
}

export function parseTranslationMemoryRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(
    /^\/org\/([^/]+)\/translation-memories\/([^/]+)(?:\/(.*))?\/?$/,
  );
  if (!match) return null;

  const [, organizationSlug, memoryIdSegment, remainder] = match;
  const subSegments = remainder?.split("/").filter(Boolean) ?? [];

  return {
    organizationSlug,
    memoryId: decodePathSegment(memoryIdSegment),
    subSection: subSegments[0] ?? null,
    subResourceId: subSegments[1] ?? null,
  };
}

export function parseHyperlabRoute(pathname: string | null) {
  if (!pathname) return null;

  const match = stripAppLocalePrefix(pathname).match(/^\/org\/([^/]+)\/hyperlab(?:\/(.*))?$/);
  if (!match) return null;

  const [, organizationSlug, remainder] = match;
  const section = remainder?.split("/").filter(Boolean)[0] ?? null;

  return {
    organizationSlug,
    section,
  };
}

function decodePathSegment(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isInboxNewRequestPath(pathname: string | null | undefined, inboxHref?: string) {
  const normalizedPathname = stripAppLocalePrefix(pathname ?? "");
  if (inboxHref) {
    const inboxNewHref = `${inboxHref.replace(/\/+$/, "")}/new`;
    return normalizedPathname === inboxNewHref || normalizedPathname.startsWith(`${inboxNewHref}/`);
  }

  return /\/org\/[^/]+\/inbox\/new\/?$/.test(normalizedPathname);
}

export function isNavigationItemActive(
  pathname: string | null | undefined,
  href: string,
  options?: {
    exact?: boolean;
    projectId?: string;
    linkedDomainId?: string;
    organizationSlug?: string;
  },
) {
  if (!pathname) {
    return false;
  }

  const normalizedPathname = stripAppLocalePrefix(pathname);
  const itemPathname = href.split("#", 1)[0].split("?", 1)[0];

  if (options?.exact) {
    return normalizedPathname === itemPathname;
  }

  if (options?.organizationSlug) {
    if (options.projectId) {
      const overviewHref = buildProjectPath(options.organizationSlug, options.projectId);
      if (itemPathname === overviewHref) {
        return normalizedPathname === overviewHref;
      }
    }

    if (options.linkedDomainId) {
      const overviewHref = buildDomainPath(options.organizationSlug, options.linkedDomainId);
      if (itemPathname === overviewHref) {
        return normalizedPathname === overviewHref;
      }
    }
  }

  if (normalizedPathname === itemPathname) {
    return true;
  }

  // New Request lives under /inbox/new; keep the Inbox item inactive there.
  if (itemPathname.endsWith("/inbox") && isInboxNewRequestPath(normalizedPathname, itemPathname)) {
    return false;
  }

  if (normalizedPathname.startsWith(`${itemPathname}/`)) {
    return true;
  }

  if (
    itemPathname.endsWith("/my-work") &&
    normalizedPathname.startsWith(itemPathname.replace("my-work", "my-jobs"))
  ) {
    return true;
  }

  return false;
}
