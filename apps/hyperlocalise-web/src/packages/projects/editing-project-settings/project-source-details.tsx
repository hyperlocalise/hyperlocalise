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
import { SettingsSection } from "@/components/settings/settings-section";
import { SettingsItem } from "@/components/settings/settings-item";
import { NoValue } from "@/components/ui/no-value";
import { Text } from "@/components/ui/typography";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";

/** The project of a connected TMS that this one mirrors. Nothing for a project of our own. */
export function ProjectSourceDetails({
  project,
  providerName,
}: {
  project: Pick<ProjectListRow, "source" | "externalProjectUrl" | "externalProjectId" | "isActive">;
  /** The name of the TMS, such as Crowdin. */
  providerName: string | null;
}) {
  if (project.source === "native") {
    return null;
  }

  const providerUrl = sanitizeExternalUrl(project.externalProjectUrl);

  return (
    <SettingsSection
      title={<FormattedMessage {...messages.sourceConnectionTitle} />}
      description={<FormattedMessage {...messages.sourceConnectionDescription} />}
      actions={providerName ? <Badge variant="outline">{providerName}</Badge> : null}
    >
      <SettingsItem label={<FormattedMessage {...messages.externalProjectId} />}>
        <Text tagName="span" size="small" tone="subtle">
          {project.externalProjectId ?? <NoValue />}
        </Text>
        {providerUrl ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            render={<a href={providerUrl} target="_blank" rel="noopener noreferrer" />}
          >
            <FormattedMessage {...messages.openInProvider} />
          </Button>
        ) : null}
      </SettingsItem>
      <SettingsItem label={<FormattedMessage {...messages.providerProjectStatus} />}>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage
            {...(project.isActive
              ? messages.providerProjectActive
              : messages.providerProjectInactive)}
          />
        </Text>
      </SettingsItem>
    </SettingsSection>
  );
}
