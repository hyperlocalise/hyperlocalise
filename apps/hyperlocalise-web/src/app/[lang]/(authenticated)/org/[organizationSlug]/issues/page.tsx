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
import { PlanFeaturePage } from "@/components/plan-feature-page/plan-feature-page";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import { pageAccess } from "../_components/page-access";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { IssuesPageContent } from "./_components/issues-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "issues");
}

export default function IssuesPage({ params }: { params: Promise<{ organizationSlug: string }> }) {
  return <IssuesPageLoader params={params} />;
}

async function IssuesPageLoader({ params }: { params: Promise<{ organizationSlug: string }> }) {
  const { organizationSlug } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  if (!(await getAutumnWorkspaceBooleanFeatureEnabled(autumnFeatureIds.queriesBoard, auth))) {
    return <PlanFeaturePage feature="queries-board" organizationSlug={organizationSlug} />;
  }

  return (
    <IssuesPageContent
      organizationSlug={organizationSlug}
      {...pageAccess.queries(auth.membership.role)}
    />
  );
}
