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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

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
import {
  STORYBLOK_PIPES_SLUG,
  STORYBLOK_REGIONS,
  type StoryblokRegion,
} from "@/lib/storyblok/constants";
import type { StoryblokDiscoveryResult } from "@/lib/storyblok/types";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

import { ConnectionDisconnectDialog } from "./connection-disconnect-dialog";
import { CollapsibleIntegrationRow } from "./integration-row";
import { storyblokConnectionPanelMessages as messages } from "./storyblok-connection-panel.messages";

const REGION_LABELS: Record<StoryblokRegion, MessageDescriptor> = {
  eu: messages.regionEu,
  us: messages.regionUs,
  ca: messages.regionCa,
  ap: messages.regionAp,
  cn: messages.regionCn,
};

export function useStoryblokConnections(organizationSlug: string) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: ["storyblok-connections", organizationSlug],
    enabled: !loading,
    queryFn: async ({ signal }) => {
      try {
        const body = await client.cms.listStoryblokConnections(organizationSlug, { signal });
        return body.storyblokConnections;
      } catch {
        throw new Error(intl.formatMessage(messages.fetchConnectionsFailed));
      }
    },
  });
}

export function StoryblokConnectionPanel({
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
  const accessTokenId = useId();
  const [disconnecting, setDisconnecting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [displayName, setDisplayName] = useState("Storyblok");
  const [region, setRegion] = useState<StoryblokRegion>("eu");
  const [accessToken, setAccessToken] = useState("");
  const [showAccessToken, setShowAccessToken] = useState(false);
  const [spaceId, setSpaceId] = useState("");
  const [folderSlugs, setFolderSlugs] = useState<string[]>([]);
  const [discovery, setDiscovery] = useState<StoryblokDiscoveryResult | null>(null);

  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, STORYBLOK_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Storyblok";

  const connectionsQuery = useStoryblokConnections(organizationSlug);
  const connection = connectionsQuery.data?.[0] ?? null;
  const isConnected = Boolean(connection && connection.validationStatus === "valid");

  useEffect(() => {
    if (!connection) {
      return;
    }
    setDisplayName(connection.displayName);
    setRegion(connection.region);
    setSpaceId(connection.spaceId);
    setFolderSlugs(connection.folderSlugs ?? []);
  }, [connection]);

  const discoverMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async (input: { spaceId?: string }) => {
      const trimmedToken = accessToken.trim();
      try {
        const body = await client.cms.discoverStoryblok(organizationSlug, {
          region,
          accessToken: trimmedToken || undefined,
          connectionId: trimmedToken ? undefined : connection?.id,
          spaceId: input.spaceId?.trim() || undefined,
        });
        return body.storyblokDiscovery;
      } catch (error) {
        throw new Error(cmsErrorMessage(error, intl.formatMessage(messages.discoverFailed)));
      }
    },
    onSuccess: (result) => {
      setDiscovery(result);
      if (result.space?.id) {
        setSpaceId(result.space.id);
        if ((!displayName.trim() || displayName === "Storyblok") && result.space.name) {
          setDisplayName(result.space.name);
        }
      }
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.discoverFailed), error);
    },
  });

  const saveMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const token = accessToken.trim();
      if (!connection && !token) {
        throw new Error(intl.formatMessage(messages.tokenRequired));
      }
      if (!spaceId.trim()) {
        throw new Error(intl.formatMessage(messages.spaceRequired));
      }
      const fields = {
        displayName: displayName.trim() || "Storyblok",
        spaceId: spaceId.trim(),
        region,
        folderSlugs,
      };

      try {
        if (connection) {
          await client.cms.updateStoryblokConnection(organizationSlug, connection.id, {
            ...fields,
            ...(token ? { accessToken: token } : {}),
          });
        } else {
          await client.cms.createStoryblokConnection(organizationSlug, {
            ...fields,
            accessToken: token,
            enabled: true,
          });
        }
      } catch (error) {
        const limitReached =
          error instanceof GoSvcClientError && error.code === "workspace_resource_limit_reached";
        throw new Error(
          cmsErrorMessage(
            error,
            intl.formatMessage(limitReached ? messages.saveLimitReached : messages.saveFailed),
          ),
        );
      }
    },
    onSuccess: async () => {
      setAccessToken("");
      await queryClient.invalidateQueries({
        queryKey: ["storyblok-connections", organizationSlug],
      });
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  const deleteMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      if (!connection) {
        return;
      }
      try {
        await client.cms.deleteStoryblokConnection(organizationSlug, connection.id);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, ""), { cause: error });
      }
    },
    onSuccess: async () => {
      setDisconnecting(false);
      setDiscovery(null);
      setFolderSlugs([]);
      await queryClient.invalidateQueries({
        queryKey: ["storyblok-connections", organizationSlug],
      });
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
  });

  const spaces = discovery?.spaces ?? [];
  const folders = discovery?.folders ?? [];
  const languages = discovery?.space?.languages ?? [];
  // Folders and languages belong to the discovered space. Only allow saving
  // once discovery ran for the selected space and its plan allows export.
  const trimmedSpaceId = spaceId.trim();
  const discoveredSelectedSpace = discovery?.space?.id === trimmedSpaceId && trimmedSpaceId !== "";
  const canSave = discoveredSelectedSpace && Boolean(discovery?.translationExportAvailable);

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={
        connectionsQuery.isError
          ? intl.formatMessage(messages.fetchConnectionsFailed)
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
        {connection?.validationStatus !== "valid" && connection?.validationMessage ? (
          <Badge variant="destructive">{connection.validationMessage}</Badge>
        ) : null}
        {connection?.maskedTokenSuffix ? (
          <Text tone="subtle" size="small">
            <FormattedMessage
              {...messages.maskedToken}
              values={{ suffix: connection.maskedTokenSuffix }}
            />
          </Text>
        ) : null}

        <Field>
          <FieldLabel htmlFor={displayNameId}>
            <FormattedMessage {...messages.displayNameLabel} />
          </FieldLabel>
          <Input
            id={displayNameId}
            value={displayName}
            disabled={disabled}
            onChange={(event) => setDisplayName(event.currentTarget.value)}
          />
        </Field>

        <Field>
          <FieldLabel>
            <FormattedMessage {...messages.regionLabel} />
          </FieldLabel>
          <FieldDescription>
            <FormattedMessage {...messages.regionDescription} />
          </FieldDescription>
          <Select
            value={region}
            disabled={disabled}
            onValueChange={(value) => {
              if (!value) {
                return;
              }
              setRegion(value as StoryblokRegion);
              // A space is in one region only.
              setSpaceId("");
              setFolderSlugs([]);
              setDiscovery(null);
            }}
          >
            <SelectTrigger>
              <SelectValue>{intl.formatMessage(REGION_LABELS[region])}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STORYBLOK_REGIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  <FormattedMessage {...REGION_LABELS[option]} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor={accessTokenId}>
            <FormattedMessage {...messages.accessTokenLabel} />
          </FieldLabel>
          <FieldDescription>
            <FormattedMessage {...messages.accessTokenDescription} />
          </FieldDescription>
          <Row spacing="1u" width="auto">
            <Input
              id={accessTokenId}
              type={showAccessToken ? "text" : "password"}
              value={accessToken}
              disabled={disabled}
              autoComplete="off"
              onChange={(event) => {
                setAccessToken(event.currentTarget.value);
                setDiscovery(null);
              }}
              placeholder={
                connection ? intl.formatMessage(messages.accessTokenKeepPlaceholder) : undefined
              }
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled}
              aria-label={intl.formatMessage(
                showAccessToken ? messages.hideToken : messages.showToken,
              )}
              onClick={() => setShowAccessToken((current) => !current)}
            >
              {showAccessToken ? <EyeSlashIcon /> : <EyeIcon />}
            </Button>
          </Row>
        </Field>

        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || sessionLoading || discoverMutation.isPending}
            onClick={() => discoverMutation.mutate({ spaceId })}
          >
            <FormattedMessage {...messages.loadSpaces} />
          </Button>
        </Row>

        {spaces.length > 0 ? (
          <Field>
            <FieldLabel>
              <FormattedMessage {...messages.spaceLabel} />
            </FieldLabel>
            <Select
              value={spaceId}
              disabled={disabled || discoverMutation.isPending}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }
                setSpaceId(value);
                setFolderSlugs([]);
                discoverMutation.mutate({ spaceId: value });
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={intl.formatMessage(messages.spacePlaceholder)}>
                  {spaces.find((space) => space.id === spaceId)?.name}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {spaces.map((space) => (
                  <SelectItem key={space.id} value={space.id}>
                    {space.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}

        {discoveredSelectedSpace && !discovery?.translationExportAvailable ? (
          <Badge variant="destructive">
            <FormattedMessage {...messages.exportUnavailable} />
          </Badge>
        ) : null}

        {discoveredSelectedSpace ? (
          languages.length > 0 ? (
            <Text tone="subtle" size="small">
              <FormattedMessage
                {...messages.languagesLabel}
                values={{
                  languages: intl.formatList(
                    languages.map((language) => language.name || language.code),
                    { type: "conjunction" },
                  ),
                }}
              />
            </Text>
          ) : (
            <Text tone="subtle" size="small">
              <FormattedMessage {...messages.noLanguages} />
            </Text>
          )
        ) : null}

        {discoveredSelectedSpace && folders.length > 0 ? (
          <FieldSet density="compact">
            <FieldLegend variant="label">
              <FormattedMessage {...messages.foldersLabel} />
            </FieldLegend>
            <FieldDescription>
              <FormattedMessage {...messages.foldersDescription} />
            </FieldDescription>
            <ScrollArea overscroll="contain" maxHeight="small" frame="outline">
              <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
                {folders.map((folder) => {
                  const checked = folderSlugs.includes(folder.fullSlug);
                  return (
                    <label key={folder.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(next) => {
                          setFolderSlugs((current) =>
                            next === true
                              ? [...current, folder.fullSlug]
                              : current.filter((slug) => slug !== folder.fullSlug),
                          );
                        }}
                      />
                      <Text tagName="span" size="inherit">
                        {folder.name}{" "}
                        <Text tagName="span" tone="subtle" size="inherit">
                          ({folder.fullSlug})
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
              <FormattedMessage {...messages.saveConnection} />
            </Button>
          ) : null}
          {connection ? (
            <Button
              type="button"
              variant="outline"
              disabled={disabled || sessionLoading || deleteMutation.isPending}
              onClick={() => setDisconnecting(true)}
            >
              <FormattedMessage {...messages.disconnect} />
            </Button>
          ) : null}
        </Row>
      </Box>
      <ConnectionDisconnectDialog
        name={disconnecting ? (connection?.displayName ?? null) : null}
        service="Storyblok"
        description={<FormattedMessage {...messages.disconnectBody} />}
        warning={<FormattedMessage {...messages.disconnectWarning} />}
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
