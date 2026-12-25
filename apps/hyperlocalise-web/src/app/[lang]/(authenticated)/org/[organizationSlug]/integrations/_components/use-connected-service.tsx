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

import { useMemo } from "react";
import { useIntl } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import type { ConnectedService } from "@/packages/integrations/browsing-integrations/service-connection";

/** The name, description and logo of a product. Its logo is pale until it is connected. */
export function useConnectedService(
  slug: Parameters<typeof resolveWorkspaceIntegrationSummary>[1],
  isConnected: boolean,
): ConnectedService {
  const intl = useIntl();
  return useMemo(() => {
    const summary = resolveWorkspaceIntegrationSummary(intl, slug);
    return {
      name: summary?.name ?? slug,
      detail: summary?.detail ?? "",
      logo: summary?.logoSrc ? (
        <IntegrationLogo src={summary.logoSrc} muted={!isConnected} />
      ) : summary?.icon ? (
        <SimpleBrandIcon icon={summary.icon} colored={isConnected} />
      ) : null,
    };
  }, [intl, slug, isConnected]);
}
