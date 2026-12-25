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

import Link from "next/link";
import { CloudIcon, DatabaseIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { IntegrationRowFrame } from "@/packages/integrations/browsing-integrations/integration-row";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { storageProvider } from "@/packages/workspace/connecting-storage/destination-form";
import { cdnDestinationFormMessages as formMessages } from "@/packages/workspace/connecting-storage/destination-form.messages";
import { cdnDestinationsPageContentMessages as messages } from "@/packages/workspace/connecting-storage/destinations.messages";

import { cdnDestinationsQueryKey, storageSettingsPath } from "./cdn-destination-paths";

const PROVIDERS = [
  {
    provider: "aws",
    name: formMessages.providerAws,
    detail: messages.awsDetail,
    icon: DatabaseIcon,
  },
  {
    provider: "compatible",
    name: formMessages.providerCompatible,
    detail: messages.compatibleDetail,
    icon: CloudIcon,
  },
] as const;

/** Where releases can be delivered from, on the Integrations page. */
export function StorageIntegrationsSection({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const listQuery = useQuery({
    queryKey: cdnDestinationsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) => client.settings.listCdnDestinations(organizationSlug, { signal }),
  });

  return (
    <>
      <IntegrationRowFrame
        open={false}
        highlighted={false}
        showPanel={false}
        icon={<IntegrationLogo src={brandLogomarkSrc} />}
        name={intl.formatMessage(messages.hostedName)}
        description={intl.formatMessage(messages.hostedDetail)}
        action={
          <Badge variant="outline">
            <FormattedMessage {...integrationRowMessages.included} />
          </Badge>
        }
      />
      {PROVIDERS.map(({ provider, name, detail, icon: Icon }) => {
        const count = (listQuery.data ?? []).filter(
          (destination) => storageProvider(destination.endpoint) === provider,
        ).length;
        const isConnect = canManage && listQuery.isSuccess && count === 0;
        return (
          <IntegrationRowFrame
            key={provider}
            open={false}
            highlighted={false}
            showPanel={false}
            icon={<Icon aria-hidden className="size-5" />}
            iconMuted={count === 0}
            name={intl.formatMessage(name)}
            description={intl.formatMessage(detail)}
            nameExtra={
              count > 0 ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.connectedCount} values={{ count }} />
                </Badge>
              ) : null
            }
            state={count > 0 ? "connected" : null}
            action={
              listQuery.isPending ? (
                <Skeleton height={8} width={23} aria-hidden />
              ) : (
                <Button
                  size="sm"
                  variant={isConnect ? "default" : "outline"}
                  render={
                    <Link
                      href={storageSettingsPath(
                        organizationSlug,
                        isConnect ? { add: provider } : {},
                      )}
                    />
                  }
                >
                  <FormattedMessage
                    {...(isConnect
                      ? integrationRowMessages.connect
                      : canManage
                        ? integrationRowMessages.manage
                        : integrationRowMessages.open)}
                  />
                </Button>
              )
            }
          />
        );
      })}
    </>
  );
}
