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
import { KeyIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { CrowdinUserPatConnectDialog } from "@/components/app-shell/crowdin-user-pat-connect-dialog";
import { crowdinUserPatConnectDialogMessages } from "@/components/app-shell/crowdin-user-pat-connect-dialog.messages";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client-instance";
import {
  formatTmsUserConnectProviderLabel,
  type TmsUserConnectProviderKind,
} from "@/lib/providers/credentials/tms-user-connection-shared";

import { tmsUserConnectButtonMessages } from "./tms-user-connect-button.messages";

/** Starts a person's OAuth sign-in to their TMS and returns the page to send them to. */
export async function startTmsUserOAuth({
  organizationSlug,
  providerKind,
  fallbackMessage,
}: {
  organizationSlug: string;
  providerKind: TmsUserConnectProviderKind;
  fallbackMessage: string;
}): Promise<string> {
  const returnTo = `${window.location.pathname}${window.location.search}`;
  const route =
    providerKind === "phrase"
      ? apiClient.api.orgs[":organizationSlug"]["external-tms-provider-credential"].phrase.user
          .oauth.start
      : providerKind === "lokalise"
        ? apiClient.api.orgs[":organizationSlug"]["external-tms-provider-credential"].lokalise.user
            .oauth.start
        : apiClient.api.orgs[":organizationSlug"]["external-tms-provider-credential"].crowdin.user
            .oauth.start;
  const response = await route.$post({ param: { organizationSlug }, json: { returnTo } });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    throw new Error(body?.message ?? body?.error ?? fallbackMessage);
  }
  const body = (await response.json()) as { authorizationUrl: string };
  return body.authorizationUrl;
}

export function TmsUserConnectButton({
  organizationSlug,
  providerKind,
  providerDisplayName,
  connectMethod = "oauth",
  failure,
}: {
  organizationSlug: string;
  providerKind: TmsUserConnectProviderKind;
  providerDisplayName?: string;
  connectMethod?: "oauth" | "pat";
  /**
   * Where the page has room under the button, its `useFailureNotice`. The app bar has none, so there
   * a toast says that the sign-in did not start.
   */
  failure?: FailureNoticeState;
}) {
  const intl = useIntl();
  const label = providerDisplayName ?? formatTmsUserConnectProviderLabel(providerKind);
  const [isPending, setIsPending] = useState(false);
  const [patDialogOpen, setPatDialogOpen] = useState(false);

  async function handleOAuthConnect() {
    if (isPending) return;

    setIsPending(true);
    failure?.clear();
    try {
      window.location.assign(
        await startTmsUserOAuth({
          organizationSlug,
          providerKind,
          fallbackMessage: intl.formatMessage(tmsUserConnectButtonMessages.startFailed, {
            provider: label,
          }),
        }),
      );
    } catch (error) {
      setIsPending(false);
      const title = intl.formatMessage(tmsUserConnectButtonMessages.startFailed, {
        provider: label,
      });
      if (failure) {
        failure.show(title, error);
      } else {
        toast.error(error instanceof Error ? error.message : title);
      }
    }
  }

  function handleClick() {
    if (providerKind === "crowdin" && connectMethod === "pat") {
      setPatDialogOpen(true);
      return;
    }

    void handleOAuthConnect();
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        pending={isPending}
        pendingLabel={<FormattedMessage {...tmsUserConnectButtonMessages.connecting} />}
        onClick={handleClick}
      >
        <KeyIcon className="size-4" data-icon="inline-start" />
        <FormattedMessage {...tmsUserConnectButtonMessages.connect} values={{ provider: label }} />
      </Button>

      {providerKind === "crowdin" && connectMethod === "pat" ? (
        <CrowdinUserPatConnectDialog
          organizationSlug={organizationSlug}
          providerDisplayName={label}
          open={patDialogOpen}
          onOpenChange={setPatDialogOpen}
          onConnected={() => {
            // On a page, what the connection was needed for shows in place of the button. In the app
            // bar the button just goes away.
            if (failure) return;
            // oxlint-disable-next-line hyperlocalise/no-success-toast -- The button is gone.
            toast.success(
              intl.formatMessage(crowdinUserPatConnectDialogMessages.connected, {
                provider: label,
              }),
            );
          }}
        />
      ) : null}
    </>
  );
}
