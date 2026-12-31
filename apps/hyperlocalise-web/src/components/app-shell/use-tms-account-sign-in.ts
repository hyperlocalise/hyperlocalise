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
import type { PipesTmsProviderKind } from "@/lib/providers/contracts/pipes-tms-provider";
import type { TmsUserConnectProviderKind } from "@/lib/providers/credentials/tms-user-connection-shared";

import { tmsUserConnectButtonMessages as messages } from "./tms-user-connect-button.messages";

/** Starts a person's sign-in to Crowdin or Phrase and returns the page to send them to. */
async function startOwnAppSignIn(
  organizationSlug: string,
  providerKind: TmsUserConnectProviderKind,
  fallbackMessage: string,
) {
  const returnTo = `${window.location.pathname}${window.location.search}`;
  const routes = apiClient.api.orgs[":organizationSlug"]["external-tms-provider-credential"];
  const { start } = (providerKind === "phrase" ? routes.phrase : routes.crowdin).user.oauth;
  const response = await start.$post({ param: { organizationSlug }, json: { returnTo } });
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
 * Signs the person in to the workspace's TMS with an account of their own: Lokalise in a window of
 * its own, Crowdin and Phrase on this page.
 */
export function useTmsAccountSignIn({
  organizationSlug,
  providerKind,
  pipesProvider,
  fallbackMessage,
  onStart,
  onFail,
  onFinished,
}: {
  organizationSlug: string;
  providerKind: TmsUserConnectProviderKind;
  /** Where the account is kept. Left out for Crowdin and Phrase. */
  pipesProvider?: PipesTmsProviderKind;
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

  async function signInWithWindow(provider: PipesTmsProviderKind, signInWindow: Window | null) {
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
    startOwnAppSignIn(organizationSlug, providerKind, fallbackMessage).then(
      (url) => window.location.assign(url),
      (error: unknown) => {
        setIsPending(false);
        onFail(error);
      },
    );
  }

  return { signIn, isPending };
}
