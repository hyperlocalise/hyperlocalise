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
import { useEffect, useId, useMemo, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PasswordInput } from "@/components/ui/password-input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  CUSTOMER_IO_PIPES_SLUG,
  CUSTOMER_IO_REGIONS,
  customerIoRegionOptionLabel,
  isCustomerIoRegion,
  type CustomerIoRegion,
} from "@/lib/customer-io/constants";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";

import { customerIoConnectionPanelMessages } from "./customer-io-connection-panel.messages";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { CollapsibleIntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";

export function CustomerIoConnectionPanel({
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
  const regionFieldId = useId();
  const [expanded, setExpanded] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [selectedRegion, setSelectedRegion] = useState<CustomerIoRegion | null>(null);
  const statusQuery = usePipesStatus(organizationSlug, CUSTOMER_IO_PIPES_SLUG, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, CUSTOMER_IO_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Customer.io";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;

  const settingsQuery = useQuery({
    queryKey: ["customer-io", organizationSlug],
    enabled: expanded && isConnected && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { settings } = await goSvcClient.marketing
        .settings(organizationSlug, CUSTOMER_IO_PIPES_SLUG, { signal })
        .catch(() => {
          throw new Error(intl.formatMessage(customerIoConnectionPanelMessages.loadFailed));
        });
      const region = settings?.region;
      return { region: region && isCustomerIoRegion(region) ? region : null };
    },
  });

  useEffect(() => {
    if (!settingsQuery.data?.region) {
      return;
    }
    setSelectedRegion(settingsQuery.data.region);
  }, [settingsQuery.data?.region]);

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, CUSTOMER_IO_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(customerIoConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, CUSTOMER_IO_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["customer-io", organizationSlug],
        }),
      ]);
      setApiKey("");
      setSelectedRegion(null);
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(customerIoConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const saveConnection = useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: { region: CustomerIoRegion; secret?: string }) => {
      try {
        await goSvcClient.marketing.saveSettings(organizationSlug, CUSTOMER_IO_PIPES_SLUG, payload);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(customerIoConnectionPanelMessages.saveFailed),
          ),
        );
      }
    },
    onSuccess: async () => {
      setApiKey("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, CUSTOMER_IO_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["customer-io", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(customerIoConnectionPanelMessages.saveFailed), error);
    },
  });

  const trimmedApiKey = apiKey.trim();
  const savedRegion = settingsQuery.data?.region ?? null;
  const canSave =
    userCanManage &&
    selectedRegion != null &&
    !goSvcLoading &&
    !saveConnection.isPending &&
    (trimmedApiKey.length > 0 || (isConnected && selectedRegion !== savedRegion));

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={
        statusQuery.isError
          ? intl.formatMessage(customerIoConnectionPanelMessages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
            : (summary?.detail ?? "")
      }
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/customerio-logo.svg"} />}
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
            {intl.formatMessage(customerIoConnectionPanelMessages.tokenSuffix, {
              suffix: apiKeyLast4,
            })}
          </Text>
        ) : (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...customerIoConnectionPanelMessages.connectIntro} />
          </Text>
        )}
        <Field>
          <FieldLabel htmlFor={apiKeyFieldId}>
            <FormattedMessage {...customerIoConnectionPanelMessages.apiKeyLabel} />
          </FieldLabel>
          <PasswordInput
            id={apiKeyFieldId}
            autoComplete="off"
            value={apiKey}
            disabled={!userCanManage || saveConnection.isPending}
            onChange={(event) => setApiKey(event.target.value)}
            showLabel={intl.formatMessage(customerIoConnectionPanelMessages.showApiKeyAriaLabel)}
            hideLabel={intl.formatMessage(customerIoConnectionPanelMessages.hideApiKeyAriaLabel)}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(isConnected
                ? customerIoConnectionPanelMessages.apiKeyRotateHint
                : customerIoConnectionPanelMessages.apiKeyHint)}
            />
          </Text>
        </Field>
        <Field>
          <FieldTitle id={regionFieldId}>
            <FormattedMessage {...customerIoConnectionPanelMessages.regionLabel} />
          </FieldTitle>
          <SegmentedControl
            aria-labelledby={regionFieldId}
            variant="outline"
            value={selectedRegion}
            disabled={!userCanManage || saveConnection.isPending}
            onValueChange={setSelectedRegion}
          >
            {CUSTOMER_IO_REGIONS.map((region) => (
              <SegmentedControlItem key={region} value={region}>
                {customerIoRegionOptionLabel(region)}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <Text size="small" tone="subtle">
            <FormattedMessage {...customerIoConnectionPanelMessages.regionHint} />
          </Text>
        </Field>
        {userCanManage ? (
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            {isConnected ? (
              <Button
                type="button"
                variant="ghost"
                pending={disconnect.isPending}
                pendingLabel={
                  <FormattedMessage {...customerIoConnectionPanelMessages.disconnecting} />
                }
                disabled={saveConnection.isPending}
                onClick={() => disconnect.mutate()}
              >
                <FormattedMessage {...customerIoConnectionPanelMessages.disconnect} />
              </Button>
            ) : null}
            <Button
              type="button"
              pending={saveConnection.isPending}
              done={done.labelAt("save")}
              pendingLabel={<FormattedMessage {...customerIoConnectionPanelMessages.saving} />}
              disabled={!canSave}
              onClick={() => {
                if (!selectedRegion) {
                  return;
                }
                saveConnection.mutate({
                  region: selectedRegion,
                  ...(trimmedApiKey ? { secret: trimmedApiKey } : {}),
                });
              }}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...customerIoConnectionPanelMessages.save} />
            </Button>
          </Row>
        ) : null}
      </Box>
    </CollapsibleIntegrationRow>
  );
}
