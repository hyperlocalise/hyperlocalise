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

import { requireAppCapability } from "@/lib/workos/app-auth";

import { EvalBatchPageContent } from "../../_components/eval-batch-page-content";
import { evalsCapability } from "../../_components/evals-capability";

type EvalBatchPageParams = Promise<{ organizationSlug: string; batchId: string }>;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "evalDetail");
}

export default function EvalBatchPage({ params }: { params: EvalBatchPageParams }) {
  return <EvalBatchPageLoader params={params} />;
}

async function EvalBatchPageLoader({ params }: { params: EvalBatchPageParams }) {
  const { organizationSlug, batchId } = await params;
  await requireAppCapability(evalsCapability, { organizationSlug });
  return <EvalBatchPageContent organizationSlug={organizationSlug} batchId={batchId} />;
}
