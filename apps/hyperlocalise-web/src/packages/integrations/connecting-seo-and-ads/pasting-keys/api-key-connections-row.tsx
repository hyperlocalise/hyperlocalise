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

import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import {
  ConnectionsRow,
  type ConnectionsRowMessages,
  type ConnectionsRowProps,
  type ListedConnection,
} from "@/packages/integrations/listing-connections/connections-row";

export type ApiKeyConnection = ListedConnection & {
  /** The end of the saved key. */
  maskedApiKeySuffix: string;
};

export type ApiKeyConnectionsProps = ConnectionsRowProps<ApiKeyConnection> & {
  /** Resolves with the id of the new connection, or rejects with the reason. */
  onAdd: (connection: { displayName: string; apiKey: string }) => Promise<string>;
};

/** The row of a product that connects with an API key, and can have several. */
export function ApiKeyConnectionsRow({
  messages,
  onAdd,
  ...props
}: ApiKeyConnectionsProps & {
  messages: ConnectionsRowMessages &
    Record<"apiKeyLabel" | "apiKeyHelp" | "apiKeyRequired" | "tokenConfigured", MessageDescriptor>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  return (
    <ConnectionsRow
      {...props}
      messages={messages}
      failure={failure}
      renderDetails={(connection) => (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.tokenConfigured}
            values={{ suffix: connection.maskedApiKeySuffix }}
          />
        </Text>
      )}
      renderKeyField={({ value, disabled, onValueChange }) => (
        <Field>
          <FieldLabel>
            <FormattedMessage {...messages.apiKeyLabel} />
          </FieldLabel>
          <Input
            type="password"
            autoComplete="off"
            value={value}
            disabled={disabled}
            onChange={(event) => onValueChange(event.target.value)}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.apiKeyHelp} />
          </Text>
        </Field>
      )}
      onAdd={async ({ displayName, key }) => {
        const apiKey = key.trim();
        if (!apiKey) {
          throw new Error(intl.formatMessage(messages.apiKeyRequired));
        }
        return onAdd({
          displayName: displayName.trim() || intl.formatMessage(messages.rowName),
          apiKey,
        });
      }}
    />
  );
}
