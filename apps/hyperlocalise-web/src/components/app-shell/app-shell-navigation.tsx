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
import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CaretDownIcon, ArrowLeftIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { createHoverCardController, HoverCard, HoverCardContent } from "@/components/ui/hover-card";
import { HoverPreview } from "@/components/ui/hover-preview";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { Skeleton } from "@/components/ui/skeleton";
import {
  createInboxNotificationsApi,
  notificationsUnreadCountQueryKey,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-notifications-api";
import { useProjectPageQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-page-shell";

import { appShellNavigationMessages } from "./app-shell-navigation.messages";
import { OrgNavLink } from "./org-nav-link";
import {
  annotateNavigationByWorkspaceFlags,
  annotateNavigationItemsWithWorkspaceFlags,
  groupPreviewNavigationGroups,
} from "@/lib/flags/workspace-flag-navigation";
import { cn } from "@/lib/primitives/cn";
import { announcingUpdatesMessages } from "@/packages/workspace/announcing-updates/announcing-updates.messages";

import { useNewPages } from "./whats-new/use-whats-new";
import { formatNavigationCount } from "./navigation-count-badge";

import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";
import { summarizeQaAttention } from "@/packages/qa/following-scans/qa-attention";

import {
  buildDomainNavigationItems,
  buildHyperlabNavigationItems,
  buildOrganizationPath,
  buildProjectPath,
  buildProjectNavigationGroups,
  isNavigationItemActive,
  parseDomainRoute,
  parseHyperlabRoute,
  parseProjectRoute,
  type NavigationGroup,
  type NavigationItem,
} from "./navigation-config";
import { useNavigationPreviews, type NavigationPreviewPage } from "./navigation-previews";
import { useOptionalAppShellSession } from "./store/app-shell-session-context";
import { useAppShellStore } from "./store/app-shell-store-context";
import { createElement } from "react";

/**
 * Which navigation to draw. `all` draws the page's own navigation, falling back to the
 * workspace's (the mobile sheet). `global` always draws the workspace's (the rail), and
 * `scoped` draws only a project, domain or Hyperlab navigation, or nothing.
 */
export type AppShellNavigationScope = "all" | "global" | "scoped";

type AppShellNavigationProps = {
  organizationSlug: string;
  scope?: AppShellNavigationScope;
};

/** Whether the current page has a project, domain or Hyperlab navigation of its own. */
export function useHasScopedNavigation(organizationSlug: string) {
  const store = useAppShellStore();
  const pathname = usePathname();
  const customState = store.navigation.mode === "custom" ? store.navigation.customState : null;

  if (customState) {
    return Boolean(customState.domainContext || customState.projectContext);
  }

  return (
    parseDomainRoute(pathname)?.organizationSlug === organizationSlug ||
    parseProjectRoute(pathname)?.organizationSlug === organizationSlug ||
    parseHyperlabRoute(pathname)?.organizationSlug === organizationSlug
  );
}

export const AppShellNavigation = observer(function AppShellNavigation({
  organizationSlug,
  scope = "all",
}: AppShellNavigationProps) {
  const store = useAppShellStore();
  const pathname = usePathname();
  const projectRoute = parseProjectRoute(pathname);
  const domainRoute = parseDomainRoute(pathname);
  const hyperlabRoute = parseHyperlabRoute(pathname);

  if (scope === "global") {
    const customState = store.navigation.mode === "custom" ? store.navigation.customState : null;
    const groups =
      customState && !customState.domainContext && !customState.projectContext
        ? customState.groups
        : store.navigation.defaultNavigationGroups;
    return (
      <GlobalNavigation organizationSlug={organizationSlug} groups={groups} pathname={pathname} />
    );
  }

  if (store.navigation.mode === "custom" && store.navigation.customState) {
    const customState = store.navigation.customState;

    if (customState.domainContext) {
      return (
        <DomainNavigation
          organizationSlug={customState.domainContext.organizationSlug}
          linkedDomainId={customState.domainContext.linkedDomainId}
          pathname={pathname}
          domainName={customState.domainContext.domainName}
          items={customState.groups.flatMap((group) => group.items)}
        />
      );
    }

    if (customState.projectContext) {
      return (
        <ProjectNavigation
          organizationSlug={customState.projectContext.organizationSlug}
          projectId={customState.projectContext.projectId}
          pathname={pathname}
          projectName={customState.projectContext.projectName}
          groups={customState.groups}
        />
      );
    }

    if (scope === "scoped") {
      return null;
    }

    return (
      <GlobalNavigation
        organizationSlug={organizationSlug}
        groups={customState.groups}
        pathname={pathname}
      />
    );
  }

  if (domainRoute?.organizationSlug === organizationSlug) {
    return (
      <DomainNavigation
        organizationSlug={organizationSlug}
        linkedDomainId={domainRoute.linkedDomainId}
        pathname={pathname}
      />
    );
  }

  if (projectRoute?.organizationSlug === organizationSlug) {
    return (
      <ProjectNavigation
        organizationSlug={organizationSlug}
        projectId={projectRoute.projectId}
        pathname={pathname}
      />
    );
  }

  if (hyperlabRoute?.organizationSlug === organizationSlug) {
    return <HyperlabNavigation organizationSlug={organizationSlug} pathname={pathname} />;
  }

  if (scope === "scoped") {
    return null;
  }

  return (
    <GlobalNavigation
      organizationSlug={organizationSlug}
      groups={store.navigation.defaultNavigationGroups}
      pathname={pathname}
    />
  );
});

type RailPreview = { item: NavigationItem; content: ReactNode };
type RailPreviewController = ReturnType<typeof createHoverCardController<RailPreview>>;

/** Long enough that a pointer on its way to the page doesn't open one. */
const PREVIEW_OPEN_DELAY_MS = 300;
const PREVIEW_CLOSE_DELAY_MS = 150;

/** One card for the whole rail, so it follows the pointer from icon to icon. */
function RailPreviewCard({
  controller,
  pathname,
}: {
  controller: RailPreviewController;
  pathname: string;
}) {
  const { isMobile, state } = useSidebar();
  // Following a link in the card leaves the pointer on it, which would keep it open.
  useEffect(() => {
    controller.close();
  }, [controller, pathname]);

  return (
    <HoverCard
      controller={controller}
      disabled={isMobile || state !== "collapsed"}
      openDelay={PREVIEW_OPEN_DELAY_MS}
      closeDelay={PREVIEW_CLOSE_DELAY_MS}
    >
      <HoverCardContent<RailPreview>
        side="inline-end"
        align="start"
        alignOffset={0}
        sideOffset={8}
        width="lg"
        padding="1u"
      >
        {({ payload }) =>
          payload ? (
            <HoverPreview
              title={payload.item.label}
              shortcut={payload.item.shortcut ? <Shortcut keys={payload.item.shortcut} /> : null}
            >
              {payload.content}
            </HoverPreview>
          ) : null
        }
      </HoverCardContent>
    </HoverCard>
  );
}

function GlobalNavigation({
  organizationSlug,
  groups,
  pathname,
}: {
  organizationSlug: string;
  groups: readonly NavigationGroup[];
  pathname: string;
}) {
  const intl = useIntl();
  const grouped = groupPreviewNavigationGroups(
    groups,
    intl.formatMessage(appShellNavigationMessages.trySection),
  );

  const [previewController] = useState(() => createHoverCardController<RailPreview>());

  return (
    <Rows spacing="1.5u">
      {grouped.map((group, groupIndex) => {
        const content = (
          <NavigationGroupItems
            group={group}
            pathname={pathname}
            organizationSlug={organizationSlug}
            previewController={previewController}
          />
        );

        return (
          <NavigationGroupSection
            key={group.label ?? `promoted-${groupIndex}`}
            label={group.label}
            collapsible={group.collapsible}
            offset={groupIndex > 0}
          >
            {content}
          </NavigationGroupSection>
        );
      })}
      <RailPreviewCard controller={previewController} pathname={pathname} />
    </Rows>
  );
}

function ProjectNavigation({
  organizationSlug,
  projectId,
  pathname,
  projectName,
  items,
  groups,
}: {
  organizationSlug: string;
  projectId: string;
  pathname: string;
  projectName?: string;
  items?: readonly NavigationItem[];
  groups?: readonly NavigationGroup[];
}) {
  const intl = useIntl();
  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: !projectName && !items && !groups,
  });

  const store = useAppShellStore();
  const session = useOptionalAppShellSession();
  const rawGroups =
    groups ??
    (items
      ? [{ items }]
      : buildProjectNavigationGroups(organizationSlug, projectId, intl, {
          showGuideline: session?.canManageGuidelines === true,
        }));
  const resolvedGroups = annotateNavigationByWorkspaceFlags(rawGroups, store.workspaceFeatureFlags);
  const tryLabel = intl.formatMessage(appShellNavigationMessages.trySection);
  const grouped = groupPreviewNavigationGroups(resolvedGroups, tryLabel);
  const resolvedProjectName =
    projectName ??
    projectQuery.data?.name ??
    intl.formatMessage(appShellNavigationMessages.projectFallbackName);
  const projectsHref = buildOrganizationPath(organizationSlug, "projects");
  const allProjectsLabel = intl.formatMessage(appShellNavigationMessages.allProjects);

  return (
    <Rows spacing="1.5u">
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<OrgNavLink href={projectsHref} />}
                tooltip={allProjectsLabel}
              >
                <ArrowLeftIcon className="rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  <FormattedMessage {...appShellNavigationMessages.allProjects} />
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>
          <FormattedMessage {...appShellNavigationMessages.projectSection} />
        </SidebarGroupLabel>
        <div className="px-3 pb-1 group-data-[collapsible=icon]:hidden">
          {!projectName && projectQuery.isLoading ? (
            <Skeleton height={5} width="4/5" />
          ) : (
            <Text lineClamp={1} size="small" weight="semibold" tone="content">
              {resolvedProjectName}
            </Text>
          )}
        </div>
      </SidebarGroup>

      {grouped.map((group, groupIndex) => {
        const content = (
          <NavigationGroupItems
            group={group}
            pathname={pathname}
            organizationSlug={organizationSlug}
            projectId={projectId}
          />
        );

        return (
          <NavigationGroupSection
            key={group.label ?? `project-group-${groupIndex}`}
            label={group.label}
            collapsible={group.collapsible}
            offset={groupIndex > 0}
          >
            {content}
          </NavigationGroupSection>
        );
      })}
    </Rows>
  );
}

function DomainNavigation({
  organizationSlug,
  linkedDomainId,
  pathname,
  domainName,
  items,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  pathname: string;
  domainName?: string;
  items?: readonly NavigationItem[];
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const searchParams = useSearchParams();
  const domainQuery = useQuery({
    queryKey: ["linked-domain", organizationSlug, linkedDomainId],
    enabled: !domainName && !items && isLiveDomainResearchId(linkedDomainId),
    queryFn: async () => {
      const body = await goSvcClient.domains.getLinkedDomain(organizationSlug, linkedDomainId);
      return body.linkedDomain;
    },
  });

  const store = useAppShellStore();
  const resolvedItems = annotateNavigationItemsWithWorkspaceFlags(
    items ?? buildDomainNavigationItems(organizationSlug, linkedDomainId, intl),
    store.workspaceFeatureFlags,
  );
  const resolvedDomainName =
    domainName ??
    domainQuery.data?.domainKey ??
    intl.formatMessage(appShellNavigationMessages.domainFallbackName);
  const itemSearch = searchParams.toString();

  return (
    <ResourceScopedNavigation
      backHref={buildOrganizationPath(organizationSlug, "domains")}
      backLabel={intl.formatMessage(appShellNavigationMessages.allDomains)}
      sectionLabel={intl.formatMessage(appShellNavigationMessages.domainSection)}
      resourceName={resolvedDomainName}
      isNameLoading={!domainName && domainQuery.isLoading}
      items={resolvedItems}
      pathname={pathname}
      organizationSlug={organizationSlug}
      linkedDomainId={linkedDomainId}
      itemSearch={itemSearch}
    />
  );
}

function ResourceScopedNavigation({
  backHref,
  backLabel,
  sectionLabel,
  resourceName,
  isNameLoading,
  items,
  pathname,
  organizationSlug,
  projectId,
  linkedDomainId,
  itemSearch,
}: {
  backHref: string;
  backLabel: string;
  sectionLabel: string;
  resourceName: string;
  isNameLoading: boolean;
  items: readonly NavigationItem[];
  pathname: string;
  organizationSlug: string;
  projectId?: string;
  linkedDomainId?: string;
  itemSearch?: string;
}) {
  const intl = useIntl();
  const tryLabel = intl.formatMessage(appShellNavigationMessages.trySection);
  const grouped = groupPreviewNavigationGroups([{ items }], tryLabel);
  const tryGroup = grouped.find((group) => group.label === tryLabel);
  const scopedItems = grouped.find((group) => group.label !== tryLabel)?.items ?? [];

  return (
    <Rows spacing="1.5u">
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<OrgNavLink href={backHref} />} tooltip={backLabel}>
                <ArrowLeftIcon className="rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  {backLabel}
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>{sectionLabel}</SidebarGroupLabel>
        <div className="px-3 pb-2 group-data-[collapsible=icon]:hidden">
          {isNameLoading ? (
            <Skeleton height={5} width="4/5" />
          ) : (
            <Text lineClamp={1} size="small" weight="semibold" tone="content">
              {resourceName}
            </Text>
          )}
        </div>
        <NavigationGroupItems
          group={{ items: scopedItems }}
          pathname={pathname}
          organizationSlug={organizationSlug}
          projectId={projectId}
          linkedDomainId={linkedDomainId}
          itemSearch={itemSearch}
        />
      </SidebarGroup>

      {tryGroup ? (
        <LabeledNavigationSection label={tryLabel} offset>
          <NavigationGroupItems
            group={tryGroup}
            pathname={pathname}
            organizationSlug={organizationSlug}
            projectId={projectId}
            linkedDomainId={linkedDomainId}
            itemSearch={itemSearch}
          />
        </LabeledNavigationSection>
      ) : null}
    </Rows>
  );
}

function HyperlabNavigation({
  organizationSlug,
  pathname,
}: {
  organizationSlug: string;
  pathname: string;
}) {
  const intl = useIntl();
  const items = buildHyperlabNavigationItems(organizationSlug, intl);
  const workspaceHref = buildOrganizationPath(organizationSlug, "dashboard");
  const workspaceLabel = intl.formatMessage(appShellNavigationMessages.workspace);

  return (
    <Rows spacing="1.5u">
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<OrgNavLink href={workspaceHref} />}
                tooltip={workspaceLabel}
              >
                <ArrowLeftIcon className="rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  <FormattedMessage {...appShellNavigationMessages.workspace} />
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>
          <FormattedMessage {...appShellNavigationMessages.hyperlabSection} />
        </SidebarGroupLabel>
        <NavigationGroupItems
          group={{ items }}
          pathname={pathname}
          organizationSlug={organizationSlug}
        />
      </SidebarGroup>
    </Rows>
  );
}

/**
 * One navigation group: unlabeled groups render bare, `collapsible: false` groups keep a static
 * label, and the rest get a collapsible section.
 */
function NavigationGroupSection({
  label,
  collapsible,
  offset,
  children,
}: {
  label?: string;
  collapsible?: boolean;
  offset: boolean;
  children: ReactNode;
}) {
  if (!label) {
    return <SidebarGroup>{children}</SidebarGroup>;
  }
  if (collapsible === false) {
    return (
      <Box paddingTop={offset ? "1u" : undefined}>
        <SidebarGroup>
          <SidebarGroupLabel>
            <Text tagName="span" lineClamp={1} size="inherit">
              {label}
            </Text>
          </SidebarGroupLabel>
          {children}
        </SidebarGroup>
      </Box>
    );
  }
  return (
    <LabeledNavigationSection label={label} offset={offset}>
      {children}
    </LabeledNavigationSection>
  );
}

function LabeledNavigationSection({
  label,
  offset = false,
  children,
}: {
  label: string;
  offset?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen>
      <Box paddingTop={offset ? "1u" : undefined}>
        <SidebarGroup>
          <CollapsibleTrigger render={<SidebarGroupLabel render={<button type="button" />} />}>
            <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
              {label}
            </Text>
            <CaretDownIcon className="size-3.5 shrink-0 transition-transform group-aria-expanded/group-label:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent hiddenUntilFound>{children}</CollapsibleContent>
        </SidebarGroup>
      </Box>
    </Collapsible>
  );
}

function NavigationGroupItems({
  group,
  pathname,
  organizationSlug,
  projectId,
  linkedDomainId,
  itemSearch,
  previewController,
}: {
  group: { items: readonly NavigationItem[] };
  pathname: string;
  organizationSlug: string;
  projectId?: string;
  linkedDomainId?: string;
  itemSearch?: string;
  /** Opens the card with what is waiting on a page, for the pages that have a preview. */
  previewController?: RailPreviewController;
}) {
  const intl = useIntl();
  const newPages = useNewPages();
  const previews = useNavigationPreviews();
  const { client: goSvcClient } = useGoSvcClient();
  const inboxNotificationsApi = createInboxNotificationsApi(goSvcClient.inbox);
  const inboxHref = buildOrganizationPath(organizationSlug, "inbox");
  const unreadCountQuery = useQuery({
    queryKey: notificationsUnreadCountQueryKey(organizationSlug),
    queryFn: () => inboxNotificationsApi.unreadCount(organizationSlug),
    enabled: Boolean(organizationSlug),
    refetchInterval: 45_000,
  });
  const unreadCount = unreadCountQuery.data ?? 0;
  const unreadLabel =
    unreadCount > 0
      ? intl.formatMessage(appShellNavigationMessages.unreadBadge, { count: unreadCount })
      : null;
  const qaHref = buildOrganizationPath(organizationSlug, "qa");
  const projectQaHref = projectId ? buildProjectPath(organizationSlug, projectId, "qa") : null;
  const qaReportsQuery = useWorkspaceQaReports(organizationSlug, {
    enabled: group.items.some((item) => item.href === qaHref || item.href === projectQaHref),
  });
  const qaReports = qaReportsQuery.data?.reports;

  return (
    <SidebarGroupContent>
      <SidebarMenu>
        {group.items.map((item) => {
          const isActive = isNavigationItemActive(pathname, item.href, {
            exact: item.exact,
            projectId,
            linkedDomainId,
            organizationSlug,
          });
          const isInboxItem = item.href === inboxHref;
          const previewBadgeLabel = item.preview
            ? intl.formatMessage(appShellNavigationMessages.previewBadge)
            : null;
          const qaErrors =
            item.href === qaHref
              ? summarizeQaAttention(qaReports).errors
              : item.href === projectQaHref
                ? summarizeQaAttention(qaReports, projectId).errors
                : 0;
          const qaErrorsLabel =
            qaErrors > 0
              ? intl.formatMessage(appShellNavigationMessages.qaErrorsBadge, { count: qaErrors })
              : null;
          // The bell counts unread notifications, so the Inbox only gets a dot.
          const dotLabel = isInboxItem ? unreadLabel : null;
          const liveLabel = dotLabel ?? qaErrorsLabel;
          const isNew = Boolean(item.newPage && newPages.has(item.newPage) && !isActive);
          const newLabel = isNew ? intl.formatMessage(announcingUpdatesMessages.newFeature) : null;
          const badge = liveLabel ?? previewBadgeLabel ?? newLabel ?? item.badge;
          const tooltipLabel = badge
            ? intl.formatMessage(appShellNavigationMessages.badgeSeparator, {
                label: item.label,
                badge,
              })
            : item.label;
          const tooltip = item.shortcut
            ? {
                children: (
                  <>
                    {tooltipLabel}
                    <Shortcut keys={item.shortcut} />
                  </>
                ),
              }
            : tooltipLabel;
          const page = item.href.slice(buildOrganizationPath(organizationSlug, "").length);
          const previewContent =
            previewController && !item.preview && !item.disabled
              ? previews[page as NavigationPreviewPage]
              : null;
          const href = itemSearch ? `${item.href}?${itemSearch}` : item.href;

          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                render={item.disabled ? undefined : <OrgNavLink href={href} />}
                isActive={!item.disabled && isActive}
                disabled={item.disabled}
                tooltip={tooltip}
                preview={
                  previewContent
                    ? { controller: previewController, payload: { item, content: previewContent } }
                    : undefined
                }
              >
                {createElement(item.icon, {
                  weight: !item.disabled && isActive ? "fill" : "regular",
                })}
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {item.label}
                </Text>
                {badge && !liveLabel ? (
                  <span
                    className={cn(
                      "ms-auto inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-2xs leading-none font-medium tracking-normal group-data-[collapsible=icon]:hidden",
                      isNew
                        ? "border-transparent bg-primary-muted text-primary"
                        : "border-sidebar-border bg-sidebar text-muted-foreground",
                    )}
                  >
                    {badge}
                  </span>
                ) : null}
              </SidebarMenuButton>
              {liveLabel ? (
                <SidebarMenuBadge appearance={dotLabel ? "dot" : "count"}>
                  {dotLabel ? null : (
                    <Text tagName="span" size="inherit" aria-hidden>
                      {formatNavigationCount(qaErrors)}
                    </Text>
                  )}
                  <VisuallyHidden>{liveLabel}</VisuallyHidden>
                </SidebarMenuBadge>
              ) : null}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroupContent>
  );
}
