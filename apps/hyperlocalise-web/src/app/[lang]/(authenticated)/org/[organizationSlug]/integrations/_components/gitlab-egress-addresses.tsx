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
import { useState } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { createApiClient } from "@/lib/api-client";

import { gitlabServerConnectionPanelMessages as messages } from "./gitlab-server-connection-panel.messages";

const api = createApiClient();

/**
 * Fixed egress addresses a company allow-lists for TCP 443 on its own GitLab
 * server. Shown while connecting so WEEX-style IP-allow-listed servers can be
 * reached. Served through go-svc: the same NAT allowlist GitLab traffic leaves
 * from.
 */
export function GitLabEgressAddresses({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const [copied, setCopied] = useState<string | null>(null);
  const egressQuery = useQuery({
    queryKey: ["gitlab", organizationSlug, "egress"],
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await api.api.orgs[":organizationSlug"].gitlab.egress.$get(
        { param: { organizationSlug } },
        { init: { signal } },
      );
      if (!response.ok) {
        throw new Error("gitlab_egress_unavailable");
      }
      return (await response.json()) as { egress: { allowlist: string[] } };
    },
  });
  const allowlist = egressQuery.data?.egress.allowlist ?? [];

  const copyAddress = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      toast.error(intl.formatMessage(messages.egressUnavailable));
      return;
    }
    setCopied(address);
    toast.success(intl.formatMessage(messages.egressCopied));
  };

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
      {egressQuery.isFetching ? (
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
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void copyAddress(address)}
                aria-label={intl.formatMessage(messages.egressCopyAddress, { address })}
              >
                {copied === address ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
