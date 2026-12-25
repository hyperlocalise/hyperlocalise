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
import { useId, useMemo, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { CollapsibleIntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";
import { loopsConnectionPanelMessages } from "./loops-connection-panel.messages";

export function LoopsConnectionPanel({
  organizationSlug,
  disabled,
  isLast = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
  isLast?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const apiKeyFieldId = useId();
  const [expanded, setExpanded] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const statusQuery = usePipesStatus(organizationSlug, LOOPS_PIPES_SLUG, expanded);
  const summary = useMemo(() => resolveWorkspaceIntegrationSummary(intl, LOOPS_PIPES_SLUG), [intl]);
  const providerName = summary?.name ?? "Loops";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, LOOPS_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(loopsConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, LOOPS_PIPES_SLUG],
      });
      setApiKey("");
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(loopsConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const saveConnection = useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: { secret?: string }) => {
      try {
        await goSvcClient.marketing.saveSettings(organizationSlug, LOOPS_PIPES_SLUG, payload);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(loopsConnectionPanelMessages.saveFailed)),
        );
      }
    },
    onSuccess: async () => {
      setApiKey("");
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, LOOPS_PIPES_SLUG],
      });
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(loopsConnectionPanelMessages.saveFailed), error);
    },
  });

  const trimmedApiKey = apiKey.trim();
  const canSave =
    userCanManage && !goSvcLoading && !saveConnection.isPending && trimmedApiKey.length > 0;

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={
        statusQuery.isError
          ? intl.formatMessage(loopsConnectionPanelMessages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
            : (summary?.detail ?? "")
      }
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/loops-logo.png"} />}
      isConnected={isConnected}
      userIsAdmin={userCanManage}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={statusQuery.isLoading}
      isLast={isLast}
    >
      <Box display="grid" spacing="1.5u">
        {needsReauthorization ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...pipesConnectionPanelMessages.reconnectHint}
              values={{ providerName }}
            />
          </Text>
        ) : null}
        {isConnected && apiKeyLast4 ? (
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(loopsConnectionPanelMessages.tokenSuffix, {
              suffix: apiKeyLast4,
            })}
          </Text>
        ) : (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...loopsConnectionPanelMessages.connectIntro} />
          </Text>
        )}
        <Field>
          <FieldLabel htmlFor={apiKeyFieldId}>
            <FormattedMessage {...loopsConnectionPanelMessages.apiKeyLabel} />
          </FieldLabel>
          <PasswordInput
            id={apiKeyFieldId}
            autoComplete="off"
            value={apiKey}
            disabled={!userCanManage || saveConnection.isPending}
            onChange={(event) => setApiKey(event.target.value)}
            showLabel={intl.formatMessage(loopsConnectionPanelMessages.showApiKeyAriaLabel)}
            hideLabel={intl.formatMessage(loopsConnectionPanelMessages.hideApiKeyAriaLabel)}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(isConnected
                ? loopsConnectionPanelMessages.apiKeyRotateHint
                : loopsConnectionPanelMessages.apiKeyHint)}
            />
          </Text>
        </Field>
        {userCanManage ? (
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            {isConnected ? (
              <Button
                type="button"
                variant="ghost"
                pending={disconnect.isPending}
                pendingLabel={<FormattedMessage {...loopsConnectionPanelMessages.disconnecting} />}
                disabled={saveConnection.isPending}
                onClick={() => disconnect.mutate()}
              >
                <FormattedMessage {...loopsConnectionPanelMessages.disconnect} />
              </Button>
            ) : null}
            <Button
              type="button"
              pending={saveConnection.isPending}
              done={done.labelAt("save")}
              pendingLabel={<FormattedMessage {...loopsConnectionPanelMessages.saving} />}
              disabled={!canSave}
              onClick={() => {
                if (!trimmedApiKey) {
                  return;
                }
                saveConnection.mutate({ secret: trimmedApiKey });
              }}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...loopsConnectionPanelMessages.save} />
            </Button>
          </Row>
        ) : null}
      </Box>
    </CollapsibleIntegrationRow>
  );
}
