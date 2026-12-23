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
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { CopyButton } from "@/components/ui/copy-button";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { gitlabServerConnectionPanelMessages as messages } from "./gitlab-server-connection-panel.messages";

/**
 * Fixed egress addresses a company allow-lists on its own GitLab server, for the
 * port the server listens on. Shown while connecting so servers behind an IP
 * allowlist can be reached. Served by go-svc: all GitLab traffic leaves from them.
 */
export function GitLabEgressAddresses({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const egressQuery = useQuery({
    queryKey: ["gitlab", organizationSlug, "egress"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const { allowlist } = await goSvcClient.gitlab.egressOrg(organizationSlug, { signal });
      return { egress: { allowlist } };
    },
  });
  const allowlist = egressQuery.data?.egress.allowlist ?? [];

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
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...messages.egressHint} />
      </Text>
      {egressQuery.isPending ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.egressLoading} />
        </Text>
      ) : egressQuery.isError || allowlist.length === 0 ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...messages.egressUnavailable} />
        </Text>
      ) : (
        <List spacing="0.5u">
          {allowlist.map((address) => (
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
