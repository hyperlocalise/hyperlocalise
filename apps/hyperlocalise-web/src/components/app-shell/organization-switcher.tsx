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
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  BuildingsIcon,
  CaretUpDownIcon,
  CheckIcon,
  GearIcon,
  PlusIcon,
  UserPlusIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/typography";
import { SidebarMenu, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { buildOrganizationSwitchHref } from "@/components/team-switcher";
import { cn } from "@/lib/primitives/cn";

import { buildOrganizationPath } from "./navigation-config";
import { organizationSwitcherMessages } from "./organization-switcher.messages";

type OrganizationOption = {
  name: string;
  slug?: string | null;
};

export function OrganizationSwitcher({
  activeOrganization,
  organizations,
  showMembersLink = false,
  canInviteMembers = false,
  variant = "sidebar",
}: {
  activeOrganization: OrganizationOption;
  organizations: OrganizationOption[];
  showMembersLink?: boolean;
  canInviteMembers?: boolean;
  /** `header` draws only the workspace mark, for the app header's rail-wide slot. */
  variant?: "sidebar" | "header";
}) {
  const intl = useIntl();
  const pathname = usePathname();
  const { isMobile, state, setOpenMobile } = useSidebar();
  const activeSlug = activeOrganization.slug ?? "";
  const switchableOrganizations = organizations.filter(
    (organization): organization is { name: string; slug: string } => Boolean(organization.slug),
  );
  const isHeader = variant === "header";
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarMenu className={cn(isHeader && "w-auto")}>
      <SidebarMenuItem>
        <DropdownMenu>
          <Tooltip disabled={isHeader ? isMobile : state !== "collapsed" || isMobile}>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size={isHeader ? "icon" : "lg"}
                      align={isHeader ? "center" : "start"}
                      className={cn(
                        "font-normal text-sidebar-foreground transition-[width,height,padding] motion-reduce:transition-none hover:bg-sidebar-accent data-open:bg-sidebar-accent",
                        !isHeader &&
                          "h-10 w-full gap-2 px-1.5 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!",
                      )}
                    />
                  }
                >
                  <VisuallyHidden>
                    <FormattedMessage
                      {...organizationSwitcherMessages.openMenu}
                      values={{ name: activeOrganization.name }}
                    />
                  </VisuallyHidden>
                  <OrganizationAvatar
                    name={activeOrganization.name}
                    size={isHeader ? "mark" : "md"}
                  />
                  {isHeader ? null : (
                    <>
                      <span
                        aria-hidden
                        className="min-w-0 flex-1 truncate font-semibold group-data-[collapsible=icon]:hidden"
                      >
                        {activeOrganization.name}
                      </span>
                      <CaretUpDownIcon
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
                      />
                    </>
                  )}
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent
              side={isHeader ? "bottom" : "right"}
              align={isHeader ? "start" : "center"}
            >
              {activeOrganization.name}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent
            minWidth="sm"
            side={isHeader || isMobile || state === "expanded" ? "bottom" : "right"}
            align="start"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <FormattedMessage {...organizationSwitcherMessages.switchWorkspace} />
              </DropdownMenuLabel>
              {switchableOrganizations.map((organization) => {
                const isActive = organization.slug === activeSlug;

                return (
                  <DropdownMenuItem
                    key={organization.slug}
                    onClick={closeMobileSidebar}
                    render={
                      <Link
                        href={buildOrganizationSwitchHref(organization.slug, pathname, activeSlug)}
                        aria-current={isActive ? "true" : undefined}
                      />
                    }
                  >
                    <OrganizationAvatar name={organization.name} size="sm" />
                    <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                      {organization.name}
                    </Text>
                    {isActive ? (
                      <CheckIcon
                        className="size-4 text-foreground"
                        aria-label={intl.formatMessage(
                          organizationSwitcherMessages.currentWorkspace,
                        )}
                      />
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
            {activeSlug ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    onClick={closeMobileSidebar}
                    render={<Link href={buildOrganizationPath(activeSlug, "settings")} />}
                  >
                    <GearIcon className="size-4" />
                    <FormattedMessage {...organizationSwitcherMessages.workspaceSettings} />
                  </DropdownMenuItem>
                  {showMembersLink || canInviteMembers ? (
                    <DropdownMenuItem
                      onClick={closeMobileSidebar}
                      render={<Link href={buildOrganizationPath(activeSlug, "settings/members")} />}
                    >
                      {canInviteMembers ? (
                        <>
                          <UserPlusIcon className="size-4" />
                          <FormattedMessage {...organizationSwitcherMessages.inviteMembers} />
                        </>
                      ) : (
                        <>
                          <UsersThreeIcon className="size-4" />
                          <FormattedMessage {...organizationSwitcherMessages.members} />
                        </>
                      )}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={closeMobileSidebar}
              render={
                <Link
                  href={
                    activeSlug
                      ? `/auth/new-workspace?from=${encodeURIComponent(activeSlug)}`
                      : "/auth/new-workspace"
                  }
                />
              }
            >
              <PlusIcon className="size-4" />
              <FormattedMessage {...organizationSwitcherMessages.createWorkspace} />
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={closeMobileSidebar}
              render={<Link href="/auth/select-organization" />}
            >
              <BuildingsIcon className="size-4" />
              <FormattedMessage {...organizationSwitcherMessages.viewAllWorkspaces} />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function OrganizationAvatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "mark" }) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "?";

  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-semibold text-sidebar-primary-foreground",
        size === "md" && "size-7 text-sm",
        size === "sm" && "size-5 text-2xs",
        size === "mark" && "size-6 rounded-lg text-xs",
      )}
    >
      {initial}
    </span>
  );
}
