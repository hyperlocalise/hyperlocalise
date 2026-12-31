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
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { pageAccess } from "../../_components/page-access";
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
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <ApiKeySettingsPageContent
      organizationSlug={organizationSlug}
      {...pageAccess.settingsApiKeys(auth.membership.role)}
    />
  );
}
