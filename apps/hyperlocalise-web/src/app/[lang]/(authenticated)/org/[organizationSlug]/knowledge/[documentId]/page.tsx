import { PlanFeaturePage } from "@/components/plan-feature-page/plan-feature-page";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { getAutumnWorkspaceBooleanFeatureEnabled } from "@/lib/flags/workspace-flags";
import { requireAppCapability } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { GuidelineDocumentDetailContent } from "../_components/guideline-document-detail-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "guideline");
}

export default function GuidelineDocumentPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; documentId: string }>;
}) {
  return <GuidelineDocumentLoader params={params} />;
}

async function GuidelineDocumentLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; documentId: string }>;
}) {
  const { organizationSlug, documentId } = await params;
  const auth = await requireAppCapability("workspace:update", { organizationSlug });
  const knowledgeEnabled = await getAutumnWorkspaceBooleanFeatureEnabled(
    autumnFeatureIds.guidelines,
    auth,
  );

  if (!knowledgeEnabled) {
    return <PlanFeaturePage feature="guidelines" organizationSlug={organizationSlug} />;
  }

  return (
    <GuidelineDocumentDetailContent
      organizationSlug={organizationSlug}
      documentId={documentId}
      canUpdate
    />
  );
}
