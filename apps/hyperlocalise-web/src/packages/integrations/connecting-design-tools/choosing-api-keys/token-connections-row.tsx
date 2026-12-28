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

import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import type { FailureNoticeState } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import {
  ConnectionsRow,
  type ConnectionsRowMessages,
  type ConnectionsRowProps,
  type ListedConnection,
} from "@/packages/integrations/listing-connections/connections-row";

export type TokenConnection = ListedConnection & { connectionTokenPrefix: string };

export type TokenConnectionsProps<Connection extends TokenConnection = TokenConnection> =
  ConnectionsRowProps<Connection> & {
    /** The API keys of the workspace that a connection can use. */
    apiKeys: readonly { id: string; name: string }[];
    /**
     * Shows the token of a connection, and a button for a new one. Only development needs it,
     * because the plugin gets its token by itself.
     */
    showsTokens: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    /** Resolves with the new connection and its token, or rejects with the reason. */
    onAdd: (connection: {
      displayName: string;
      apiKeyId: string;
    }) => Promise<{ connectionId: string; token: string }>;
    /** Resolves with the new token, or rejects with the reason. */
    onRegenerateToken: (connectionId: string) => Promise<string>;
  };

/** The row of a design tool, whose plugin uses an API key of the workspace. */
export function TokenConnectionsRow<Connection extends TokenConnection>({
  messages,
  failure,
  apiKeys,
  showsTokens,
  renderDetails,
  renderActions,
  onAdd,
  onRegenerateToken,
  ...props
}: TokenConnectionsProps<Connection> & {
  messages: ConnectionsRowMessages &
    Record<
      | "displayNameRequired"
      | "apiKeyLabel"
      | "apiKeyPlaceholder"
      | "apiKeyHelp"
      | "noEligibleApiKeys"
      | "apiKeyRequired"
      | "tokenPrefix"
      | "regenerate"
      | "regenerateFailed"
      | "tokenDialogTitle"
      | "tokenDialogDescription"
      | "tokenFieldName"
      | "copyToken"
      | "tokenLost",
      MessageDescriptor
    >;
  failure: FailureNoticeState;
  startsExpanded?: boolean;
  banner?: ReactNode;
  renderDetails?: (connection: Connection) => ReactNode;
  renderActions?: (connection: Connection) => ReactNode;
}) {
  const intl = useIntl();
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const apiKeyItems = apiKeys.map((apiKey) => ({ value: apiKey.id, label: apiKey.name }));

  const regenerate = useAction({
    onStart: failure.clear,
    run: onRegenerateToken,
    onDone: setRevealedToken,
    onFail: (_connectionId, error) =>
      failure.show(intl.formatMessage(messages.regenerateFailed), error),
  });

  return (
    <>
      <ConnectionsRow
        {...props}
        messages={messages}
        failure={failure}
        suggestedName={intl.formatMessage(messages.rowName)}
        renderDetails={(connection) => (
          <>
            {showsTokens ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.tokenPrefix}
                  values={{ prefix: connection.connectionTokenPrefix }}
                />
              </Text>
            ) : null}
            {renderDetails?.(connection)}
          </>
        )}
        renderActions={(connection) => (
          <>
            {renderActions?.(connection)}
            {showsTokens ? (
              <EditOnly>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={regenerate.isPending}
                  onClick={() => regenerate.start(connection.id)}
                >
                  <FormattedMessage {...messages.regenerate} />
                </Button>
              </EditOnly>
            ) : null}
          </>
        )}
        renderKeyField={({ value, disabled, onValueChange }) => (
          <Field>
            <FieldLabel>
              <FormattedMessage {...messages.apiKeyLabel} />
            </FieldLabel>
            <Select
              value={value || null}
              items={apiKeyItems}
              disabled={disabled || apiKeys.length === 0}
              onValueChange={(apiKeyId) => {
                if (apiKeyId) onValueChange(apiKeyId);
              }}
            >
              <SelectTrigger width="full">
                <SelectValue placeholder={intl.formatMessage(messages.apiKeyPlaceholder)}>
                  {value
                    ? (apiKeyItems.find((item) => item.value === value)?.label ?? value)
                    : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {apiKeys.map((apiKey) => (
                  <SelectItem key={apiKey.id} value={apiKey.id} label={apiKey.name}>
                    {apiKey.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...(apiKeys.length === 0 ? messages.noEligibleApiKeys : messages.apiKeyHelp)}
              />
            </Text>
          </Field>
        )}
        onAdd={async (connection) => {
          const displayName = connection.displayName.trim();
          if (!displayName) {
            throw new Error(intl.formatMessage(messages.displayNameRequired));
          }
          if (!connection.key) {
            throw new Error(intl.formatMessage(messages.apiKeyRequired));
          }
          const { connectionId, token } = await onAdd({ displayName, apiKeyId: connection.key });
          if (showsTokens) setRevealedToken(token);
          return connectionId;
        }}
      />
      {revealedToken !== null ? (
        <CopyOnceDialog
          title={
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              {props.logo}
              <FormattedMessage {...messages.tokenDialogTitle} />
            </Row>
          }
          description={<FormattedMessage {...messages.tokenDialogDescription} />}
          label={intl.formatMessage(messages.tokenFieldName)}
          value={revealedToken}
          copyLabel={<FormattedMessage {...messages.copyToken} />}
          dismissDescription={<FormattedMessage {...messages.tokenLost} />}
          onClose={() => setRevealedToken(null)}
        />
      ) : null}
    </>
  );
}
