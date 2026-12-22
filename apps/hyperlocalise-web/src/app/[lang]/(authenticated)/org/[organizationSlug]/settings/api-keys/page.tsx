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
import { getWorkspaceFeatureFlagEnabled, workspaceHyperlabFlag } from "@/lib/flags/workspace-flags";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { ApiKeySettingsPageContent } from "../_components/api-keys-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "settingsApiKeys");
}

export default function ApiKeySettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <ApiKeySettingsPageLoader params={params} />;
}

async function ApiKeySettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  // Every member manages their own keys. go-svc lists other people's only with `api_keys:read`.
  const auth = await requireAppAuthContext({ organizationSlug });
  const role = auth.membership.role;
  const hasHyperlab =
    hasCapability(role, "experiments:read") &&
    (await getWorkspaceFeatureFlagEnabled(workspaceHyperlabFlag, auth));

  return (
    <ApiKeySettingsPageContent
      organizationSlug={organizationSlug}
      hyperlab={hasHyperlab ? { canWrite: hasCapability(role, "experiments:write") } : null}
    />
  );
}
