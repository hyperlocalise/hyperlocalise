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
import { decodeGlossaryRouteId } from "@/lib/glossary/glossary-detail-id";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { GlossaryDetailPage as GlossaryDetailPageView } from "./_components/glossary-detail-page";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "glossaryDetail");
}

export default function GlossaryDetailPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; glossaryId: string }>;
}) {
  return <GlossaryDetailPageLoader params={params} />;
}

async function GlossaryDetailPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; glossaryId: string }>;
}) {
  const { organizationSlug, glossaryId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <GlossaryDetailPageView
      organizationSlug={organizationSlug}
      glossaryId={decodeGlossaryRouteId(glossaryId)}
      canManageGlossaries={hasCapability(auth.membership.role, "glossaries:write")}
    />
  );
}
