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
import { decodeMemoryRouteId } from "@/lib/memory/translation-memory-query";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { TmSettingsPageContent } from "./_components/tm-settings-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "translationMemorySettings");
}

export default function TranslationMemorySettingsPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  return <TranslationMemorySettingsPageLoader params={params} />;
}

async function TranslationMemorySettingsPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  const { organizationSlug, memoryId } = await params;
  await requireAppAuthContext({ organizationSlug });

  return (
    <TmSettingsPageContent
      organizationSlug={organizationSlug}
      memoryId={decodeMemoryRouteId(memoryId)}
    />
  );
}
