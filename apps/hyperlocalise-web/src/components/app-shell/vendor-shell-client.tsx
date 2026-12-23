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
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import {
  BuildingsIcon,
  GlobeIcon,
  ListChecksIcon,
  SignOutIcon,
  UserMinusIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";

import { isVendorPagePath, vendorHomePath, vendorTeamPath } from "@/api/auth/vendor-access";
import { LeaveWorkspaceDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/leave-workspace-dialog";
import { LocaleDialog } from "@/components/locale-toggle/locale-dialog";
import { localeDialogMessages } from "@/components/locale-toggle/locale-dialog.messages";
import ThemeToggle from "@/components/theme-toggle/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";

import { AppShellShortcuts } from "./app-shell-shortcuts";
import { SignOutLink } from "./sign-out-link";
import { navUserMessages } from "./nav-user.messages";
import { parseContentEditorRoute, type NavigationGroup } from "./navigation-config";
import { AppShellHeaderActions } from "./store/app-shell-header-actions";
import { AppShellSessionProvider } from "./store/app-shell-session-context";
import { AppShellStoreProvider } from "./store/app-shell-store-context";
import { SidebarStoreBridge } from "./store/sidebar-store-bridge";
import { vendorShellMessages } from "./vendor-shell.messages";
import { VendorTaskNotificationsMenu } from "./vendor-task-notifications-menu";

type VendorShellClientProps = {
  children: ReactNode;
  activeOrganization: { name: string; slug: string };
  /** A vendor team's manager also gets My team, to run their own people. */
  isVendorManager?: boolean;
  /** Whether this is the only workspace the person belongs to. */
  isOnlyWorkspace: boolean;
  user: { id: string; name: string; email: string; avatarUrl?: string };
};

/**
 * The page frame for a vendor: My jobs, their account menu, and nothing else. It is separate
 * from `AppShellClient` because that one loads the inbox, QA reports, the assistant, project
 * navigation and billing, none of which a vendor may reach (`vendor-access.ts`).
 */
export function VendorShellClient({
  children,
  activeOrganization,
  isVendorManager = false,
  isOnlyWorkspace,
  user,
}: VendorShellClientProps) {
  const intl = useIntl();
  const pathname = usePathname();
  const router = useRouter();
  const [languageDialogOpen, setLanguageDialogOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const homePath = vendorHomePath(activeOrganization.slug);
  const teamPath = vendorTeamPath(activeOrganization.slug);
  const navigationGroups = useMemo<readonly NavigationGroup[]>(
    () => [
      {
        items: [
          {
            label: intl.formatMessage(vendorShellMessages.myJobs),
            href: homePath,
            icon: ListChecksIcon,
            tone: "indigo",
          },
          ...(isVendorManager
            ? [
                {
                  label: intl.formatMessage(vendorShellMessages.myTeam),
                  href: teamPath,
                  icon: UsersThreeIcon,
                  tone: "indigo" as const,
                },
              ]
            : []),
        ],
      },
    ],
    [homePath, intl, isVendorManager, teamPath],
  );
  const currentUser = useMemo(
    () => ({ avatarUrl: user.avatarUrl ?? null, email: user.email, name: user.name }),
    [user.avatarUrl, user.email, user.name],
  );
  const initials =
    user.name
      .split(" ")
      .slice(0, 2)
      .map((namePart) => namePart[0])
      .join("")
      .toUpperCase() || "HL";

  // Pages refuse a vendor on the server when they load their data. This sends a vendor back
  // from the few pages that load nothing on the server; their requests are refused anyway.
  const isAllowedPage = isVendorPagePath(pathname);
  useEffect(() => {
    if (!isAllowedPage) {
      router.replace(homePath);
    }
  }, [homePath, isAllowedPage, router]);

  return (
    <AppShellSessionProvider
      canDeleteQueries={false}
      currentUser={currentUser}
      isVendor
      vendorUserId={user.id}
    >
      <AppShellStoreProvider defaultNavigationGroups={navigationGroups}>
        <SidebarProvider
          defaultOpen
          style={
            {
              "--app-shell-content-height": "calc(100svh - var(--app-shell-header-height))",
              "--app-shell-plan-footer-height": "0px",
              "--app-shell-footer-height": "0px",
              "--sidebar-width": "15rem",
            } as CSSProperties
          }
          className="min-h-svh bg-background text-foreground"
        >
          <SidebarStoreBridge />
          <AppShellShortcuts
            commandMenuShortcut={null}
            isContentEditor={Boolean(parseContentEditorRoute(pathname))}
          />
          <Sidebar variant="sidebar" collapsible="icon">
            <SidebarHeader className="h-(--app-shell-header-height) shrink-0 justify-center border-b border-sidebar-border px-3 py-0 group-data-[collapsible=icon]:items-center">
              <span className="truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">
                {activeOrganization.name}
              </span>
            </SidebarHeader>
            <SidebarContent className="gap-0 px-2 pt-2">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={pathname.replace(/\/$/, "").endsWith("/my-jobs")}
                    tooltip={intl.formatMessage(vendorShellMessages.myJobs)}
                    render={<Link href={homePath} />}
                  >
                    <ListChecksIcon className="size-4" />
                    <span>
                      <FormattedMessage {...vendorShellMessages.myJobs} />
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {isVendorManager ? (
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive={pathname.replace(/\/$/, "").endsWith("/my-team")}
                      tooltip={intl.formatMessage(vendorShellMessages.myTeam)}
                      render={<Link href={teamPath} />}
                    >
                      <UsersThreeIcon className="size-4" />
                      <span>
                        <FormattedMessage {...vendorShellMessages.myTeam} />
                      </span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ) : null}
              </SidebarMenu>
            </SidebarContent>
            <SidebarRail />
          </Sidebar>

          <SidebarInset className="h-svh max-h-svh min-h-0 overflow-hidden bg-background">
            <div className="sticky top-0 z-20 shrink-0 border-b border-border bg-background/96 backdrop-blur">
              <div className="flex h-(--app-shell-header-height) items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
                <Row spacing="1.5u" alignY="center" width="auto" minWidth="0">
                  <SidebarTrigger className="-ms-1" />
                  <Separator
                    orientation="vertical"
                    className="me-2 data-vertical:h-4 data-vertical:self-auto"
                  />
                  <Link href={homePath} className="truncate text-sm font-medium">
                    <FormattedMessage {...vendorShellMessages.myJobs} />
                  </Link>
                </Row>
                <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
                  <AppShellHeaderActions />
                  <VendorTaskNotificationsMenu organizationSlug={activeOrganization.slug} />
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="outline"
                          size="icon-sm"
                          shape="pill"
                          className="p-0 data-open:bg-accent"
                        >
                          <Avatar className="size-7 rounded-full">
                            <AvatarImage src={user.avatarUrl ?? ""} alt={user.name} />
                            <AvatarFallback className="rounded-full text-xs">
                              {initials}
                            </AvatarFallback>
                          </Avatar>
                          <VisuallyHidden>
                            <FormattedMessage
                              {...navUserMessages.openAccountMenu}
                              values={{ name: user.name }}
                            />
                          </VisuallyHidden>
                        </Button>
                      }
                    />
                    <DropdownMenuContent
                      className="min-w-64 rounded-lg"
                      side="bottom"
                      align="end"
                      sideOffset={4}
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="p-0 font-normal">
                          <div className="grid min-w-0 px-2 py-1.5 text-start text-sm leading-tight">
                            <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                              {user.name}
                            </Text>
                            <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                              {user.email}
                            </Text>
                          </div>
                        </DropdownMenuLabel>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <ThemeToggle variant="segmented" />
                      <DropdownMenuItem onClick={() => setLanguageDialogOpen(true)}>
                        <GlobeIcon className="size-4" />
                        <FormattedMessage {...localeDialogMessages.menuItem} />
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem render={<Link href="/auth/select-organization" />}>
                        <BuildingsIcon className="size-4" />
                        <FormattedMessage {...vendorShellMessages.allWorkspaces} />
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setLeaveOpen(true)}>
                        <UserMinusIcon className="size-4" />
                        <FormattedMessage {...vendorShellMessages.leaveWorkspace} />
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem render={<SignOutLink />}>
                        <SignOutIcon className="size-4" />
                        <FormattedMessage {...navUserMessages.logOut} />
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </Box>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6 lg:px-8">
              {isAllowedPage ? children : null}
            </div>
          </SidebarInset>
        </SidebarProvider>
        <LocaleDialog open={languageDialogOpen} onOpenChange={setLanguageDialogOpen} />
        <LeaveWorkspaceDialog
          open={leaveOpen}
          organizationSlug={activeOrganization.slug}
          organizationName={activeOrganization.name}
          isOnlyWorkspace={isOnlyWorkspace}
          onClose={() => setLeaveOpen(false)}
        />
      </AppShellStoreProvider>
    </AppShellSessionProvider>
  );
}
