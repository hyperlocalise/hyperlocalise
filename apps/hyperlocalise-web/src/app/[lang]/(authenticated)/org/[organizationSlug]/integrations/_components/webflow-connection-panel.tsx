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

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cmsErrorMessage } from "@/lib/go-svc/go-svc-cms-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import { WEBFLOW_PIPES_SLUG } from "@/lib/webflow/constants";
import type { WebflowDiscoveryResult } from "@/lib/webflow/types";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

import { ConnectionDisconnectDialog } from "./connection-disconnect-dialog";
import { CollapsibleIntegrationRow } from "./integration-row";
import { webflowConnectionPanelMessages } from "./webflow-connection-panel.messages";

export function useWebflowConnections(organizationSlug: string) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: ["webflow-connections", organizationSlug],
    enabled: !loading,
    queryFn: async ({ signal }) => {
      try {
        const body = await client.cms.listWebflowConnections(organizationSlug, { signal });
        return body.webflowConnections;
      } catch {
        throw new Error(intl.formatMessage(webflowConnectionPanelMessages.fetchConnectionsFailed));
      }
    },
  });
}

export function WebflowConnectionPanel({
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
  const { client, loading: sessionLoading } = useGoSvcClient();
  const displayNameId = useId();
  const siteTokenId = useId();
  const [disconnecting, setDisconnecting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [displayName, setDisplayName] = useState("Webflow");
  const [siteToken, setSiteToken] = useState("");
  const [showSiteToken, setShowSiteToken] = useState(false);
  const [siteId, setSiteId] = useState("");
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [discovery, setDiscovery] = useState<WebflowDiscoveryResult | null>(null);

  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, WEBFLOW_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Webflow";

  const connectionsQuery = useWebflowConnections(organizationSlug);
  const connection = connectionsQuery.data?.[0] ?? null;
  const isConnected = Boolean(connection && connection.validationStatus === "valid");

  useEffect(() => {
    if (!connection) {
      return;
    }
    setDisplayName(connection.displayName);
    setSiteId(connection.siteId);
    setCollectionIds(connection.collectionIds ?? []);
  }, [connection]);

  const discoverMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const trimmedToken = siteToken.trim();
      try {
        const body = await client.cms.discoverWebflow(organizationSlug, {
          siteToken: trimmedToken || undefined,
          connectionId: trimmedToken ? undefined : connection?.id,
          siteId: siteId.trim() || undefined,
        });
        return body.webflowDiscovery;
      } catch {
        throw new Error(intl.formatMessage(webflowConnectionPanelMessages.discoverFailed));
      }
    },
    onSuccess: (result) => {
      setDiscovery(result);
      if (!siteId && result.site?.id) {
        setSiteId(result.site.id);
      }
      if (!displayName.trim() && result.site?.displayName) {
        setDisplayName(result.site.displayName);
      }
      if (!connection) {
        setCollectionIds(result.collections.map((collection) => collection.id));
      }
    },
    onError: (error) => {
      failure.show(intl.formatMessage(webflowConnectionPanelMessages.discoverFailed), error);
    },
  });

  const saveError = (error: unknown): Error => {
    const limitReached =
      error instanceof GoSvcClientError && error.code === "workspace_resource_limit_reached";
    return new Error(
      cmsErrorMessage(
        error,
        intl.formatMessage(
          limitReached
            ? webflowConnectionPanelMessages.saveLimitReached
            : webflowConnectionPanelMessages.saveFailed,
        ),
      ),
    );
  };

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const token = siteToken.trim();
      if (!connection && !token) {
        throw new Error("Site token is required");
      }
      if (!siteId.trim()) {
        throw new Error("Choose a site");
      }

      const fields = {
        displayName: displayName.trim() || "Webflow",
        siteId: siteId.trim(),
        collectionIds,
      };
      try {
        if (connection) {
          await client.cms.updateWebflowConnection(organizationSlug, connection.id, {
            ...fields,
            ...(token ? { siteToken: token } : {}),
          });
        } else {
          await client.cms.createWebflowConnection(organizationSlug, {
            ...fields,
            siteToken: token,
            enabled: true,
          });
        }
      } catch (error) {
        throw saveError(error);
      }
    },
    onSuccess: async () => {
      setSiteToken("");
      await queryClient.invalidateQueries({ queryKey: ["webflow-connections", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(webflowConnectionPanelMessages.saveFailed), error);
    },
  });

  const deleteMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      if (!connection) {
        return;
      }
      try {
        await client.cms.deleteWebflowConnection(organizationSlug, connection.id);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, ""), { cause: error });
      }
    },
    onSuccess: async () => {
      setDisconnecting(false);
      setDiscovery(null);
      setCollectionIds([]);
      await queryClient.invalidateQueries({ queryKey: ["webflow-connections", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const collections = discovery?.collections ?? [];
  const sites = discovery?.sites ?? [];
  // Discovery results are per-site. Only allow saving once the loaded
  // collections were discovered for the currently selected site, so picking
  // a different site forces a re-discover before save.
  const trimmedSiteId = siteId.trim();
  const canSave =
    discovery !== null && trimmedSiteId !== "" && discovery.site?.id === trimmedSiteId;

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={
        connectionsQuery.isError
          ? intl.formatMessage(webflowConnectionPanelMessages.fetchConnectionsFailed)
          : (summary?.detail ?? "")
      }
      loadFailed={connectionsQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={
        summary?.logoSrc ? (
          <IntegrationLogo src={summary.logoSrc} muted={!isConnected} />
        ) : summary?.icon ? (
          <SimpleBrandIcon icon={summary.icon} colored={isConnected} />
        ) : null
      }
      isConnected={isConnected}
      userIsAdmin={!disabled}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={connectionsQuery.isPending}
      isLast={isLast}
    >
      <Box display="flex" flexDirection="column" spacing="2u" padding="2u" paddingTop="0">
        {connection?.validationStatus === "invalid" && connection.validationMessage ? (
          <Badge variant="destructive">{connection.validationMessage}</Badge>
        ) : null}
        {connection?.maskedTokenSuffix ? (
          <Text tone="subtle" size="small">
            <FormattedMessage
              {...webflowConnectionPanelMessages.maskedToken}
              values={{ suffix: connection.maskedTokenSuffix }}
            />
          </Text>
        ) : null}

        <Field>
          <FieldLabel htmlFor={displayNameId}>
            <FormattedMessage {...webflowConnectionPanelMessages.displayNameLabel} />
          </FieldLabel>
          <Input
            id={displayNameId}
            value={displayName}
            disabled={disabled}
            onChange={(event) => setDisplayName(event.currentTarget.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={siteTokenId}>
            <FormattedMessage {...webflowConnectionPanelMessages.siteTokenLabel} />
          </FieldLabel>
          <FieldDescription>
            <FormattedMessage {...webflowConnectionPanelMessages.siteTokenDescription} />
          </FieldDescription>
          <Row spacing="1u" width="auto">
            <Input
              id={siteTokenId}
              type={showSiteToken ? "text" : "password"}
              value={siteToken}
              disabled={disabled}
              autoComplete="off"
              onChange={(event) => {
                setSiteToken(event.currentTarget.value);
                setDiscovery(null);
              }}
              placeholder={
                connection
                  ? intl.formatMessage(webflowConnectionPanelMessages.siteTokenKeepPlaceholder)
                  : undefined
              }
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled}
              aria-label={intl.formatMessage(
                showSiteToken
                  ? webflowConnectionPanelMessages.hideToken
                  : webflowConnectionPanelMessages.showToken,
              )}
              onClick={() => setShowSiteToken((current) => !current)}
            >
              {showSiteToken ? <EyeSlashIcon /> : <EyeIcon />}
            </Button>
          </Row>
        </Field>

        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || sessionLoading || discoverMutation.isPending}
            onClick={() => discoverMutation.mutate()}
          >
            <FormattedMessage {...webflowConnectionPanelMessages.testDiscover} />
          </Button>
        </Row>

        {discovery && sites.length === 0 ? (
          <Text tone="critical" size="small" role="alert">
            <FormattedMessage
              {...(discovery.scopes.sitesRead
                ? webflowConnectionPanelMessages.noSites
                : webflowConnectionPanelMessages.tokenRejected)}
            />
          </Text>
        ) : null}

        {sites.length > 0 ? (
          <Field>
            <FieldLabel>
              <FormattedMessage {...webflowConnectionPanelMessages.siteLabel} />
            </FieldLabel>
            <Select
              value={siteId}
              disabled={disabled}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                setSiteId(value);
                setCollectionIds([]);
                // Collections belong to the previously discovered site. Clear
                // them (keeping the site list) so a stale collection cannot be
                // saved against the new site before re-discovering.
                setDiscovery((previous) =>
                  previous ? { ...previous, site: null, collections: [] } : previous,
                );
              }}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={intl.formatMessage(webflowConnectionPanelMessages.selectSite)}
                >
                  {sites.find((site) => site.id === siteId)?.displayName}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sites.map((site) => (
                  <SelectItem key={site.id} value={site.id}>
                    {site.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}

        {collections.length > 0 ? (
          <FieldSet density="compact">
            <FieldLegend variant="label">
              <FormattedMessage {...webflowConnectionPanelMessages.collectionsLabel} />
            </FieldLegend>
            <ScrollArea overscroll="contain" maxHeight="small" frame="outline">
              <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
                {collections.map((collection) => {
                  const checked = collectionIds.includes(collection.id);
                  return (
                    <label key={collection.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(next) => {
                          setCollectionIds((current) =>
                            next === true
                              ? [...current, collection.id]
                              : current.filter((id) => id !== collection.id),
                          );
                        }}
                      />
                      <Text tagName="span" size="inherit">
                        {collection.displayName}{" "}
                        <Text tagName="span" tone="subtle" size="inherit">
                          ({collection.slug})
                        </Text>
                      </Text>
                    </label>
                  );
                })}
              </Box>
            </ScrollArea>
          </FieldSet>
        ) : null}

        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          {canSave ? (
            <Button
              type="button"
              disabled={disabled || sessionLoading || saveMutation.isPending}
              done={done.labelAt("save")}
              onClick={() => saveMutation.mutate()}
            >
              <FloppyDiskIcon />
              <FormattedMessage {...webflowConnectionPanelMessages.saveConnection} />
            </Button>
          ) : null}
          {connection ? (
            <Button
              type="button"
              variant="outline"
              disabled={disabled || sessionLoading || deleteMutation.isPending}
              onClick={() => setDisconnecting(true)}
            >
              <FormattedMessage {...webflowConnectionPanelMessages.disconnect} />
            </Button>
          ) : null}
        </Row>
      </Box>
      <ConnectionDisconnectDialog
        name={disconnecting ? (connection?.displayName ?? null) : null}
        service="Webflow"
        description={<FormattedMessage {...webflowConnectionPanelMessages.disconnectBody} />}
        warning={<FormattedMessage {...webflowConnectionPanelMessages.disconnectWarning} />}
        pending={deleteMutation.isPending}
        error={deleteMutation.error}
        onClose={() => {
          setDisconnecting(false);
          deleteMutation.reset();
        }}
        onConfirm={() => deleteMutation.mutate()}
      />
    </CollapsibleIntegrationRow>
  );
}
