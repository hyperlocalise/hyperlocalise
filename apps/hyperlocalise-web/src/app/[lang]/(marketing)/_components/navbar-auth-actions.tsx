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
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { SheetClose } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";
import { FormattedMessage } from "react-intl";

import {
  DownloadIrisButton,
  DownloadIrisLabel,
  useDownloadIrisClick,
  useDownloadIrisLinkElement,
} from "@/components/marketing/iris/download-iris-button";
import { trackMarketingCtaClick } from "@/lib/analytics/marketing-cta";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";

import { navbarMessages } from "./navbar.messages";

const signInHref = "/auth/sign-in";
const dashboardHref = "/dashboard";

export type NavbarAuthState = {
  loading: boolean;
  isAuthenticated: boolean;
};

export function NavbarDesktopAuthActions({
  auth,
  locale,
}: {
  auth: NavbarAuthState;
  locale: AppLocale;
}) {
  if (auth.loading) {
    return (
      <Row spacing="1u" alignY="center" width="auto" aria-hidden="true">
        <Skeleton shape="tile" height={9} width={20} />
        <Skeleton shape="tile" height={9} width={28} />
      </Row>
    );
  }

  if (auth.isAuthenticated) {
    return (
      <Button
        nativeButton={false}
        render={<Link href={rewriteAppLocalePath(dashboardHref, locale)} />}
      >
        <FormattedMessage {...navbarMessages.dashboard} />
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="ghost"
        nativeButton={false}
        render={<Link href={signInHref} prefetch={false} />}
        onClick={() => trackMarketingCtaClick("sign_in", "navbar")}
      >
        <FormattedMessage {...navbarMessages.signIn} />
      </Button>
      <DownloadIrisButton source="navbar" />
    </>
  );
}

export function NavbarMobileAuthCta({
  auth,
  locale,
}: {
  auth: NavbarAuthState;
  locale: AppLocale;
}) {
  if (auth.loading) {
    return <Skeleton shape="tile" height={9} width={24} aria-hidden="true" />;
  }

  if (auth.isAuthenticated) {
    return (
      <Button
        className="px-3.5"
        nativeButton={false}
        render={<Link href={rewriteAppLocalePath(dashboardHref, locale)} />}
      >
        <FormattedMessage {...navbarMessages.dashboard} />
      </Button>
    );
  }

  return <DownloadIrisButton className="px-3.5" showBadge={false} source="navbar_mobile" />;
}

export function NavbarMobileAuthFooter({
  auth,
  locale,
}: {
  auth: NavbarAuthState;
  locale: AppLocale;
}) {
  const downloadIrisLink = useDownloadIrisLinkElement();
  const handleDownloadIrisClick = useDownloadIrisClick("navbar_mobile_menu");

  if (auth.loading) {
    return (
      <Box display="flex" width="full" flexDirection="column" spacing="1u" aria-hidden="true">
        <Skeleton shape="tile" height={11} width="full" />
        <Skeleton shape="tile" height={11} width="full" />
      </Box>
    );
  }

  if (auth.isAuthenticated) {
    return (
      <SheetClose
        render={<Link href={rewriteAppLocalePath(dashboardHref, locale)} />}
        className="w-full"
      >
        <Button size="lg" width="full" nativeButton={false} render={<span />}>
          <FormattedMessage {...navbarMessages.dashboard} />
        </Button>
      </SheetClose>
    );
  }

  return (
    <>
      <SheetClose
        render={<Link href={signInHref} prefetch={false} />}
        className="w-full"
        onClick={() => trackMarketingCtaClick("sign_in", "navbar")}
      >
        <Button variant="ghost" size="lg" width="full" nativeButton={false} render={<span />}>
          <FormattedMessage {...navbarMessages.signIn} />
        </Button>
      </SheetClose>
      <SheetClose render={downloadIrisLink} className="w-full" onClick={handleDownloadIrisClick}>
        <Button size="lg" width="full" className="gap-2" nativeButton={false} render={<span />}>
          <DownloadIrisLabel />
        </Button>
      </SheetClose>
    </>
  );
}
