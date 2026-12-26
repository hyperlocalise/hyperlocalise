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
import { decodeMemoryRouteId } from "@/lib/memory/translation-memory-query";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { TranslationMemoryDetailPageContent } from "./_components/translation-memory-detail-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "translationMemoryDetail");
}

export default function TranslationMemoryDetailPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  return <TranslationMemoryDetailPageLoader params={params} />;
}

async function TranslationMemoryDetailPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; memoryId: string }>;
}) {
  const { organizationSlug, memoryId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <TranslationMemoryDetailPageContent
      organizationSlug={organizationSlug}
      memoryId={decodeMemoryRouteId(memoryId)}
      canManageIntegrations={hasCapability(auth.membership.role, "integrations:write")}
    />
  );
}
