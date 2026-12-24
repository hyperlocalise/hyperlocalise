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
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { TypographyP } from "@/components/ui/typography";

import { projectNativeConnectCliPanelMessages } from "./project-native-connect-cli-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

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

export function ProjectNativeConnectCliPanel({
  organizationSlug,
  projectId,
  sourceLocale,
  targetLocales,
}: {
  organizationSlug: string;
  projectId: string;
  sourceLocale: string | null;
  targetLocales: readonly string[];
}) {
  const sampleConfig = buildSampleI18nYaml({ projectId, sourceLocale, targetLocales });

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

      <Rows spacing="1u">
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
      </Rows>

      <Rows spacing="1u">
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          render={<a href={`/org/${organizationSlug}/settings/api-keys`} />}
        >
          <FormattedMessage {...projectNativeConnectCliPanelMessages.apiKeys} />
        </Button>
      </Row>
    </Box>
  );
}
