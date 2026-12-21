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
import { hasCapability } from "@/api/auth/policy";
import { redirect } from "next/navigation";

import { requireAppCapability } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { HyperlabCreateExperimentPage } from "../../_components/hyperlab-create-experiment-page";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "hyperlabExperimentNew");
}

export default function HyperlabCreateExperimentRoute({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <HyperlabCreateExperimentRouteLoader params={params} />;
}

async function HyperlabCreateExperimentRouteLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppCapability("experiments:read", { organizationSlug });
  if (!hasCapability(auth.membership.role, "experiments:write")) {
    redirect(`/org/${organizationSlug}/hyperlab/experiments`);
  }
  return <HyperlabCreateExperimentPage organizationSlug={organizationSlug} />;
}
