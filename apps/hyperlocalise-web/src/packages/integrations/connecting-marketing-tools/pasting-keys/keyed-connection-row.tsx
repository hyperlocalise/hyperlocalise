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

import { useEffect, useId, useState, type ReactNode } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Rows } from "@/components/ui/layout/rows";
import { PasswordInput } from "@/components/ui/password-input";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { CollapsibleIntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { PanelActions } from "@/packages/integrations/browsing-integrations/panel-actions";
import { ReconnectHint } from "@/packages/integrations/browsing-integrations/reconnect-hint";
import { reconnectHintMessages } from "@/packages/integrations/browsing-integrations/reconnect-hint.messages";
import type { ConnectionPanelProps } from "@/packages/integrations/browsing-integrations/service-connection";

/** Each product has its own words for these. */
type KeyedConnectionMessages = Record<
  | "loadErrorDescription"
  | "connectIntro"
  | "tokenSuffix"
  | "apiKeyLabel"
  | "apiKeyHint"
  | "apiKeyRotateHint"
  | "showApiKeyAriaLabel"
  | "hideApiKeyAriaLabel"
  | "save"
  | "saving"
  | "saveFailed"
  | "disconnect"
  | "disconnecting"
  | "disconnectFailed",
  MessageDescriptor
>;

export type KeyedConnectionProps = ConnectionPanelProps & {
  /** False while the app can't save yet, such as before the member's sign-in is loaded. */
  isReady: boolean;
  /** Rejects with the reason, if known. */
  onDisconnect: () => Promise<void>;
};

/** What a product needs besides the key, such as its region. */
type ServerChoice<Server extends string> = {
  /** The saved one, or null while it is unknown. */
  saved: Server | null;
  renderField: (field: {
    value: Server | null;
    disabled: boolean;
    onValueChange: (value: Server) => void;
  }) => ReactNode;
};

/** The row of a product that connects with an API key. */
export function KeyedConnectionRow<Server extends string = never>({
  service,
  connection,
  syncs,
  canManage,
  isReady,
  expanded,
  messages,
  server,
  onExpandedChange,
  onSave,
  onDisconnect,
}: KeyedConnectionProps & {
  messages: KeyedConnectionMessages;
  server?: ServerChoice<Server>;
  /** `apiKey` is left out when only the server changed. Rejects with the reason. */
  onSave: (change: { apiKey?: string; server: Server | null }) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const apiKeyFieldId = useId();
  const [apiKey, setApiKey] = useState("");
  const [chosenServer, setChosenServer] = useState<Server | null>(null);
  const { isConnected, needsReauthorization, apiKeyLast4 } = connection;

  const savedServer = server?.saved ?? null;
  useEffect(() => {
    if (savedServer) setChosenServer(savedServer);
  }, [savedServer]);

  const disconnect = useAction({
    onStart: failure.clear,
    run: () => onDisconnect(),
    onDone: () => {
      setApiKey("");
      setChosenServer(null);
      onExpandedChange(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.disconnectFailed), error),
  });
  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => {
      setApiKey("");
      done.show(intl.formatMessage(doneMarkMessages.saved), "save");
    },
    onFail: (_change, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const trimmedApiKey = apiKey.trim();
  const serverChanged = isConnected && chosenServer !== savedServer;
  const canSave =
    canManage &&
    isReady &&
    !save.isPending &&
    (server === undefined || chosenServer !== null) &&
    (trimmedApiKey.length > 0 || (server !== undefined && serverChanged));
  const isDisabled = save.isPending;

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
      state={needsReauthorization ? "key-refused" : isConnected ? "connected" : null}
      userIsAdmin={canManage}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      isLoading={connection.isLoading}
    >
      <Rows spacing="2u">
        {needsReauthorization ? <ReconnectHint name={service.name} /> : null}
        {isConnected && apiKeyLast4 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.tokenSuffix} values={{ suffix: apiKeyLast4 }} />
          </Text>
        ) : (
          <Text lineHeight="loose" size="small" tone="subtle">
            <FormattedMessage {...messages.connectIntro} />
          </Text>
        )}
        <EditOnly>
          <Field>
            <FieldLabel htmlFor={apiKeyFieldId}>
              <FormattedMessage {...messages.apiKeyLabel} />
            </FieldLabel>
            <PasswordInput
              id={apiKeyFieldId}
              autoComplete="off"
              value={apiKey}
              disabled={isDisabled}
              onChange={(event) => setApiKey(event.target.value)}
              showLabel={intl.formatMessage(messages.showApiKeyAriaLabel)}
              hideLabel={intl.formatMessage(messages.hideApiKeyAriaLabel)}
            />
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...(isConnected ? messages.apiKeyRotateHint : messages.apiKeyHint)}
              />
            </Text>
          </Field>
        </EditOnly>
        {server?.renderField({
          value: chosenServer,
          disabled: isDisabled,
          onValueChange: setChosenServer,
        })}
        {canManage ? (
          <PanelActions
            disconnect={
              isConnected ? (
                <Button
                  type="button"
                  variant="outline"
                  pending={disconnect.isPending}
                  pendingLabel={<FormattedMessage {...messages.disconnecting} />}
                  disabled={save.isPending}
                  onClick={() => disconnect.start()}
                >
                  <FormattedMessage {...messages.disconnect} />
                </Button>
              ) : null
            }
          >
            <Button
              type="button"
              pending={save.isPending}
              done={done.labelAt("save")}
              pendingLabel={<FormattedMessage {...messages.saving} />}
              disabled={!canSave}
              onClick={() =>
                save.start({
                  server: chosenServer,
                  ...(trimmedApiKey ? { apiKey: trimmedApiKey } : {}),
                })
              }
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...messages.save} />
            </Button>
          </PanelActions>
        ) : null}
      </Rows>
    </CollapsibleIntegrationRow>
  );
}
