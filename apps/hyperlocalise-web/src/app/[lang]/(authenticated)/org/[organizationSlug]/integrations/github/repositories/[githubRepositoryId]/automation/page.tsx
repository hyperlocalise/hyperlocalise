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
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { Box } from "@/components/ui/layout/box";
import { PageHeader } from "@/components/ui/page-header";
import { hasCapability } from "@/api/auth/policy";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { getAppLocale } from "@/lib/app-i18n/server-locale";
import { db, schema } from "@/lib/database/client";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";
import { requireAppAuthContext } from "@/lib/workos/app-auth";

import { WorkspaceRepositoryAutomationSettingsPanel } from "../../../../_components/workspace-repository-automation-settings-panel";

// The repository is read here, so the browser must not show an earlier copy.
export const unstable_dynamicStaleTime = 0;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "githubAutomation");
}

export default function GithubRepositoryAutomationPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; githubRepositoryId: string }>;
}) {
  return <GithubRepositoryAutomationPageLoader params={params} />;
}

async function GithubRepositoryAutomationPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; githubRepositoryId: string }>;
}) {
  const { organizationSlug, githubRepositoryId } = await params;
  const auth = await requireAppAuthContext({ organizationSlug });
  const intl = getIntlShape(await getAppLocale());

  if (!hasCapability(auth.membership.role, "integrations:write")) {
    notFound();
  }

  const [repo] = await db
    .select({
      fullName: schema.githubInstallationRepositories.fullName,
      enabled: schema.githubInstallationRepositories.enabled,
      archived: schema.githubInstallationRepositories.archived,
    })
    .from(schema.githubInstallationRepositories)
    .where(
      and(
        eq(
          schema.githubInstallationRepositories.organizationId,
          auth.organization.localOrganizationId,
        ),
        eq(schema.githubInstallationRepositories.githubRepositoryId, githubRepositoryId),
      ),
    )
    .limit(1);

  if (!repo) {
    notFound();
  }

  const integrationsHref = `/org/${organizationSlug}/integrations`;

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="article"
      display="flex"
      flexDirection="column"
      spacing="3u"
      paddingX="3u"
      paddingY="4u"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: intl.formatMessage({
            defaultMessage: "Back to integrations",
            id: "MKqk5CAbrB",
            description: "Link back to the integrations page from repository automation",
          }),
          link: <Link href={integrationsHref} />,
        }}
        title={intl.formatMessage({
          defaultMessage: "Repository automation",
          id: "wqDhnuIkS0",
          description: "Page heading for GitHub repository automation settings",
        })}
        description={intl.formatMessage(
          {
            defaultMessage:
              "Configure translation automation for {repositoryFullName}. This is separate from refreshing repository metadata from GitHub.",
            id: "T2Xmxy54ip",
            description:
              "Page description for GitHub repository automation settings, including the repository full name",
          },
          {
            repositoryFullName: repo.fullName,
          },
        )}
      />

      <WorkspaceRepositoryAutomationSettingsPanel
        organizationSlug={organizationSlug}
        githubRepositoryId={githubRepositoryId}
        repositoryFullName={repo.fullName}
        repositoryEnabled={repo.enabled}
        repositoryArchived={repo.archived}
      />
    </Box>
  );
}
