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
import { getWorkspaceFeatureFlagEnabled, workspaceEvalsFlag } from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { AiEnginePageContent } from "../../ai-engine/_components/ai-engine-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "aiEngine");
}

export default function AiEngineSettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <AiEngineSettingsPageLoader params={params} />;
}

async function AiEngineSettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  const canRunEvals =
    hasCapability(auth.membership.role, "provider_credentials:write") &&
    (await getWorkspaceFeatureFlagEnabled(workspaceEvalsFlag, auth));

  return (
    <AiEnginePageContent
      organizationSlug={organizationSlug}
      canManageAiEngine={hasCapability(auth.membership.role, "integrations:read")}
      canRunEvals={canRunEvals}
    />
  );
}
