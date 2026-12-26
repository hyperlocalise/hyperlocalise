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
import { notFound } from "next/navigation";

import { hasCapability } from "@/api/auth/policy";
import { getWorkspaceFeatureFlagEnabled, workspaceUxAuditFlag } from "@/lib/flags/workspace-flags";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { UxAuditPageContent } from "./_components/ux-audit-page-content";

type UxAuditPageParams = Promise<{ organizationSlug: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "uxAudit");
}

export default function UxAuditPage({ params }: { params: UxAuditPageParams }) {
  return <UxAuditLoader params={params} />;
}

async function UxAuditLoader({ params }: { params: UxAuditPageParams }) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  if (!(await getWorkspaceFeatureFlagEnabled(workspaceUxAuditFlag, auth))) notFound();

  return (
    <UxAuditPageContent
      organizationSlug={organizationSlug}
      canRunAudits={hasCapability(auth.membership.role, "projects:write")}
      canCreateIssues={
        hasCapability(auth.membership.role, "projects:write") &&
        hasCapability(auth.membership.role, "reviews:approve")
      }
    />
  );
}
