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
import { GlossaryConceptHistoryPage } from "../../../_components/glossary-concept-history-page";

type RouteParams = Promise<{ organizationSlug: string; glossaryId: string; conceptId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "glossaryHistory");
}

export default function GlossaryConceptHistoryRoute({ params }: { params: RouteParams }) {
  return <GlossaryConceptHistoryPageLoader params={params} />;
}

async function GlossaryConceptHistoryPageLoader({ params }: { params: RouteParams }) {
  const { organizationSlug, glossaryId, conceptId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });

  return (
    <GlossaryConceptHistoryPage
      organizationSlug={organizationSlug}
      glossaryId={decodeGlossaryRouteId(glossaryId)}
      conceptId={conceptId}
      canManageGlossaries={hasCapability(auth.membership.role, "glossaries:write")}
    />
  );
}
