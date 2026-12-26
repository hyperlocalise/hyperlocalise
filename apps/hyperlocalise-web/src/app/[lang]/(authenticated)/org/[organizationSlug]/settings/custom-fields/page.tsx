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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { CustomFieldsPageContent } from "../_components/custom-fields-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "settingsCustomFields");
}

export default function CustomFieldsSettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <CustomFieldsSettingsPageLoader params={params} />;
}

async function CustomFieldsSettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  // The custom field routes let workspace:update change fields; everyone else reads them.
  return (
    <CustomFieldsPageContent
      organizationSlug={organizationSlug}
      canManage={auth.capabilities.includes("workspace:update")}
    />
  );
}
