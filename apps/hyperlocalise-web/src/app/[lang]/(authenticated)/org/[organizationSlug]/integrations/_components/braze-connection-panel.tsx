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
import { CaretUpDownIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Field, FieldControl, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  BRAZE_PIPES_SLUG,
  brazeRestEndpointOptionLabel,
  filterBrazeRestEndpoints,
  isBrazeRestEndpoint,
  type BrazeRestEndpoint,
} from "@/lib/braze/constants";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";

import { brazeConnectionPanelMessages } from "./braze-connection-panel.messages";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { CollapsibleIntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";

export function BrazeConnectionPanel({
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
  const [selectedEndpoint, setSelectedEndpoint] = useState<BrazeRestEndpoint | null>(null);
  const statusQuery = usePipesStatus(organizationSlug, BRAZE_PIPES_SLUG, expanded);
  const summary = useMemo(() => resolveWorkspaceIntegrationSummary(intl, BRAZE_PIPES_SLUG), [intl]);
  const providerName = summary?.name ?? "Braze";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;

  const settingsQuery = useQuery({
    queryKey: ["braze", organizationSlug],
    enabled: expanded && isConnected && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { settings } = await goSvcClient.marketing
        .settings(organizationSlug, BRAZE_PIPES_SLUG, { signal })
        .catch(() => {
          throw new Error(intl.formatMessage(brazeConnectionPanelMessages.loadFailed));
        });
      const restEndpoint = settings?.restEndpoint;
      return {
        restEndpoint: restEndpoint && isBrazeRestEndpoint(restEndpoint) ? restEndpoint : null,
      };
    },
  });

  useEffect(() => {
    if (!settingsQuery.data?.restEndpoint) {
      return;
    }
    setSelectedEndpoint(settingsQuery.data.restEndpoint);
  }, [settingsQuery.data?.restEndpoint]);

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, BRAZE_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(brazeConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, BRAZE_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["braze", organizationSlug],
        }),
      ]);
      setApiKey("");
      setSelectedEndpoint(null);
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(brazeConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const saveConnection = useMutation({
    onMutate: failure.clear,
    mutationFn: async (payload: { restEndpoint: BrazeRestEndpoint; secret?: string }) => {
      try {
        await goSvcClient.marketing.saveSettings(organizationSlug, BRAZE_PIPES_SLUG, payload);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(brazeConnectionPanelMessages.saveFailed)),
        );
      }
    },
    onSuccess: async () => {
      setApiKey("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, BRAZE_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["braze", organizationSlug],
        }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(brazeConnectionPanelMessages.saveFailed), error);
    },
  });

  const trimmedApiKey = apiKey.trim();
  const savedEndpoint = settingsQuery.data?.restEndpoint ?? null;
  const canSave =
    userCanManage &&
    selectedEndpoint != null &&
    !goSvcLoading &&
    !saveConnection.isPending &&
    (trimmedApiKey.length > 0 || (isConnected && selectedEndpoint !== savedEndpoint));

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={
        statusQuery.isError
          ? intl.formatMessage(brazeConnectionPanelMessages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
            : (summary?.detail ?? "")
      }
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/braze-logo.svg"} />}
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
            {intl.formatMessage(brazeConnectionPanelMessages.tokenSuffix, {
              suffix: apiKeyLast4,
            })}
          </Text>
        ) : (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...brazeConnectionPanelMessages.connectIntro} />
          </Text>
        )}
        <Field>
          <FieldLabel htmlFor={apiKeyFieldId}>
            <FormattedMessage {...brazeConnectionPanelMessages.apiKeyLabel} />
          </FieldLabel>
          <PasswordInput
            id={apiKeyFieldId}
            autoComplete="off"
            value={apiKey}
            disabled={!userCanManage || saveConnection.isPending}
            onChange={(event) => setApiKey(event.target.value)}
            showLabel={intl.formatMessage(brazeConnectionPanelMessages.showApiKeyAriaLabel)}
            hideLabel={intl.formatMessage(brazeConnectionPanelMessages.hideApiKeyAriaLabel)}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(isConnected
                ? brazeConnectionPanelMessages.apiKeyRotateHint
                : brazeConnectionPanelMessages.apiKeyHint)}
            />
          </Text>
        </Field>
        <Field>
          <FieldLabel>
            <FormattedMessage {...brazeConnectionPanelMessages.clusterLabel} />
          </FieldLabel>
          <BrazeRestEndpointSelect
            value={selectedEndpoint}
            disabled={!userCanManage || saveConnection.isPending}
            onValueChange={setSelectedEndpoint}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage {...brazeConnectionPanelMessages.clusterHint} />
          </Text>
        </Field>
        {userCanManage ? (
          <Row spacing="1u" alignX="end" wrap="wrap" constrainChildren={false} width="auto">
            {isConnected ? (
              <Button
                type="button"
                variant="ghost"
                pending={disconnect.isPending}
                pendingLabel={<FormattedMessage {...brazeConnectionPanelMessages.disconnecting} />}
                disabled={saveConnection.isPending}
                onClick={() => disconnect.mutate()}
              >
                <FormattedMessage {...brazeConnectionPanelMessages.disconnect} />
              </Button>
            ) : null}
            <Button
              type="button"
              pending={saveConnection.isPending}
              done={done.labelAt("save")}
              pendingLabel={<FormattedMessage {...brazeConnectionPanelMessages.saving} />}
              disabled={!canSave}
              onClick={() => {
                if (!selectedEndpoint) {
                  return;
                }
                saveConnection.mutate({
                  restEndpoint: selectedEndpoint,
                  ...(trimmedApiKey ? { secret: trimmedApiKey } : {}),
                });
              }}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...brazeConnectionPanelMessages.save} />
            </Button>
          </Row>
        ) : null}
      </Box>
    </CollapsibleIntegrationRow>
  );
}

function BrazeRestEndpointSelect({
  value,
  disabled,
  onValueChange,
}: {
  value: BrazeRestEndpoint | null;
  disabled?: boolean;
  onValueChange: (value: BrazeRestEndpoint) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = useMemo(() => filterBrazeRestEndpoints(search), [search]);
  const searchPlaceholder = intl.formatMessage(
    brazeConnectionPanelMessages.clusterSearchPlaceholder,
  );

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearch("");
        }
      }}
    >
      <PopoverTrigger
        render={
          <FieldControl
            render={
              <Button
                type="button"
                variant="field"
                disabled={disabled}
                aria-expanded={open}
                aria-haspopup="listbox"
                width="full"

                height="content"
              />
            }
          />
        }
      >
        <span className="min-w-0 flex-1 whitespace-normal text-start">
          {value
            ? brazeRestEndpointOptionLabel(value)
            : intl.formatMessage(brazeConnectionPanelMessages.clusterPlaceholder)}
        </span>
        <CaretUpDownIcon data-icon="inline-end" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" width="anchor" padding="0" sideOffset={4}>
        <Command filter={false} query={search} onQueryChange={setSearch}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandGroup>
              {options.map((endpoint) => (
                <CommandItem
                  key={endpoint}
                  value={endpoint}
                  checked={value === endpoint}
                  onSelect={() => {
                    onValueChange(endpoint);
                    setOpen(false);
                    setSearch("");
                  }}
                >
                  <span className="whitespace-normal">
                    {brazeRestEndpointOptionLabel(endpoint)}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...brazeConnectionPanelMessages.clusterEmpty} />
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
