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
import { GlossaryConceptDetail } from "../../_components/glossary-concept-detail";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "glossaryConcept");
}

export default function GlossaryConceptPage({
  params,
}: {
  params: Promise<{
    organizationSlug: string;
    glossaryId: string;
    conceptId: string;
  }>;
}) {
  return <GlossaryConceptPageLoader params={params} />;
}

async function GlossaryConceptPageLoader({
  params,
}: {
  params: Promise<{
    organizationSlug: string;
    glossaryId: string;
    conceptId: string;
  }>;
}) {
  const { organizationSlug, glossaryId, conceptId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <GlossaryConceptDetail
      organizationSlug={organizationSlug}
      glossaryId={decodeGlossaryRouteId(glossaryId)}
      conceptId={conceptId}
      canManageGlossaries={hasCapability(auth.membership.role, "glossaries:write")}
    />
  );
}
