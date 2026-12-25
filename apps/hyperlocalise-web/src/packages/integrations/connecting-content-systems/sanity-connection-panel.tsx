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
"use client";

import { useEffect, useId, useState, type ReactElement } from "react";
import { ArrowSquareOutIcon, FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import {
  isSanityAuthMode,
  SANITY_AUTH_MODE_API_TOKEN,
  SANITY_AUTH_MODE_OAUTH,
  type SanityAuthMode,
} from "@/lib/sanity/auth-mode";
import {
  CollapsibleIntegrationRow,
  IntegrationRow,
} from "@/packages/integrations/browsing-integrations/integration-row";
import { ReconnectHint } from "@/packages/integrations/browsing-integrations/reconnect-hint";
import { reconnectHintMessages } from "@/packages/integrations/browsing-integrations/reconnect-hint.messages";
import type { ConnectionPanelProps } from "@/packages/integrations/browsing-integrations/service-connection";

import { sanityConnectionPanelMessages as messages } from "./sanity-connection-panel.messages";

/** How this workspace can connect Sanity. */
export type SanityConnectionMethods = {
  /** False until Sanity is set up for sign-in. */
  canConnect: boolean;
  canSignIn: boolean;
  canUseToken: boolean;
};

/** Connects Sanity by signing in to it, or with an API token. */
export function SanityConnectionPanel({
  service,
  connection,
  syncs,
  methods: { canConnect, canSignIn, canUseToken },
  projects,
  canManage,
  isReady,
  expanded,
  automationsLink,
  onExpandedChange,
  onConnect,
  onSaveToken,
  onDisconnect,
}: ConnectionPanelProps & {
  methods: SanityConnectionMethods;
  /** The projects that the connection gives access to. */
  projects: { isPending: boolean; data?: readonly { id: string; displayName: string }[] };
  /** False while the app can't send yet, such as before the member's sign-in is loaded. */
  isReady: boolean;
  /** Opens the page where syncs are set up. */
  automationsLink: ReactElement;
  /** Opens the sign-in of Sanity. Rejects with the reason. */
  onConnect: () => Promise<void>;
  /** Rejects with the reason. */
  onSaveToken: (token: string) => Promise<void>;
  /** Rejects with the reason, if known. */
  onDisconnect: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const authMethodFieldId = useId();
  const apiTokenFieldId = useId();
  const [authMode, setAuthMode] = useState<SanityAuthMode>(SANITY_AUTH_MODE_OAUTH);
  const [apiToken, setApiToken] = useState("");
  const { isConnected, needsReauthorization, apiKeyLast4 } = connection;
  const showConnectedDetails = isConnected && !needsReauthorization;
  const isOAuthConnected = showConnectedDetails && !apiKeyLast4;
  const isApiTokenConnected = showConnectedDetails && Boolean(apiKeyLast4);
  const effectiveAuthMode: SanityAuthMode =
    canSignIn === canUseToken
      ? authMode
      : canSignIn
        ? SANITY_AUTH_MODE_OAUTH
        : SANITY_AUTH_MODE_API_TOKEN;
  const isOAuthMode = effectiveAuthMode === SANITY_AUTH_MODE_OAUTH;
  const isApiTokenMode = effectiveAuthMode === SANITY_AUTH_MODE_API_TOKEN;
  const trimmedApiToken = apiToken.trim();
  const authModeLabel = intl.formatMessage(
    isOAuthMode ? messages.oauthMethodOption : messages.apiTokenMethodOption,
  );
  const projectList = projects.data ?? [];

  useEffect(() => {
    if (!expanded) {
      return;
    }
    if (apiKeyLast4) {
      setAuthMode(SANITY_AUTH_MODE_API_TOKEN);
    } else if (showConnectedDetails) {
      setAuthMode(SANITY_AUTH_MODE_OAUTH);
    }
  }, [expanded, apiKeyLast4, showConnectedDetails]);

  const connect = useAction({
    onStart: failure.clear,
    run: () => onConnect(),
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.authorizeUrlFailedToast), error),
  });
  const saveApiToken = useAction({
    onStart: failure.clear,
    run: onSaveToken,
    onDone: () => {
      setApiToken("");
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onFail: (_token, error) => failure.show(intl.formatMessage(messages.saveApiTokenFailed), error),
  });
  const disconnect = useAction({
    onStart: failure.clear,
    run: () => onDisconnect(),
    onDone: () => {
      setApiToken("");
      setAuthMode(SANITY_AUTH_MODE_OAUTH);
      onExpandedChange(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.disconnectFailed), error),
  });
  const canSaveApiToken =
    canManage &&
    canUseToken &&
    isApiTokenMode &&
    trimmedApiToken.length > 0 &&
    isReady &&
    !saveApiToken.isPending;

  if (!canConnect && !isConnected && !connection.isLoading) {
    return (
      <IntegrationRow
        name={service.name}
        description={intl.formatMessage(messages.comingSoonDescription)}
        icon={service.logo}
        iconMuted
        action="coming-soon"
      />
    );
  }

  return (
    <CollapsibleIntegrationRow
      name={service.name}
      description={
        connection.isError
          ? intl.formatMessage(messages.loadErrorDescription)
          : needsReauthorization
            ? intl.formatMessage(reconnectHintMessages.reconnectHint, {
                providerName: service.name,
              })
            : service.detail
      }
      loadFailed={connection.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={service.logo}
      syncs={syncs}
      isConnected={isConnected}
      state={
        needsReauthorization
          ? apiKeyLast4
            ? "key-refused"
            : "sign-in-expired"
          : isConnected
            ? "connected"
            : null
      }
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      isLoading={connection.isLoading}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSaveApiToken) {
            saveApiToken.start(trimmedApiToken);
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
              <FormattedMessage {...messages.oauthConnectedTitle} />
            </Text>
            <Text size="small" tone="subtle" lineHeight="loose">
              <FormattedMessage {...messages.oauthConnectedDescription} />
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
              <FormattedMessage {...messages.apiTokenConnectedTitle} />
            </Text>
            <Text size="small" tone="subtle" lineHeight="loose">
              {intl.formatMessage(messages.tokenSuffix, {
                suffix: apiKeyLast4 ?? "",
              })}
            </Text>
            <Text size="small" tone="subtle" lineHeight="loose">
              <FormattedMessage {...messages.apiTokenConnectedDescription} />
            </Text>
          </Box>
        ) : null}

        {showConnectedDetails ? (
          <>
            <Text lineHeight="loose" size="small" tone="subtle">
              <FormattedMessage {...messages.connectedDescription} />
            </Text>
            {projects.isPending ? <Skeleton height={4} width={32} /> : null}
            {projectList.length > 0 ? (
              <Rows spacing="0.5u">
                <Text size="xsmall" weight="medium" tone="content">
                  <FormattedMessage {...messages.projectsLabel} />
                </Text>
                <List size="small" tone="content" spacing="0.25u">
                  {projectList.map((project) => (
                    <ListItem key={project.id}>{project.displayName}</ListItem>
                  ))}
                </List>
              </Rows>
            ) : projects.data ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.noProjects} />
              </Text>
            ) : null}
          </>
        ) : null}

        {!showConnectedDetails || needsReauthorization || isApiTokenConnected ? (
          <>
            {needsReauthorization ? <ReconnectHint name={service.name} /> : null}

            {canManage && canSignIn && canUseToken ? (
              <Field density="compact">
                <FieldLabel htmlFor={authMethodFieldId}>
                  {intl.formatMessage(messages.authenticationMethodLabel)}
                </FieldLabel>
                <FieldDescription>
                  <FormattedMessage {...messages.authenticationMethodDescription} />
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
                    {canSignIn ? (
                      <SelectItem value={SANITY_AUTH_MODE_OAUTH}>
                        {intl.formatMessage(messages.oauthMethodOption)}
                      </SelectItem>
                    ) : null}
                    {canUseToken ? (
                      <SelectItem value={SANITY_AUTH_MODE_API_TOKEN}>
                        {intl.formatMessage(messages.apiTokenMethodOption)}
                      </SelectItem>
                    ) : null}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}

            {isOAuthMode && canSignIn && !isOAuthConnected ? (
              <>
                <Text lineHeight="loose" size="small" tone="subtle">
                  <FormattedMessage {...messages.oauthConnectIntro} />
                </Text>
                {canManage ? (
                  <Button
                    type="button"
                    onClick={() => connect.start()}
                    pending={connect.isPending}
                    pendingLabel={<FormattedMessage {...messages.oauthConnectingButton} />}
                    disabled={!canConnect}
                    width="content"
                  >
                    <FormattedMessage {...messages.oauthConnectButton} />
                    <ArrowSquareOutIcon className="size-3.5" />
                  </Button>
                ) : null}
              </>
            ) : null}

            {isApiTokenMode && canUseToken ? (
              <>
                {!isApiTokenConnected ? (
                  <Text lineHeight="loose" size="small" tone="subtle">
                    <FormattedMessage {...messages.apiTokenConnectIntro} />
                  </Text>
                ) : null}
                <EditOnly>
                  <Field density="compact">
                    <FieldLabel htmlFor={apiTokenFieldId}>
                      {intl.formatMessage(messages.apiTokenLabel)}
                    </FieldLabel>
                    <PasswordInput
                      id={apiTokenFieldId}
                      data-testid="sanity-api-token-input"
                      autoComplete="off"
                      value={apiToken}
                      disabled={saveApiToken.isPending}
                      onChange={(event) => setApiToken(event.target.value)}
                      showLabel={intl.formatMessage(messages.showApiTokenAriaLabel)}
                      hideLabel={intl.formatMessage(messages.hideApiTokenAriaLabel)}
                    />
                    <FieldDescription>
                      <FormattedMessage
                        {...(isApiTokenConnected
                          ? messages.apiTokenRotateHint
                          : messages.apiTokenHint)}
                      />
                    </FieldDescription>
                  </Field>
                </EditOnly>
              </>
            ) : null}
          </>
        ) : null}

        <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
          {canManage && isConnected ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => disconnect.start()}
              pending={disconnect.isPending}
              pendingLabel={<FormattedMessage {...messages.disconnecting} />}
              disabled={saveApiToken.isPending}
            >
              <FormattedMessage {...messages.disconnect} />
            </Button>
          ) : (
            <Box />
          )}
          <div className="flex flex-wrap gap-2 sm:ms-auto">
            {showConnectedDetails ? (
              <Button type="button" variant="outline" render={automationsLink}>
                <FormattedMessage {...messages.openAutomations} />
              </Button>
            ) : null}
            {canManage && isApiTokenMode && canUseToken ? (
              <Button
                type="submit"
                pending={saveApiToken.isPending}
                done={done.labelAt("save")}
                pendingLabel={<FormattedMessage {...messages.savingApiToken} />}
                disabled={!canSaveApiToken}
              >
                <FloppyDiskIcon data-icon="inline-start" />
                <FormattedMessage {...messages.saveApiToken} />
              </Button>
            ) : null}
          </div>
        </Row>
      </form>
    </CollapsibleIntegrationRow>
  );
}
