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
import { requireAppCapability } from "@/lib/workos/app-auth";

import { MigrationPageContent } from "../_components/migration/migration-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "settingsMigration");
}

export default function MigrationSettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  return <MigrationSettingsPageLoader params={params} />;
}

async function MigrationSettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  // Moving content creates projects and libraries, so it is for workspace managers.
  await requireAppCapability("workspace:update", { organizationSlug });

  return <MigrationPageContent organizationSlug={organizationSlug} />;
}
