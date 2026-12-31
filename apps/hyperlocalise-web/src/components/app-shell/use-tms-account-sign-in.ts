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
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { openPipesSignInWindow, waitForSignInWindowToClose } from "@/lib/pipes/sign-in-window";
import type { TmsPipesProvider } from "@/lib/providers/contracts/pipes-tms-provider";

import { tmsUserConnectButtonMessages as messages } from "./tms-user-connect-button.messages";

/** Starts a person's sign-in to Crowdin and returns the page to send them to. */
async function startCrowdinSignIn(organizationSlug: string, fallbackMessage: string) {
  const returnTo = `${window.location.pathname}${window.location.search}`;
  const response = await apiClient.api.orgs[":organizationSlug"][
    "external-tms-provider-credential"
  ].crowdin.user.oauth.start.$post({ param: { organizationSlug }, json: { returnTo } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    throw new Error(body?.message ?? body?.error ?? fallbackMessage);
  }
  return ((await response.json()) as { authorizationUrl: string }).authorizationUrl;
}

/**
 * Signs the person in to the workspace's TMS with an account of their own: Lokalise and Phrase in a
 * window of its own, Crowdin on this page.
 */
export function useTmsAccountSignIn({
  organizationSlug,
  pipesProvider,
  fallbackMessage,
  onStart,
  onFail,
  onFinished,
}: {
  organizationSlug: string;
  /** Where the account is kept. Left out for Crowdin. */
  pipesProvider?: TmsPipesProvider;
  fallbackMessage: string;
  onStart?: () => void;
  onFail: (error: unknown) => void;
  /** The sign-in window closed. The person may have closed it without signing in. */
  onFinished?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [isPending, setIsPending] = useState(false);

  async function signInWithWindow(provider: TmsPipesProvider, signInWindow: Window | null) {
    if (!signInWindow) throw new Error(intl.formatMessage(messages.windowBlocked));
    try {
      const { url } = await client.pipes.authorizeUrl(organizationSlug, provider);
      signInWindow.location.href = url;
    } catch (error) {
      signInWindow.close();
      throw error;
    }
    await waitForSignInWindowToClose(signInWindow);
    // Everything of the TMS on the page needs the account.
    await queryClient.invalidateQueries();
    onFinished?.();
  }

  function signIn() {
    if (isPending) return;
    onStart?.();
    setIsPending(true);
    if (pipesProvider) {
      // Browsers block a window that does not open right in the click.
      void signInWithWindow(pipesProvider, openPipesSignInWindow(pipesProvider))
        .catch(onFail)
        .finally(() => setIsPending(false));
      return;
    }
    // Stays pending: the page is about to be left.
    startCrowdinSignIn(organizationSlug, fallbackMessage).then(
      (url) => window.location.assign(url),
      (error: unknown) => {
        setIsPending(false);
        onFail(error);
      },
    );
  }

  return { signIn, isPending };
}
