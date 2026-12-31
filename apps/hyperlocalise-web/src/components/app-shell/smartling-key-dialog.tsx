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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { PasswordInput } from "@/components/ui/password-input";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { smartlingKeyDialogMessages as messages } from "./smartling-key-dialog.messages";

const EMPTY_KEY = { userIdentifier: "", userSecret: "", accountUid: "" };

function failureReason(error: unknown) {
  if (error instanceof GoSvcClientError && error.code === "smartling_credentials_invalid") {
    return messages.refused;
  }
  return messages.tryLater;
}

/** Where a person adds their own Smartling key. WorkOS keeps it; it is never shown again. */
export function SmartlingKeyDialog({
  organizationSlug,
  providerDisplayName = "Smartling",
  open,
  onOpenChange,
  onConnected,
}: {
  organizationSlug: string;
  providerDisplayName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected?: () => void;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [key, setKey] = useState(EMPTY_KEY);
  const [showErrors, setShowErrors] = useState(false);
  const userIdentifier = key.userIdentifier.trim();
  const userSecret = key.userSecret.trim();
  const accountUid = key.accountUid.trim();

  const connect = useMutation({
    mutationFn: () =>
      client.pipes.saveApiKey(
        organizationSlug,
        "smartling",
        JSON.stringify({ userIdentifier, userSecret, ...(accountUid ? { accountUid } : {}) }),
      ),
    onSuccess: async () => {
      // Everything of the TMS on the page needs the key.
      await queryClient.invalidateQueries();
      close();
      onConnected?.();
    },
  });

  function close() {
    setKey(EMPTY_KEY);
    setShowErrors(false);
    connect.reset();
    onOpenChange(false);
  }

  function change(change: Partial<typeof EMPTY_KEY>) {
    setKey((current) => ({ ...current, ...change }));
    connect.reset();
  }

  const missingIdentifier = showErrors && !userIdentifier;
  const missingSecret = showErrors && !userSecret;

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (connect.isPending) return;
        if (next) onOpenChange(true);
        else close();
      }}
      size="lg"
      title={
        <Row tagName="span" spacing="1u" alignY="center" width="auto">
          <IntegrationLogo src="/images/tms/smartling-mark.svg" />
          <FormattedMessage {...messages.title} values={{ provider: providerDisplayName }} />
        </Row>
      }
      description={<FormattedMessage {...messages.description} />}
      showDescription
      failure={
        connect.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.connectFailed)}
            reason={intl.formatMessage(failureReason(connect.error))}
          />
        ) : null
      }
      submitIcon={<PlugIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.connect} />}
      pending={connect.isPending}
      onSubmit={() => {
        if (connect.isPending) return;
        setShowErrors(true);
        if (userIdentifier && userSecret) connect.mutate();
      }}
    >
      <Field density="compact" invalid={missingIdentifier}>
        <FieldLabel htmlFor={`${fieldId}-identifier`}>
          <FormattedMessage {...messages.userIdentifierLabel} />
        </FieldLabel>
        <Input
          id={`${fieldId}-identifier`}
          autoFocus
          autoComplete="off"
          value={key.userIdentifier}
          disabled={connect.isPending}
          aria-invalid={missingIdentifier || undefined}
          onChange={(event) => change({ userIdentifier: event.target.value })}
        />
        {missingIdentifier ? (
          <FieldError>
            <FormattedMessage {...messages.required} />
          </FieldError>
        ) : null}
      </Field>
      <Field density="compact" invalid={missingSecret}>
        <FieldLabel htmlFor={`${fieldId}-secret`}>
          <FormattedMessage {...messages.userSecretLabel} />
        </FieldLabel>
        <PasswordInput
          id={`${fieldId}-secret`}
          autoComplete="off"
          value={key.userSecret}
          disabled={connect.isPending}
          aria-invalid={missingSecret || undefined}
          onChange={(event) => change({ userSecret: event.target.value })}
          icon={<KeyIcon aria-hidden />}
          showLabel={intl.formatMessage(messages.showSecret)}
          hideLabel={intl.formatMessage(messages.hideSecret)}
        />
        {missingSecret ? (
          <FieldError>
            <FormattedMessage {...messages.required} />
          </FieldError>
        ) : null}
        <FieldDescription>
          <FormattedMessage {...messages.keyHelp} />
        </FieldDescription>
      </Field>
      <Field density="compact">
        <FieldLabel htmlFor={`${fieldId}-account`} optional>
          <FormattedMessage {...messages.accountUidLabel} />
        </FieldLabel>
        <Input
          id={`${fieldId}-account`}
          autoComplete="off"
          value={key.accountUid}
          disabled={connect.isPending}
          onChange={(event) => change({ accountUid: event.target.value })}
        />
        <FieldDescription>
          <FormattedMessage {...messages.accountUidHelp} />
        </FieldDescription>
      </Field>
    </FormDialog>
  );
}
