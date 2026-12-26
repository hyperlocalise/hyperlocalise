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

import { hasCapability } from "@/api/auth/policy";
import { sessionDisplayName } from "@/components/workspace-setup/session-display-name";
import { getClaimDomainIntent } from "@/lib/linked-domains/claim-intent";
import { workspaceHasProject } from "@/lib/onboarding/workspace-has-project";
import { getAppLocale } from "@/lib/app-i18n/server-locale";
import { getAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { WorkspaceSetupFlow } from "./_components/workspace-setup-flow";

export async function generateMetadata() {
  return getAuthenticatedPageMetadata(await getAppLocale(), "onboarding", {
    includeBrandSuffix: true,
  });
}

export default async function WorkspaceSetupPage({
  params,
}: {
  params: Promise<{ organizationSlug: string }>;
}) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  const slug = auth.activeOrganization.slug ?? organizationSlug;
  const role = auth.membership.role;

  // Someone who came to claim a domain goes there first; that route clears the claim.
  const claimIntent = await getClaimDomainIntent();
  if (claimIntent) {
    redirect(`/claim-domain/${encodeURIComponent(claimIntent.domainSlug)}`);
  }

  // Setup starts with a project, so it is for someone who can create one, once. A workspace
  // that already has a project is set up: reloading or coming back must not create another.
  if (
    !hasCapability(role, "projects:create") ||
    (await workspaceHasProject(auth.organization.localOrganizationId))
  ) {
    redirect(`/org/${slug}/dashboard`);
  }

  const userName = sessionDisplayName(auth.sessionUser) ?? auth.sessionUser.email;

  return (
    <WorkspaceSetupFlow
      organizationSlug={slug}
      workspaceName={auth.activeOrganization.name}
      userName={userName}
      canImportKnowledge={
        hasCapability(role, "glossaries:write") && hasCapability(role, "memories:write")
      }
      canInvite={hasCapability(role, "members:invite")}
    />
  );
}
