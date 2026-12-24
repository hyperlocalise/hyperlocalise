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
import { cn } from "@/lib/primitives/cn";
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
import { formatInboxUnreadBadgeLabel, inboxUnreadBadgeClassName } from "./inbox-unread-badge";

import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { summarizeQaAttention, useWorkspaceQaReports } from "@/lib/qa/use-workspace-qa-reports";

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
    (parseHyperlabRoute(pathname)?.organizationSlug === organizationSlug &&
      store.workspaceFeatureFlags.hyperlab)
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

  if (
    hyperlabRoute?.organizationSlug === organizationSlug &&
    store.workspaceFeatureFlags.hyperlab
  ) {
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
      <SidebarGroup className="p-0">
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<OrgNavLink href={projectsHref} />}
                tooltip={allProjectsLabel}
                className="h-8 rounded-md px-2.5 text-sm font-medium text-subtle-foreground hover:text-sidebar-foreground group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center"
              >
                <ArrowLeftIcon className="size-4 rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  <FormattedMessage {...appShellNavigationMessages.allProjects} />
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup className="gap-1 p-0">
        <SidebarGroupLabel className="h-auto px-3 py-1 text-xs font-medium tracking-wider text-subtle-foreground uppercase group-data-[collapsible=icon]:hidden">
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
      <SidebarGroup className="p-0">
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<OrgNavLink href={backHref} />}
                tooltip={backLabel}
                className="h-8 rounded-md px-2.5 text-sm font-medium text-subtle-foreground hover:text-sidebar-foreground group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center"
              >
                <ArrowLeftIcon className="size-4 rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  {backLabel}
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup className="gap-1 p-0">
        <SidebarGroupLabel className="h-auto px-3 py-1 text-xs font-medium tracking-wider text-subtle-foreground uppercase group-data-[collapsible=icon]:hidden">
          {sectionLabel}
        </SidebarGroupLabel>
        <div className="px-3 pb-1 group-data-[collapsible=icon]:hidden">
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
      <SidebarGroup className="p-0">
        <SidebarGroupContent>
          <SidebarMenu className="gap-1">
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<OrgNavLink href={workspaceHref} />}
                tooltip={workspaceLabel}
                className="h-8 rounded-md px-2.5 text-sm font-medium text-subtle-foreground hover:text-sidebar-foreground group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center"
              >
                <ArrowLeftIcon className="size-4 rtl:rotate-180" />
                <Text tagName="span" size="inherit">
                  <FormattedMessage {...appShellNavigationMessages.workspace} />
                </Text>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarGroup className="gap-1 p-0">
        <SidebarGroupLabel className="h-auto px-3 py-1 text-xs font-medium tracking-wider text-subtle-foreground uppercase group-data-[collapsible=icon]:hidden">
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
    return <SidebarGroup className="p-0">{children}</SidebarGroup>;
  }
  if (collapsible === false) {
    return (
      <SidebarGroup className={cn("p-0", offset && "mt-2")}>
        <SidebarGroupLabel className="h-7 text-xs tracking-wider text-subtle-foreground uppercase group-data-[collapsible=icon]:hidden">
          <Text tagName="span" lineClamp={1} size="inherit">
            {label}
          </Text>
        </SidebarGroupLabel>
        {children}
      </SidebarGroup>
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
      <SidebarGroup className={cn("p-0", offset && "mt-2")}>
        <CollapsibleTrigger
          render={
            <SidebarGroupLabel
              render={<button type="button" />}
              className="group h-7 w-full gap-2 text-start tracking-wider text-subtle-foreground uppercase hover:text-sidebar-foreground focus-visible:text-sidebar-foreground"
            />
          }
        >
          <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
            {label}
          </Text>
          <CaretDownIcon className="size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent hiddenUntilFound>{children}</CollapsibleContent>
      </SidebarGroup>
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
  const unreadBadgeLabel = formatInboxUnreadBadgeLabel(unreadCount);
  const qaHref = buildOrganizationPath(organizationSlug, "qa");
  const projectQaHref = projectId ? buildProjectPath(organizationSlug, projectId, "qa") : null;
  const qaReportsQuery = useWorkspaceQaReports(organizationSlug, {
    enabled: group.items.some((item) => item.href === qaHref || item.href === projectQaHref),
  });
  const qaReports = qaReportsQuery.data?.reports;

  return (
    <SidebarGroupContent>
      <SidebarMenu className="gap-1">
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
          const dynamicBadge = isInboxItem
            ? unreadBadgeLabel
            : formatInboxUnreadBadgeLabel(qaErrors);
          const badge = qaErrorsLabel ?? dynamicBadge ?? previewBadgeLabel ?? item.badge;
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
                className={cn(
                  navigationButtonClass(!item.disabled && isActive),
                  dynamicBadge && "pe-7",
                )}
              >
                {createElement(item.icon, {
                  className: cn(
                    "size-4 group-data-[collapsible=icon]:size-5",
                    !item.disabled && isActive && "text-primary",
                  ),
                  weight: !item.disabled && isActive ? "fill" : "regular",
                })}
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {item.label}
                </Text>
                {badge && !dynamicBadge ? (
                  <span className="ms-auto inline-flex shrink-0 items-center rounded-full border border-sidebar-border bg-sidebar px-1.5 py-0.5 text-2xs leading-none font-medium tracking-normal text-muted-foreground group-data-[collapsible=icon]:hidden">
                    {badge}
                  </span>
                ) : null}
              </SidebarMenuButton>
              {dynamicBadge ? (
                <SidebarMenuBadge
                  className={cn(
                    inboxUnreadBadgeClassName,
                    "group-data-[collapsible=icon]:-end-1 group-data-[collapsible=icon]:top-0! group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:px-0.5",
                  )}
                >
                  {qaErrorsLabel ? (
                    <>
                      <Text tagName="span" size="inherit" aria-hidden>
                        {dynamicBadge}
                      </Text>
                      <VisuallyHidden>{qaErrorsLabel}</VisuallyHidden>
                    </>
                  ) : (
                    dynamicBadge
                  )}
                </SidebarMenuBadge>
              ) : null}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroupContent>
  );
}

function navigationButtonClass(isActive: boolean) {
  return cn(
    "h-8 rounded-md px-2.5 text-sm font-medium text-sidebar-muted-foreground hover:text-sidebar-foreground",
    // The collapsed rail draws each item as a 36px square with a 20px icon.
    "group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:rounded-lg group-data-[collapsible=icon]:text-subtle-foreground",
    isActive &&
      "bg-secondary font-semibold text-sidebar-foreground group-data-[collapsible=icon]:bg-primary-muted group-data-[collapsible=icon]:text-foreground",
  );
}
