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
import { LinkIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import { DetailRow } from "./showing-details/detail-row";

/** The project of a connected TMS that this one mirrors. Nothing for a project of our own. */
export function ProjectSourceDetails({
  project,
  providerName,
}: {
  project: Pick<ProjectListRow, "source" | "externalProjectUrl" | "externalProjectId" | "isActive">;
  /** The name of the TMS, such as Crowdin. */
  providerName: string | null;
}) {
  const intl = useIntl();

  if (project.source === "native") {
    return null;
  }

  const providerUrl = sanitizeExternalUrl(project.externalProjectUrl);

  return (
    <Box tagName="section" borderRadius="medium" border="standard" background="muted" padding="2u">
      <ProjectSettingsSectionHeading
        icon={LinkIcon}
        tone="beam"
        title={<FormattedMessage {...messages.sourceConnectionTitle} />}
        description={<FormattedMessage {...messages.sourceConnectionDescription} />}
        actions={providerName ? <Badge variant="outline">{providerName}</Badge> : null}
      />
      <Box paddingTop="2u">
        <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
          <DetailRow
            label={intl.formatMessage(messages.externalProjectId)}
            value={project.externalProjectId}
          />
          <DetailRow
            label={intl.formatMessage(messages.providerProjectStatus)}
            value={intl.formatMessage(
              project.isActive ? messages.providerProjectActive : messages.providerProjectInactive,
            )}
          />
        </Grid>
      </Box>
      {providerUrl ? (
        <Box paddingTop="2u">
          <Button
            type="button"
            variant="outline"
            size="sm"
            render={<a href={providerUrl} target="_blank" rel="noopener noreferrer" />}
          >
            <FormattedMessage {...messages.openInProvider} />
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}
