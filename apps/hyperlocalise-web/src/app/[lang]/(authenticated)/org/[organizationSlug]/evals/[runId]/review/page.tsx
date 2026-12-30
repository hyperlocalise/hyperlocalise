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
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { hasCapability } from "@/api/auth/policy";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { BlindReviewPageContent } from "../../_components/blind-review-page-content";
import { evalsCapability } from "../../_components/evals-capability";

type EvalPageParams = Promise<{ organizationSlug: string; runId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "evalReview");
}

export default function EvalReviewPage({ params }: { params: EvalPageParams }) {
  return <EvalReviewPageLoader params={params} />;
}

async function EvalReviewPageLoader({ params }: { params: EvalPageParams }) {
  const { organizationSlug, runId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  return (
    <BlindReviewPageContent
      organizationSlug={organizationSlug}
      runId={runId}
      canOpenEval={hasCapability(auth.membership.role, evalsCapability)}
    />
  );
}
