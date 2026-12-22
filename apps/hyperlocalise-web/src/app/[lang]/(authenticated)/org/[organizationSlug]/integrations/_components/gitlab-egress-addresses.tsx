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
    <div
      className="grid gap-2 rounded-md border border-border bg-background p-3"
      aria-live="polite"
    >
      <p className="text-sm font-medium">
        <FormattedMessage {...messages.egressTitle} />
      </p>
      <p className="text-xs text-muted-foreground">
        <FormattedMessage {...messages.egressHint} />
      </p>
      {egressQuery.isPending ? (
        <p className="text-xs text-muted-foreground" role="status">
          <FormattedMessage {...messages.egressLoading} />
        </p>
      ) : egressQuery.isError || allowlist.length === 0 ? (
        <p className="text-xs text-muted-foreground" role="status">
          <FormattedMessage {...messages.egressUnavailable} />
        </p>
      ) : (
        <ul className="grid gap-1">
          {allowlist.map((address) => (
            <li key={address} className="flex items-center justify-between gap-2">
              <code className="text-sm">{address}</code>
              <CopyButton
                value={address}
                label={intl.formatMessage(messages.egressCopyAddress, { address })}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
