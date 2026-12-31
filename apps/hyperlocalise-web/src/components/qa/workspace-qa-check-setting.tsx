"use client";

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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createProjectQaReportClient } from "@/lib/qa/qa-report-client";
import { QaCheckSettingCard } from "@/packages/qa/reviewing-findings/qa-check-setting-card";

/** `QaCheckSettingCard` with the settings of the finding's project. */
export function WorkspaceQaCheckSetting({
  organizationSlug,
  projectId,
  checkType,
  locale,
  onOpen,
}: {
  organizationSlug: string;
  projectId: string;
  checkType: string;
  locale: string;
  onOpen?: (checkType: string) => void;
}) {
  const { client } = useGoSvcClient();
  // The project's QA page keeps the same query.
  const list = useQuery({
    queryKey: ["project-qa-reports", organizationSlug, projectId],
    queryFn: () =>
      createProjectQaReportClient(client).listReports({ param: { organizationSlug, projectId } }),
    staleTime: 60_000,
  });
  const settings = list.data?.settings;
  if (!settings) return null;
  return (
    <QaCheckSettingCard
      checks={settings.checks}
      checkType={checkType}
      locale={locale}
      settingsLink={
        <OrgNavLink
          href={`${buildProjectPath(organizationSlug, projectId, "qa")}?settings=${encodeURIComponent(checkType)}`}
        />
      }
      onOpen={onOpen}
    />
  );
}
