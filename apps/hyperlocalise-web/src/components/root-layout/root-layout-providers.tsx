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
import type { ReactNode } from "react";
import { AuthKitProvider } from "@workos-inc/authkit-nextjs/components";

import { I18nProvider } from "@/components/i18n/i18n-provider";
import { QueryProvider } from "@/components/query-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { DirectionProvider } from "@/components/ui/direction";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getAppMessages } from "@/lib/app-i18n/intl";
import { getAppLocale } from "@/lib/app-i18n/server-locale";
import { env } from "@/lib/env";
import { localeDirection } from "@/lib/i18n/locales";
import { withAuth } from "@/lib/workos/server-auth";

import { InputModality } from "./input-modality";
import { PostHogIdentity } from "./posthog-identity";
import { RootDocumentLocale } from "./root-document-locale";

type RootLayoutProvidersProps = {
  children: ReactNode;
};

export async function RootLayoutProviders({ children }: RootLayoutProvidersProps) {
  const [locale, initialAuth] = await Promise.all([getAppLocale(), getInitialAuth()]);

  return (
    <>
      <RootDocumentLocale locale={locale} />
      <InputModality />
      {/*
        No session check on tab focus: it calls an AuthKit server action, and a tab left open
        across a deploy sends a stale action id ("Failed to find Server Action"). API routes
        already answer 401 for an expired session.
      */}
      <AuthKitProvider initialAuth={initialAuth} onSessionExpired={false}>
        {env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ? <PostHogIdentity /> : null}
        <I18nProvider locale={locale} messages={getAppMessages(locale)}>
          <DirectionProvider direction={localeDirection(locale)}>
            <QueryProvider>
              <ThemeProvider
                attribute="class"
                defaultTheme="light"
                enableSystem
                disableTransitionOnChange
              >
                <TooltipProvider>
                  {children}
                  <Toaster />
                </TooltipProvider>
              </ThemeProvider>
            </QueryProvider>
          </DirectionProvider>
        </I18nProvider>
      </AuthKitProvider>
    </>
  );
}

async function getInitialAuth(): Promise<
  React.ComponentProps<typeof AuthKitProvider>["initialAuth"]
> {
  const { accessToken: _accessToken, ...initialAuth } = await withAuth();
  return initialAuth;
}
