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
import { KeyIcon, PlugIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { tmsUserConnectCtaQueryKey } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { PasswordInput } from "@/components/ui/password-input";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { apiClient } from "@/lib/api-client-instance";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import { crowdinUserPatConnectDialogMessages } from "./crowdin-user-pat-connect-dialog.messages";

type CrowdinUserPatConnectDialogProps = {
  organizationSlug: string;
  providerDisplayName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Once the page knows about the connection. */
  onConnected: () => void;
};

export function CrowdinUserPatConnectDialog({
  organizationSlug,
  providerDisplayName = "Crowdin",
  open,
  onOpenChange,
  onConnected,
}: CrowdinUserPatConnectDialogProps) {
  const intl = useIntl();
  const tokenFieldId = useId();
  const [personalAccessToken, setPersonalAccessToken] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  /** Why the last try failed. */
  const [failure, setFailure] = useState<string | null>(null);
  const missing = showErrors && !personalAccessToken.trim();
  const queryClient = useQueryClient();

  function close() {
    setPersonalAccessToken("");
    setShowErrors(false);
    setFailure(null);
    onOpenChange(false);
  }

  async function handleConnect() {
    const token = personalAccessToken.trim();
    if (isPending) return;
    setFailure(null);
    if (!token) {
      setShowErrors(true);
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
        throw new Error(body?.message ?? body?.error ?? "");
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

      close();
      onConnected();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isPending) return;
        if (nextOpen) onOpenChange(true);
        else close();
      }}
      size="lg"
      title={
        <Row tagName="span" spacing="1u" alignY="center" width="auto">
          <IntegrationLogo src={getTmsProviderBranding("crowdin").logo} />
          <FormattedMessage
            {...crowdinUserPatConnectDialogMessages.title}
            values={{ provider: providerDisplayName }}
          />
        </Row>
      }
      description={<FormattedMessage {...crowdinUserPatConnectDialogMessages.description} />}
      showDescription
      failure={
        failure === null ? null : (
          <FailureNotice
            title={intl.formatMessage(crowdinUserPatConnectDialogMessages.connectFailed)}
            reason={failure || undefined}
          />
        )
      }
      submitIcon={<PlugIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...crowdinUserPatConnectDialogMessages.connect} />}
      pending={isPending}
      onSubmit={() => void handleConnect()}
    >
      <Field density="compact" invalid={missing}>
        <FieldLabel htmlFor={tokenFieldId}>
          <FormattedMessage {...crowdinUserPatConnectDialogMessages.tokenLabel} />
        </FieldLabel>
        <PasswordInput
          id={tokenFieldId}
          autoFocus
          autoComplete="off"
          value={personalAccessToken}
          disabled={isPending}
          aria-invalid={missing || undefined}
          onChange={(event) => {
            setPersonalAccessToken(event.target.value);
            setFailure(null);
          }}
          placeholder={intl.formatMessage(crowdinUserPatConnectDialogMessages.tokenPlaceholder)}
          icon={<KeyIcon aria-hidden />}
          showLabel={intl.formatMessage(crowdinUserPatConnectDialogMessages.showToken)}
          hideLabel={intl.formatMessage(crowdinUserPatConnectDialogMessages.hideToken)}
        />
        {missing ? (
          <FieldError>
            <FormattedMessage {...crowdinUserPatConnectDialogMessages.tokenRequired} />
          </FieldError>
        ) : null}
        <FieldDescription>
          <FormattedMessage {...crowdinUserPatConnectDialogMessages.tokenHelp} />
        </FieldDescription>
      </Field>
    </FormDialog>
  );
}
