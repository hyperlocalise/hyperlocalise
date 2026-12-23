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
import { EyeIcon, EyeSlashIcon, KeyIcon, PlugsConnectedIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { tmsUserConnectCtaQueryKey } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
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
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client-instance";
import { Box } from "@/components/ui/layout/box";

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
  const [showToken, setShowToken] = useState(false);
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
      setShowToken(false);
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
            setShowToken(false);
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
          <Box position="relative">
            <KeyIcon className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={tokenFieldId}
              type={showToken ? "text" : "password"}
              autoComplete="off"
              value={personalAccessToken}
              onChange={(event) => setPersonalAccessToken(event.target.value)}
              placeholder={intl.formatMessage(crowdinUserPatConnectDialogMessages.tokenPlaceholder)}
              className="ps-9 pe-9"
            />
            <Button
              variant="quiet"
              size="icon-xs"
              onClick={() => setShowToken((current) => !current)}
              className="absolute inset-y-0 end-2 my-auto"
              aria-label={intl.formatMessage(
                showToken
                  ? crowdinUserPatConnectDialogMessages.hideToken
                  : crowdinUserPatConnectDialogMessages.showToken,
              )}
            >
              {showToken ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </Button>
          </Box>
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
