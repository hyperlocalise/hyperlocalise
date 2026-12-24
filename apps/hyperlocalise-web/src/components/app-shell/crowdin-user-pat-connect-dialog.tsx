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
import { useId, useState } from "react";
import { KeyIcon, PlugsConnectedIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { tmsUserConnectCtaQueryKey } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { apiClient } from "@/lib/api-client-instance";

import { crowdinUserPatConnectDialogMessages } from "./crowdin-user-pat-connect-dialog.messages";

type CrowdinUserPatConnectDialogProps = {
  organizationSlug: string;
  providerDisplayName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CrowdinUserPatConnectDialog({
  organizationSlug,
  providerDisplayName = "Crowdin",
  open,
  onOpenChange,
}: CrowdinUserPatConnectDialogProps) {
  const intl = useIntl();
  const tokenFieldId = useId();
  const [personalAccessToken, setPersonalAccessToken] = useState("");
  const [isPending, setIsPending] = useState(false);
  const queryClient = useQueryClient();

  async function handleConnect() {
    const token = personalAccessToken.trim();
    if (!token || isPending) {
      return;
    }

    setIsPending(true);
    try {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "external-tms-provider-credential"
      ].crowdin.user.pat.$post({
        param: { organizationSlug },
        json: { personalAccessToken: token },
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          message?: string;
        } | null;
        throw new Error(
          body?.message ??
            body?.error ??
            intl.formatMessage(crowdinUserPatConnectDialogMessages.connectFailed),
        );
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["crowdin-user-connection", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: tmsUserConnectCtaQueryKey(organizationSlug),
        }),
        queryClient.invalidateQueries({
          queryKey: ["tms-provider-connection", organizationSlug],
        }),
      ]);

      setPersonalAccessToken("");
      onOpenChange(false);
      toast.success(
        intl.formatMessage(crowdinUserPatConnectDialogMessages.connected, {
          provider: providerDisplayName,
        }),
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(crowdinUserPatConnectDialogMessages.connectFailed),
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isPending) {
          onOpenChange(nextOpen);
          if (!nextOpen) {
            setPersonalAccessToken("");
          }
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage
              {...crowdinUserPatConnectDialogMessages.title}
              values={{ provider: providerDisplayName }}
            />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.description} />
          </DialogDescription>
        </DialogHeader>

        <Field density="compact">
          <FieldLabel htmlFor={tokenFieldId}>
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.tokenLabel} />
          </FieldLabel>
          <FieldDescription>
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.tokenHelp} />
          </FieldDescription>
          <PasswordInput
            id={tokenFieldId}
            autoComplete="off"
            value={personalAccessToken}
            onChange={(event) => setPersonalAccessToken(event.target.value)}
            placeholder={intl.formatMessage(crowdinUserPatConnectDialogMessages.tokenPlaceholder)}
            icon={<KeyIcon aria-hidden />}
            showLabel={intl.formatMessage(crowdinUserPatConnectDialogMessages.showToken)}
            hideLabel={intl.formatMessage(crowdinUserPatConnectDialogMessages.hideToken)}
          />
        </Field>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.cancel} />
          </Button>
          <Button
            type="button"
            onClick={() => {
              void handleConnect();
            }}
            pending={isPending}
            pendingLabel={<FormattedMessage {...crowdinUserPatConnectDialogMessages.connecting} />}
            disabled={!personalAccessToken.trim()}
          >
            <PlugsConnectedIcon data-icon="inline-start" />
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.connect} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
