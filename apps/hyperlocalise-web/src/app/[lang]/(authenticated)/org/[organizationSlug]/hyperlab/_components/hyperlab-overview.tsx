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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildHyperlabKeysPath, buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { env } from "@/lib/env";
import { HyperlabOverviewPage } from "@/packages/hyperlab/viewing-overview/overview-page";

import {
  loadedFrom,
  useHyperlabAudiencesQuery,
  useHyperlabExperimentsQuery,
  useHyperlabFlagsQuery,
} from "./hyperlab-queries";

export function HyperlabOverview({ organizationSlug }: { organizationSlug: string }) {
  return (
    <HyperlabOverviewPage
      experiments={loadedFrom(useHyperlabExperimentsQuery(organizationSlug))}
      audiences={loadedFrom(useHyperlabAudiencesQuery(organizationSlug))}
      flags={loadedFrom(useHyperlabFlagsQuery(organizationSlug))}
      apiBaseUrl={env.NEXT_PUBLIC_API_BASE_URL || "https://api.hyperlocalise.com"}
      links={{
        experiments: <OrgNavLink href={buildHyperlabPath(organizationSlug, "experiments")} />,
        audiences: <OrgNavLink href={buildHyperlabPath(organizationSlug, "audiences")} />,
        flags: <OrgNavLink href={buildHyperlabPath(organizationSlug, "flags")} />,
        keys: <OrgNavLink href={buildHyperlabKeysPath(organizationSlug)} />,
      }}
    />
  );
}
