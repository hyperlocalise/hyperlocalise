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
import { FlagEmoji } from "@/components/ui/language";
import { useState } from "react";
import Link from "next/link";
import {
  UserCircleIcon,
  CreditCardIcon,
  GlobeIcon,
  KeyIcon,
  KeyboardIcon,
  SignOutIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { HELP_SHORTCUT } from "@/components/ui/shortcuts/shortcuts-dialog";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LocaleDialog } from "@/components/locale-toggle/locale-dialog";
import { localeDialogMessages } from "@/components/locale-toggle/locale-dialog.messages";
import ThemeToggle from "@/components/theme-toggle/theme-toggle";
import {
  getAppLocaleFlagEmoji,
  getNativeLocaleDisplayName,
} from "@/lib/app-i18n/rewrite-app-locale-path";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { buildPlanUsageHref } from "@/lib/billing/plan-usage";

import { HelpMenuItems } from "./help-menu";
import { SignOutLink } from "./sign-out-link";
import { navUserMessages } from "./nav-user.messages";
import { WorkspaceWhatsNewDialog } from "./whats-new/workspace-whats-new";

export function NavUser({
  organizationSlug,
  showApiKeysLink = false,
  showBillingLink = false,
  showMembersLink = false,
  user,
}: {
  organizationSlug: string;
  showApiKeysLink?: boolean;
  showBillingLink?: boolean;
  showMembersLink?: boolean;
  user: {
    name: string;
    email: string;
    avatar: string;
  };
}) {
  const activeLocale = useAppLocale();
  const [languageDialogOpen, setLanguageDialogOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const isMobile = useIsMobile();
  const initials =
    user.name
      .split(" ")
      .slice(0, 2)
      .map((namePart) => namePart[0])
      .join("")
      .toUpperCase() || "HL";

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" size="icon-sm" shape="pill">
                    <Avatar size="md">
                      <AvatarImage src={user.avatar} alt={user.name} />
                      <AvatarFallback>{initials}</AvatarFallback>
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
            }
          />
          <TooltipContent side="bottom" align="center">
            <FormattedMessage {...navUserMessages.accountTooltip} />
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent minWidth="sm" side="bottom" align="end" sideOffset={4}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <Row spacing="1u" alignY="center" textSize="small" textAlign="start" width="auto">
                <Avatar>
                  <AvatarImage src={user.avatar} alt={user.name} />
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="grid min-w-0 flex-1 text-start text-sm leading-tight">
                  <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                    {user.name}
                  </Text>
                  <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                    {user.email}
                  </Text>
                </div>
              </Row>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <ThemeToggle variant="segmented" />
          <DropdownMenuItem onClick={() => setLanguageDialogOpen(true)}>
            <GlobeIcon className="size-4" />
            <Box tagName="span" flexSize="grow">
              <FormattedMessage {...localeDialogMessages.menuItem} />
            </Box>
            <Row
              tagName="span"
              spacing="1u"
              alignY="center"
              textSize="xsmall"
              textTone="subtle"
              width="auto"
              minWidth="0"
            >
              <FlagEmoji>{getAppLocaleFlagEmoji(activeLocale)}</FlagEmoji>
              <Text tagName="span" lineClamp={1} size="inherit" lang={activeLocale}>
                {getNativeLocaleDisplayName(activeLocale)}
              </Text>
            </Row>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => shortcutStore.setHelpOpen(true)}>
            <KeyboardIcon className="size-4" />
            <FormattedMessage {...shortcutsMessages.title} />
            <DropdownMenuShortcut>
              <Shortcut keys={HELP_SHORTCUT} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          {/* The bottom bar of a phone has no room for Help. */}
          {isMobile && organizationSlug ? (
            <HelpMenuItems
              organizationSlug={organizationSlug}
              onOpenWhatsNew={() => setWhatsNewOpen(true)}
            />
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem render={<Link href={`/org/${organizationSlug}/settings/account`} />}>
              <UserCircleIcon className="size-4" />
              <FormattedMessage {...navUserMessages.account} />
            </DropdownMenuItem>
            {showMembersLink ? (
              <DropdownMenuItem
                render={<Link href={`/org/${organizationSlug}/settings/members`} />}
              >
                <UsersThreeIcon className="size-4" />
                <FormattedMessage {...navUserMessages.members} />
              </DropdownMenuItem>
            ) : null}
            {showApiKeysLink ? (
              <DropdownMenuItem
                render={<Link href={`/org/${organizationSlug}/settings/api-keys`} />}
              >
                <KeyIcon className="size-4" />
                <FormattedMessage {...navUserMessages.apiKeys} />
              </DropdownMenuItem>
            ) : null}
            {showBillingLink ? (
              <DropdownMenuItem render={<Link href={buildPlanUsageHref(organizationSlug)} />}>
                <CreditCardIcon className="size-4" />
                <FormattedMessage {...navUserMessages.billing} />
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<SignOutLink />}>
            <SignOutIcon className="size-4" />
            <FormattedMessage {...navUserMessages.logOut} />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {isMobile && organizationSlug ? (
        <WorkspaceWhatsNewDialog
          organizationSlug={organizationSlug}
          open={whatsNewOpen}
          onOpenChange={setWhatsNewOpen}
        />
      ) : null}
      <LocaleDialog open={languageDialogOpen} onOpenChange={setLanguageDialogOpen} />
    </>
  );
}
