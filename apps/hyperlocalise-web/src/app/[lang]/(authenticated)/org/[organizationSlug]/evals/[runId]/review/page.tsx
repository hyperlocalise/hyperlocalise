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

import { BlindReviewPageContent } from "../../_components/blind-review-page-content";

type EvalPageParams = Promise<{ organizationSlug: string; runId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "evalReview");
}

export default function EvalReviewPage({ params }: { params: EvalPageParams }) {
  return <EvalReviewPageLoader params={params} />;
}

async function EvalReviewPageLoader({ params }: { params: EvalPageParams }) {
  const { organizationSlug, runId } = await params;
  return <BlindReviewPageContent organizationSlug={organizationSlug} runId={runId} />;
}
