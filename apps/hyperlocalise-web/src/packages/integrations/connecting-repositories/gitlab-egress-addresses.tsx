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

import { FormattedMessage, useIntl } from "react-intl";

import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Text } from "@/components/ui/typography";

import { gitlabServerConnectionPanelMessages as messages } from "./gitlab-server-connection-panel.messages";

/**
 * Fixed egress addresses a company allow-lists on its own GitLab server, for the
 * port the server listens on. Shown while connecting so servers behind an IP
 * allowlist can be reached. All GitLab traffic leaves from them.
 */
export function GitLabEgressAddresses({
  addresses,
  isLoading,
}: {
  /** Empty when they could not be loaded. */
  addresses: readonly string[];
  isLoading: boolean;
}) {
  const intl = useIntl();

  return (
    <Box
      display="grid"
      spacing="1u"
      borderRadius="standard"
      border="standard"
      background="canvas"
      padding="1.5u"
      aria-live="polite"
    >
      <Text size="small" weight="medium">
        <FormattedMessage {...messages.egressTitle} />
      </Text>
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.egressHint} />
      </Text>
      {isLoading ? (
        <LoadingRows
          label={<FormattedMessage {...messages.egressLoading} />}
          rows={2}
          density="compact"
          value
          flush
        />
      ) : addresses.length === 0 ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.egressUnavailable} />
        </Text>
      ) : (
        <List spacing="0.5u">
          {addresses.map((address) => (
            <Row
              tagName="li"
              key={address}
              spacing="1u"
              alignX="spaceBetween"
              alignY="center"
              width="auto"
            >
              <code className="text-sm">{address}</code>
              <CopyButton
                value={address}
                label={intl.formatMessage(messages.egressCopyAddress, { address })}
              />
            </Row>
          ))}
        </List>
      )}
    </Box>
  );
}
