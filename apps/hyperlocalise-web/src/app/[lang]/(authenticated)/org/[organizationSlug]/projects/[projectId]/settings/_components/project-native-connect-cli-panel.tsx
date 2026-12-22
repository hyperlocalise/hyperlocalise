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
import { CodeIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import { projectNativeConnectCliPanelMessages } from "./project-native-connect-cli-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

function buildSampleI18nYaml(projectId: string) {
  return `hyperlocalise:
  project_id: ${projectId}
  api_base_url: https://hyperlocalise.com/api
  api_key_env: HYPERLOCALISE_API_KEY
  timeout_seconds: 1200
`;
}

export function ProjectNativeConnectCliPanel({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const sampleConfig = buildSampleI18nYaml(projectId);

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={CodeIcon}
        tone="beam"
        title={<FormattedMessage {...projectNativeConnectCliPanelMessages.title} />}
        description={<FormattedMessage {...projectNativeConnectCliPanelMessages.description} />}
      />

      <div className="space-y-2">
        <TypographyP
          className="tracking-[0.08em]"
          size="xsmall"
          weight="medium"
          tone="subtle"
          capitalization="uppercase"
        >
          <FormattedMessage {...projectNativeConnectCliPanelMessages.projectIdLabel} />
        </TypographyP>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <code className="rounded-md border border-border bg-background px-2 py-1 font-mono text-xs">
            {projectId}
          </code>
          <CopyButton value={projectId}>
            <FormattedMessage {...projectNativeConnectCliPanelMessages.copy} />
          </CopyButton>
        </Row>
      </div>

      <div className="space-y-2">
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
        >
          <TypographyP
            className="tracking-[0.08em]"
            size="xsmall"
            weight="medium"
            tone="subtle"
            capitalization="uppercase"
          >
            <FormattedMessage {...projectNativeConnectCliPanelMessages.sampleConfigLabel} />
          </TypographyP>
          <CopyButton value={sampleConfig}>
            <FormattedMessage {...projectNativeConnectCliPanelMessages.copyConfig} />
          </CopyButton>
        </Row>
        <pre className="overflow-x-auto rounded-md border border-border bg-background p-3 text-xs leading-6 text-subtle-foreground">
          {sampleConfig}
        </pre>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Button
          type="button"
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <a
              href="https://hyperlocalise.dev/cli/commands/sync-push"
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <FormattedMessage {...projectNativeConnectCliPanelMessages.syncPushDocs} />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <a
              href="https://hyperlocalise.dev/cli/commands/sync-pull"
              target="_blank"
              rel="noopener noreferrer"
            />
          }
        >
          <FormattedMessage {...projectNativeConnectCliPanelMessages.syncPullDocs} />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<a href={`/org/${organizationSlug}/settings/api-keys`} />}
        >
          <FormattedMessage {...projectNativeConnectCliPanelMessages.apiKeys} />
        </Button>
      </div>
    </Box>
  );
}
