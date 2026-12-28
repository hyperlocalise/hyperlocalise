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
import { PageHeader } from "@/components/ui/page-header";
import { SettingsItem } from "@/components/settings/settings-item";
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { projectNativeConnectCliPanelMessages } from "./project-native-connect-cli-panel.messages";

/** Languages for a project that has none yet: `hl` refuses a config without them. */
const EXAMPLE_SOURCE_LOCALE = "en";
const EXAMPLE_TARGET_LOCALE = "fr";

/**
 * A whole `i18n.yml` that `hl` accepts as it is. The file mapping is an example to adjust. The CLI
 * also requires an `llm` profile, which `hl sync` does not use.
 */
function buildSampleI18nYaml(input: {
  projectId: string;
  sourceLocale: string | null;
  targetLocales: readonly string[];
}) {
  const targets = input.targetLocales.length > 0 ? input.targetLocales : [EXAMPLE_TARGET_LOCALE];
  return `locales:
  source: ${input.sourceLocale || EXAMPLE_SOURCE_LOCALE}
  targets:
${targets.map((locale) => `    - ${locale}`).join("\n")}

buckets:
  app:
    files:
      - from: locales/{{source}}.json
        to: locales/{{target}}.json

llm:
  profiles:
    default:
      provider: openai
      model: gpt-5.2

hyperlocalise:
  project_id: ${input.projectId}
  api_base_url: https://hyperlocalise.com/api
  api_key_env: HYPERLOCALISE_API_KEY
  timeout_seconds: 1200
`;
}

/** How to use a project from the command line: its ID, a config to copy and the docs. */
export function ProjectNativeConnectCliPanel({
  projectId,
  apiKeysLink,
  sourceLocale,
  targetLocales,
}: {
  projectId: string;
  /** A link to the API keys of the workspace. */
  apiKeysLink: ReactElement;
  sourceLocale: string | null;
  targetLocales: readonly string[];
}) {
  const sampleConfig = buildSampleI18nYaml({ projectId, sourceLocale, targetLocales });

  return (
    <Rows spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...projectNativeConnectCliPanelMessages.title} />}
        description={<FormattedMessage {...projectNativeConnectCliPanelMessages.description} />}
      />

      <Rows spacing="0">
        <SettingsItem
          control="select"
          label={<FormattedMessage {...projectNativeConnectCliPanelMessages.projectIdLabel} />}
        >
          <Text tagName="span" size="small" font="mono" tone="subtle" breakBehavior="word">
            {projectId}
          </Text>
          <CopyButton value={projectId}>
            <FormattedMessage {...projectNativeConnectCliPanelMessages.copy} />
          </CopyButton>
        </SettingsItem>
        <SettingsItem
          control="below"
          label={<FormattedMessage {...projectNativeConnectCliPanelMessages.sampleConfigLabel} />}
        >
          <Rows spacing="1u">
            <pre className="overflow-x-auto rounded-md border border-border bg-muted p-3 text-xs leading-6 text-foreground">
              {sampleConfig}
            </pre>
            <Box display="flex">
              <CopyButton value={sampleConfig}>
                <FormattedMessage {...projectNativeConnectCliPanelMessages.copyConfig} />
              </CopyButton>
            </Box>
          </Rows>
        </SettingsItem>
      </Rows>

      <Row spacing="1u" wrap="wrap" constrainChildren={false} textSize="small" width="auto">
        <Button
          type="button"
          variant="outline"
          size="sm"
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
        <Button type="button" variant="outline" size="sm" render={apiKeysLink}>
          <FormattedMessage {...projectNativeConnectCliPanelMessages.apiKeys} />
        </Button>
      </Row>
    </Rows>
  );
}
