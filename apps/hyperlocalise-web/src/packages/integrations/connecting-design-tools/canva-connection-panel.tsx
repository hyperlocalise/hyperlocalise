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

import { useState } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Text } from "@/components/ui/typography";
import { EditOnly } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";

import { canvaConnectionPanelMessages as messages } from "./canva-connection-panel.messages";
import {
  TokenConnectionsRow,
  type TokenConnection,
  type TokenConnectionsProps,
} from "./choosing-api-keys/token-connections-row";

export type CanvaConnection = TokenConnection & {
  /** The Canva brand that uses the connection. */
  canvaBrandId: string | null;
};

/** Connects the Canva app. */
export function CanvaConnectionPanel({
  onAuthorize,
  ...props
}: TokenConnectionsProps<CanvaConnection> & {
  /**
   * Lets the Canva app that asked for it use a connection. Leave it out when no app asked. Rejects
   * with the reason.
   */
  onAuthorize?: (connectionId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const authorize = useAction({
    onStart: () => {
      failure.clear();
      setIsAuthorized(false);
    },
    run: async (connectionId: string) => onAuthorize?.(connectionId),
    onDone: () => setIsAuthorized(true),
    onFail: (_connectionId, error) =>
      failure.show(intl.formatMessage(messages.authorizeFailed), error),
  });

  return (
    <TokenConnectionsRow
      {...props}
      messages={messages}
      failure={failure}
      startsExpanded={onAuthorize !== undefined}
      banner={
        isAuthorized ? (
          <Alert intent="success" size="compact" announce="polite">
            <CheckCircleIcon weight="fill" aria-hidden />
            <AlertDescription>
              <FormattedMessage {...messages.authorizeSucceeded} />
            </AlertDescription>
          </Alert>
        ) : null
      }
      renderDetails={(connection) =>
        connection.canvaBrandId ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.brandBound}
              values={{ brandId: connection.canvaBrandId }}
            />
          </Text>
        ) : null
      }
      renderActions={(connection) =>
        onAuthorize ? (
          <EditOnly>
            <Button
              type="button"
              size="sm"
              disabled={authorize.isPending}
              onClick={() => authorize.start(connection.id)}
            >
              <FormattedMessage {...messages.authorize} />
            </Button>
          </EditOnly>
        ) : null
      }
    />
  );
}
