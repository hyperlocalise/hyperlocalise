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
import {
  getWorkspaceFeatureFlagEnabled,
  workspaceDomainKeywordsFlag,
} from "@/lib/flags/workspace-flags";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppCapability } from "@/lib/workos/app-auth";

import { DomainKeywordsOff } from "../../_components/domain-keywords-off";
import { DomainRanksView } from "../../_components/domain-ranks-view";
import { DomainResearchShell } from "../../_components/domain-research-shell";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "domainRanks");
}

export default async function DomainRanksPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; linkedDomainId: string }>;
}) {
  const { organizationSlug, linkedDomainId } = await params;
  const auth = await requireAppCapability("projects:read", { organizationSlug });
  const keywordsOn = await getWorkspaceFeatureFlagEnabled(workspaceDomainKeywordsFlag, auth);

  return (
    <DomainResearchShell
      organizationSlug={organizationSlug}
      linkedDomainId={linkedDomainId}
      surface="ranks"
      canEditLocales={hasCapability(auth.membership.role, "projects:create")}
    >
      {keywordsOn ? (
        <DomainRanksView linkedDomainId={linkedDomainId} organizationSlug={organizationSlug} />
      ) : (
        <DomainKeywordsOff />
      )}
    </DomainResearchShell>
  );
}
