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
import { EyeIcon, EyeSlashIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ITERABLE_PIPES_SLUG,
  ITERABLE_REGIONS,
  iterableRegionOptionLabel,
  isIterableRegion,
  type IterableRegion,
} from "@/lib/iterable/constants";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";

import { iterableConnectionPanelMessages } from "./iterable-connection-panel.messages";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { CollapsibleIntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";

export function IterableConnectionPanel({
  organizationSlug,
  disabled,
  isLast = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
  isLast?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const apiKeyFieldId = useId();
  const regionFieldId = useId();
  const [expanded, setExpanded] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<IterableRegion | null>(null);
  const statusQuery = usePipesStatus(organizationSlug, ITERABLE_PIPES_SLUG, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, ITERABLE_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Iterable";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;

  const settingsQuery = useQuery({
    queryKey: ["iterable", organizationSlug],
    enabled: expanded && isConnected && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { settings } = await goSvcClient.marketing
        .settings(organizationSlug, ITERABLE_PIPES_SLUG, { signal })
        .catch(() => {
          throw new Error(intl.formatMessage(iterableConnectionPanelMessages.loadFailed));
        });
      const region = settings?.region;
      return { region: region && isIterableRegion(region) ? region : null };
    },
  });

  useEffect(() => {
    if (!settingsQuery.data?.region) {
      return;
    }
    setSelectedRegion(settingsQuery.data.region);
  }, [settingsQuery.data?.region]);

  const disconnect = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, ITERABLE_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(iterableConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, ITERABLE_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["iterable", organizationSlug],
        }),
      ]);
      setApiKey("");
      setShowApiKey(false);
      setSelectedRegion(null);
      setExpanded(false);
      toast.success(intl.formatMessage(iterableConnectionPanelMessages.disconnectedToast));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(iterableConnectionPanelMessages.disconnectFailed),
      );
    },
  });

  const saveConnection = useMutation({
    mutationFn: async (payload: { region: IterableRegion; secret?: string }) => {
      try {
        await goSvcClient.marketing.saveSettings(organizationSlug, ITERABLE_PIPES_SLUG, payload);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(iterableConnectionPanelMessages.saveFailed)),
        );
      }
    },
    onSuccess: async () => {
      setApiKey("");
      setShowApiKey(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, ITERABLE_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["iterable", organizationSlug],
        }),
      ]);
      toast.success(intl.formatMessage(iterableConnectionPanelMessages.savedToast));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(iterableConnectionPanelMessages.saveFailed),
      );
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
          ? intl.formatMessage(iterableConnectionPanelMessages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
            : (summary?.detail ?? "")
      }
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/iterable-logo.png"} />}
      isConnected={isConnected}
      userIsAdmin={userCanManage}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={statusQuery.isLoading}
      isLast={isLast}
    >
      <Box display="grid" spacing="1.5u">
        {needsReauthorization ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...pipesConnectionPanelMessages.reconnectHint}
              values={{ providerName }}
            />
          </Text>
        ) : null}
        {isConnected && apiKeyLast4 ? (
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(iterableConnectionPanelMessages.tokenSuffix, {
              suffix: apiKeyLast4,
            })}
          </Text>
        ) : (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...iterableConnectionPanelMessages.connectIntro} />
          </Text>
        )}
        <Field>
          <FieldLabel htmlFor={apiKeyFieldId}>
            <FormattedMessage {...iterableConnectionPanelMessages.apiKeyLabel} />
          </FieldLabel>
          <Box position="relative">
            <Input
              id={apiKeyFieldId}
              type={showApiKey ? "text" : "password"}
              autoComplete="off"
              value={apiKey}
              disabled={!userCanManage || saveConnection.isPending}
              onChange={(event) => setApiKey(event.target.value)}
              className="pe-9"
            />
            <Button
              variant="quiet"
              size="icon-xs"
              onClick={() => setShowApiKey((current) => !current)}
              disabled={!userCanManage || saveConnection.isPending}
              className="absolute inset-y-0 end-2 my-auto"
              aria-label={intl.formatMessage(
                showApiKey
                  ? iterableConnectionPanelMessages.hideApiKeyAriaLabel
                  : iterableConnectionPanelMessages.showApiKeyAriaLabel,
              )}
            >
              {showApiKey ? <EyeSlashIcon className="size-4" /> : <EyeIcon className="size-4" />}
            </Button>
          </Box>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...(isConnected
                ? iterableConnectionPanelMessages.apiKeyRotateHint
                : iterableConnectionPanelMessages.apiKeyHint)}
            />
          </Text>
        </Field>
        <Field>
          <FieldTitle id={regionFieldId}>
            <FormattedMessage {...iterableConnectionPanelMessages.regionLabel} />
          </FieldTitle>
          <SegmentedControl
            aria-labelledby={regionFieldId}
            variant="outline"
            value={selectedRegion}
            disabled={!userCanManage || saveConnection.isPending}
            onValueChange={setSelectedRegion}
          >
            {ITERABLE_REGIONS.map((region) => (
              <SegmentedControlItem key={region} value={region}>
                {iterableRegionOptionLabel(region)}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...iterableConnectionPanelMessages.regionHint} />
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
                  <FormattedMessage {...iterableConnectionPanelMessages.disconnecting} />
                }
                disabled={saveConnection.isPending}
                onClick={() => disconnect.mutate()}
              >
                <FormattedMessage {...iterableConnectionPanelMessages.disconnect} />
              </Button>
            ) : null}
            <Button
              type="button"
              pending={saveConnection.isPending}
              pendingLabel={<FormattedMessage {...iterableConnectionPanelMessages.saving} />}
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
              <FormattedMessage {...iterableConnectionPanelMessages.save} />
            </Button>
          </Row>
        ) : null}
      </Box>
    </CollapsibleIntegrationRow>
  );
}
