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
import { ArrowUpRightIcon, EyeIcon, EyeSlashIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cmsErrorMessage } from "@/lib/go-svc/go-svc-cms-api";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import {
  isPipesProviderConnectable,
  supportsPipesApiKey,
  supportsPipesOAuth,
} from "@/lib/pipes/availability";
import {
  isSanityAuthMode,
  SANITY_AUTH_MODE_API_TOKEN,
  SANITY_AUTH_MODE_OAUTH,
  type SanityAuthMode,
} from "@/lib/sanity/auth-mode";
import { SANITY_PIPES_SLUG } from "@/lib/sanity/constants";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { CollapsibleIntegrationRow, IntegrationRowFrame } from "./integration-row";
import { integrationRowMessages } from "./integration-row.messages";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { sanityConnectionPanelMessages } from "./sanity-connection-panel.messages";
import { usePipesProviderAvailability, usePipesStatus } from "./pipes-connection-panel";

export function SanityConnectionPanel({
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
  const authMethodFieldId = useId();
  const apiTokenFieldId = useId();
  const [expanded, setExpanded] = useState(false);
  const [authMode, setAuthMode] = useState<SanityAuthMode>(SANITY_AUTH_MODE_OAUTH);
  const [apiToken, setApiToken] = useState("");
  const [showApiToken, setShowApiToken] = useState(false);
  const availabilityQuery = usePipesProviderAvailability(organizationSlug, SANITY_PIPES_SLUG);
  const pipesAvailability = availabilityQuery.data;
  const pipesConnectable = pipesAvailability
    ? isPipesProviderConnectable(pipesAvailability)
    : false;
  const oauthSupported = pipesAvailability ? supportsPipesOAuth(pipesAvailability) : false;
  const apiKeySupported = pipesAvailability ? supportsPipesApiKey(pipesAvailability) : true;
  const shouldLoadPipesStatus = availabilityQuery.isSuccess;
  const statusQuery = usePipesStatus(
    organizationSlug,
    SANITY_PIPES_SLUG,
    expanded,
    shouldLoadPipesStatus,
  );
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, SANITY_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Sanity";
  const userCanManage = !disabled;
  const showAuthMethodSelect = userCanManage && oauthSupported && apiKeySupported;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;
  const showConnectedDetails = isConnected && !needsReauthorization;
  const isOAuthConnected = showConnectedDetails && !apiKeyLast4;
  const isApiTokenConnected = showConnectedDetails && Boolean(apiKeyLast4);
  const effectiveAuthMode: SanityAuthMode =
    oauthSupported && apiKeySupported
      ? authMode
      : !oauthSupported && apiKeySupported
        ? SANITY_AUTH_MODE_API_TOKEN
        : oauthSupported && !apiKeySupported
          ? SANITY_AUTH_MODE_OAUTH
          : authMode;
  const isOAuthMode = effectiveAuthMode === SANITY_AUTH_MODE_OAUTH;
  const isApiTokenMode = effectiveAuthMode === SANITY_AUTH_MODE_API_TOKEN;
  const trimmedApiToken = apiToken.trim();
  const authModeLabel = isOAuthMode
    ? intl.formatMessage(sanityConnectionPanelMessages.oauthMethodOption)
    : intl.formatMessage(sanityConnectionPanelMessages.apiTokenMethodOption);
  const showComingSoon =
    availabilityQuery.isSuccess && !pipesConnectable && !isConnected && !statusQuery.isLoading;

  const projectsQuery = useQuery({
    queryKey: ["sanity-projects", organizationSlug],
    enabled: expanded && showConnectedDetails && !goSvcLoading,
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.cms.listSanityProjects(organizationSlug, { signal });
        return body.projects;
      } catch {
        throw new Error("Failed to load Sanity projects");
      }
    },
  });
  const projects = projectsQuery.data ?? [];

  useEffect(() => {
    if (!expanded) {
      return;
    }
    if (apiKeyLast4) {
      setAuthMode(SANITY_AUTH_MODE_API_TOKEN);
    } else if (showConnectedDetails && oauthSupported) {
      setAuthMode(SANITY_AUTH_MODE_OAUTH);
    } else if (!oauthSupported && apiKeySupported) {
      setAuthMode(SANITY_AUTH_MODE_API_TOKEN);
    }
  }, [expanded, apiKeyLast4, showConnectedDetails, oauthSupported, apiKeySupported]);

  useEffect(() => {
    if (!availabilityQuery.isSuccess) {
      return;
    }
    if (!oauthSupported && authMode === SANITY_AUTH_MODE_OAUTH) {
      setAuthMode(SANITY_AUTH_MODE_API_TOKEN);
    }
  }, [availabilityQuery.isSuccess, oauthSupported, authMode]);

  const oauthConnect = useMutation({
    mutationFn: async () => {
      const fallback = intl.formatMessage(sanityConnectionPanelMessages.authorizeUrlFailedToast);
      let url = "";
      try {
        ({ url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, SANITY_PIPES_SLUG));
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, fallback));
      }
      if (url.trim().length === 0) {
        throw new Error(fallback);
      }
      return url;
    },
    onSuccess: (url) => {
      window.location.href = url;
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(sanityConnectionPanelMessages.authorizeUrlFailedToast),
      );
    },
  });

  const saveApiToken = useMutation({
    mutationFn: async (token: string) => {
      try {
        await goSvcClient.cms.saveSanityToken(organizationSlug, token);
      } catch (error) {
        throw new Error(
          cmsErrorMessage(
            error,
            intl.formatMessage(sanityConnectionPanelMessages.saveApiTokenFailed),
          ),
        );
      }
    },
    onSuccess: async () => {
      setApiToken("");
      setShowApiToken(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["pipes", organizationSlug, SANITY_PIPES_SLUG],
        }),
        queryClient.invalidateQueries({
          queryKey: ["pipes", "availability", organizationSlug, SANITY_PIPES_SLUG],
        }),
      ]);
      toast.success(intl.formatMessage(sanityConnectionPanelMessages.saveApiTokenSucceeded));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(sanityConnectionPanelMessages.saveApiTokenFailed),
      );
    },
  });

  const disconnect = useMutation({
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, SANITY_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(sanityConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, SANITY_PIPES_SLUG],
      });
      setApiToken("");
      setShowApiToken(false);
      setAuthMode(SANITY_AUTH_MODE_OAUTH);
      setExpanded(false);
      toast.success(intl.formatMessage(sanityConnectionPanelMessages.disconnectedToast));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : intl.formatMessage(sanityConnectionPanelMessages.disconnectFailed),
      );
    },
  });

  const description = statusQuery.isError
    ? intl.formatMessage(sanityConnectionPanelMessages.loadErrorDescription)
    : needsReauthorization
      ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
      : (summary?.detail ?? "");

  const canSaveApiToken =
    userCanManage &&
    apiKeySupported &&
    isApiTokenMode &&
    trimmedApiToken.length > 0 &&
    !goSvcLoading &&
    !saveApiToken.isPending;

  const rowIcon = useMemo(() => {
    if (summary?.logoSrc) {
      return <IntegrationLogo src={summary.logoSrc} muted={!isConnected} />;
    }
    if (summary?.icon) {
      return <SimpleBrandIcon icon={summary.icon} colored={isConnected} />;
    }
    return null;
  }, [summary?.logoSrc, summary?.icon, isConnected]);

  if (availabilityQuery.isLoading || (shouldLoadPipesStatus && statusQuery.isLoading)) {
    return (
      <CollapsibleIntegrationRow
        name={providerName}
        description={summary?.detail ?? ""}
        icon={rowIcon}
        isConnected={false}
        userIsAdmin={userCanManage}
        expanded={false}
        onExpandedChange={() => {}}
        isLoading
        isLast={isLast}
      />
    );
  }

  if (showComingSoon) {
    return (
      <IntegrationRowFrame
        open={false}
        highlighted={false}
        icon={rowIcon}
        iconMuted
        name={providerName}
        description={intl.formatMessage(sanityConnectionPanelMessages.comingSoonDescription)}
        showPanel={false}
        action={
          <Button type="button" variant="outline" size="sm" disabled>
            <FormattedMessage {...integrationRowMessages.comingSoon} />
          </Button>
        }
      />
    );
  }

  return (
    <CollapsibleIntegrationRow
      name={providerName}
      description={description}
      icon={rowIcon}
      isConnected={isConnected}
      userIsAdmin={userCanManage}
      expanded={expanded}
      onExpandedChange={setExpanded}
      isLoading={statusQuery.isLoading}
      isLast={isLast}
    >
      {statusQuery.isLoading ? (
        <Skeleton shape="control" height={16} />
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSaveApiToken) {
              saveApiToken.mutate(trimmedApiToken);
            }
          }}
        >
          {isOAuthConnected ? (
            <Box
              borderRadius="medium"
              border="standard"
              background="faint"
              padding="2u"
              textSize="small"
              display="flex"
              flexDirection="column"
              spacing="1u"
            >
              <Text weight="medium" tone="content" size="inherit">
                <FormattedMessage {...sanityConnectionPanelMessages.oauthConnectedTitle} />
              </Text>
              <Text size="small" tone="subtle" lineHeight="loose">
                <FormattedMessage {...sanityConnectionPanelMessages.oauthConnectedDescription} />
              </Text>
            </Box>
          ) : null}

          {isApiTokenConnected ? (
            <Box
              borderRadius="medium"
              border="standard"
              background="faint"
              padding="2u"
              textSize="small"
              display="flex"
              flexDirection="column"
              spacing="1u"
            >
              <Text weight="medium" tone="content" size="inherit">
                <FormattedMessage {...sanityConnectionPanelMessages.apiTokenConnectedTitle} />
              </Text>
              <Text size="small" tone="subtle" lineHeight="loose">
                {intl.formatMessage(sanityConnectionPanelMessages.tokenSuffix, {
                  suffix: apiKeyLast4 ?? "",
                })}
              </Text>
              <Text size="small" tone="subtle" lineHeight="loose">
                <FormattedMessage {...sanityConnectionPanelMessages.apiTokenConnectedDescription} />
              </Text>
            </Box>
          ) : null}

          {showConnectedDetails ? (
            <>
              <Text lineHeight="loose" size="small" tone="subtle">
                <FormattedMessage {...sanityConnectionPanelMessages.connectedDescription} />
              </Text>
              {projectsQuery.isPending ? <Skeleton height={4} width={32} /> : null}
              {projects.length > 0 ? (
                <Rows spacing="0.5u">
                  <Text size="xsmall" weight="medium" tone="content">
                    <FormattedMessage {...sanityConnectionPanelMessages.projectsLabel} />
                  </Text>
                  <List size="small" tone="content" spacing="0.25u">
                    {projects.map((project) => (
                      <ListItem key={project.id}>{project.displayName}</ListItem>
                    ))}
                  </List>
                </Rows>
              ) : projectsQuery.isSuccess ? (
                <Text size="xsmall" tone="subtle">
                  <FormattedMessage {...sanityConnectionPanelMessages.noProjects} />
                </Text>
              ) : null}
            </>
          ) : null}

          {!showConnectedDetails || needsReauthorization || isApiTokenConnected ? (
            <>
              {needsReauthorization ? (
                <Text lineHeight="loose" size="small" tone="subtle">
                  <FormattedMessage
                    {...pipesConnectionPanelMessages.reconnectHint}
                    values={{ providerName }}
                  />
                </Text>
              ) : null}

              {showAuthMethodSelect ? (
                <Field density="compact">
                  <FieldLabel htmlFor={authMethodFieldId}>
                    {intl.formatMessage(sanityConnectionPanelMessages.authenticationMethodLabel)}
                  </FieldLabel>
                  <FieldDescription>
                    <FormattedMessage
                      {...sanityConnectionPanelMessages.authenticationMethodDescription}
                    />
                  </FieldDescription>
                  <Select
                    value={authMode}
                    onValueChange={(value) => {
                      if (value != null && isSanityAuthMode(value)) {
                        setAuthMode(value);
                      }
                    }}
                  >
                    <SelectTrigger id={authMethodFieldId} width="full">
                      <SelectValue aria-label={authModeLabel}>{authModeLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {oauthSupported ? (
                        <SelectItem value={SANITY_AUTH_MODE_OAUTH}>
                          {intl.formatMessage(sanityConnectionPanelMessages.oauthMethodOption)}
                        </SelectItem>
                      ) : null}
                      {apiKeySupported ? (
                        <SelectItem value={SANITY_AUTH_MODE_API_TOKEN}>
                          {intl.formatMessage(sanityConnectionPanelMessages.apiTokenMethodOption)}
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}

              {isOAuthMode && oauthSupported && !isOAuthConnected ? (
                <>
                  <Text lineHeight="loose" size="small" tone="subtle">
                    <FormattedMessage {...sanityConnectionPanelMessages.oauthConnectIntro} />
                  </Text>
                  {userCanManage ? (
                    <Button
                      type="button"
                      onClick={() => oauthConnect.mutate()}
                      pending={oauthConnect.isPending}
                      pendingLabel={
                        <FormattedMessage
                          {...sanityConnectionPanelMessages.oauthConnectingButton}
                        />
                      }
                      disabled={!pipesConnectable}
                      width="content"
                    >
                      <FormattedMessage {...sanityConnectionPanelMessages.oauthConnectButton} />
                      <ArrowUpRightIcon className="size-3.5" />
                    </Button>
                  ) : null}
                </>
              ) : null}

              {isApiTokenMode && apiKeySupported ? (
                <>
                  {!isApiTokenConnected ? (
                    <Text lineHeight="loose" size="small" tone="subtle">
                      <FormattedMessage {...sanityConnectionPanelMessages.apiTokenConnectIntro} />
                    </Text>
                  ) : null}
                  <Field density="compact">
                    <FieldLabel htmlFor={apiTokenFieldId}>
                      {intl.formatMessage(sanityConnectionPanelMessages.apiTokenLabel)}
                    </FieldLabel>
                    <Box position="relative">
                      <Input
                        id={apiTokenFieldId}
                        data-testid="sanity-api-token-input"
                        type={showApiToken ? "text" : "password"}
                        autoComplete="off"
                        value={apiToken}
                        disabled={!userCanManage || saveApiToken.isPending}
                        onChange={(event) => setApiToken(event.target.value)}
                        className="pe-9"
                      />
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-xs"
                        onClick={() => setShowApiToken((current) => !current)}
                        disabled={!userCanManage || saveApiToken.isPending}
                        className="absolute inset-y-0 end-2 my-auto"
                        aria-label={intl.formatMessage(
                          showApiToken
                            ? sanityConnectionPanelMessages.hideApiTokenAriaLabel
                            : sanityConnectionPanelMessages.showApiTokenAriaLabel,
                        )}
                      >
                        {showApiToken ? (
                          <EyeSlashIcon className="size-4" />
                        ) : (
                          <EyeIcon className="size-4" />
                        )}
                      </Button>
                    </Box>
                    <FieldDescription>
                      <FormattedMessage
                        {...(isApiTokenConnected
                          ? sanityConnectionPanelMessages.apiTokenRotateHint
                          : sanityConnectionPanelMessages.apiTokenHint)}
                      />
                    </FieldDescription>
                  </Field>
                </>
              ) : null}
            </>
          ) : null}

          <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
            {userCanManage && isConnected ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => disconnect.mutate()}
                pending={disconnect.isPending}
                pendingLabel={<FormattedMessage {...sanityConnectionPanelMessages.disconnecting} />}
                disabled={saveApiToken.isPending}
              >
                <FormattedMessage {...sanityConnectionPanelMessages.disconnect} />
              </Button>
            ) : (
              <Box />
            )}
            <div className="flex flex-wrap gap-2 sm:ms-auto">
              {showConnectedDetails ? (
                <Button
                  type="button"
                  variant="outline"
                  render={<Link href={buildAutomationsPath(organizationSlug)} />}
                >
                  <FormattedMessage {...sanityConnectionPanelMessages.openAutomations} />
                </Button>
              ) : null}
              {userCanManage && isApiTokenMode && apiKeySupported ? (
                <Button
                  type="submit"
                  pending={saveApiToken.isPending}
                  pendingLabel={
                    <FormattedMessage {...sanityConnectionPanelMessages.savingApiToken} />
                  }
                  disabled={!canSaveApiToken}
                >
                  <FloppyDiskIcon data-icon="inline-start" />
                  <FormattedMessage {...sanityConnectionPanelMessages.saveApiToken} />
                </Button>
              ) : null}
            </div>
          </Row>
        </form>
      )}
    </CollapsibleIntegrationRow>
  );
}
