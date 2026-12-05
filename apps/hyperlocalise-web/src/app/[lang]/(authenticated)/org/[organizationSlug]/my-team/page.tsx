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
import { redirect } from "next/navigation";

import { isInVendorTeam, vendorHomePath, workspaceHomePath } from "@/api/auth/vendor-access";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { isVendorTeamManager } from "@/lib/workos/vendor-membership";

import { VendorTeamPageContent } from "./_components/vendor-team-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "myTeam");
}

export default function MyTeamPage({ params }: { params: Promise<{ organizationSlug: string }> }) {
  return <MyTeamPageLoader params={params} />;
}

/** Open to a vendor team's manager only (`vendor-access.ts`): the people in their team. */
async function MyTeamPageLoader({ params }: { params: Promise<{ organizationSlug: string }> }) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug, allowVendor: true });
  if (!isInVendorTeam(auth)) {
    redirect(workspaceHomePath(organizationSlug));
  }
  const isManager = await isVendorTeamManager({
    organizationId: auth.activeOrganization.localOrganizationId,
    userId: auth.user.localUserId,
  });
  if (!isManager) {
    redirect(vendorHomePath(organizationSlug));
  }
  return <VendorTeamPageContent organizationSlug={organizationSlug} />;
}
