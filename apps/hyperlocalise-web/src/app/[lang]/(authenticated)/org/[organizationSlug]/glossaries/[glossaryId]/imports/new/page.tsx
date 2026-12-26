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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { GlossaryImportPage } from "../../_components/glossary-import-page";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "glossaryDetail");
}

export default function NewGlossaryImportPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; glossaryId: string }>;
}) {
  return <NewGlossaryImportLoader params={params} />;
}

async function NewGlossaryImportLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; glossaryId: string }>;
}) {
  const { organizationSlug, glossaryId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  return (
    <GlossaryImportPage
      organizationSlug={organizationSlug}
      glossaryId={decodeGlossaryRouteId(glossaryId)}
      canManageGlossaries={hasCapability(auth.membership.role, "glossaries:write")}
    />
  );
}
