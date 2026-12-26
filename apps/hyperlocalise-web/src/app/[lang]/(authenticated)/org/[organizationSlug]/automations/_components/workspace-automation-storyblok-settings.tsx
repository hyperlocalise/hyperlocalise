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
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Language } from "@/components/ui/language";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveStoryblokLanguage } from "@/lib/storyblok/storyblok-locale";
import type { StoryblokConnectionSummary } from "@/lib/storyblok/types";
import { ConnectionField } from "@/packages/automations/choosing-content/connection-field";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";

import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export function WorkspaceAutomationStoryblokSettings({
  organizationSlug,
  form,
  errors,
  storyblokConnected,
  connections,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  storyblokConnected: boolean;
  connections: StoryblokConnectionSummary[];
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const selectedConnection = connections.find(
    (connection) => connection.id === form.storyblokConnectionId,
  );

  const canDiscover = form.storyblokEnabled && storyblokConnected && Boolean(selectedConnection);
  const discoverQuery = useQuery({
    queryKey: [
      "storyblok-discover",
      organizationSlug,
      form.storyblokConnectionId,
      selectedConnection?.spaceId,
    ],
    enabled: canDiscover && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.discoverStoryblok(
        organizationSlug,
        { connectionId: form.storyblokConnectionId, spaceId: selectedConnection?.spaceId },
        { signal },
      );
      return body.storyblokDiscovery;
    },
  });

  const isDiscovering = canDiscover && discoverQuery.isPending;
  const discovery = discoverQuery.data ?? null;
  const folders = discovery?.folders ?? [];
  const languages = useMemo(() => discovery?.space?.languages ?? [], [discovery]);

  useEffect(() => {
    if (!form.storyblokEnabled || !storyblokConnected || form.storyblokConnectionId) {
      return;
    }
    const first = connections[0];
    if (!first) {
      return;
    }
    onChange({ ...form, storyblokConnectionId: first.id });
  }, [connections, form, onChange, storyblokConnected]);

  const localeMappingRows = useMemo(
    () =>
      (projectTargetLocales ?? [])
        .filter((locale) => locale.trim().length > 0)
        .map((projectLocale) => ({
          projectLocale,
          language: resolveStoryblokLanguage(projectLocale, languages),
        })),
    [languages, projectTargetLocales],
  );

  function toggleFolder(fullSlug: string) {
    const selected = form.storyblokFolderSlugs.includes(fullSlug);
    onChange({
      ...form,
      storyblokFolderSlugs: selected
        ? form.storyblokFolderSlugs.filter((slug) => slug !== fullSlug)
        : [...form.storyblokFolderSlugs, fullSlug],
    });
  }

  return (
    <Box
      borderRadius="medium"
      border="standard"
      padding="2u"
      display="flex"
      flexDirection="column"
      spacing="2u"
    >
      <ConnectionField
        id="storyblok-connection"
        value={form.storyblokConnectionId}
        connections={connections}
        placeholder={intl.formatMessage(connectorSettingsMessages.selectStoryblokConnection)}
        emptyHint={<FormattedMessage {...connectorSettingsMessages.connectStoryblokFirst} />}
        error={errors.storyblokConnectionId}
        disabled={!storyblokConnected}
        onChange={(connectionId) =>
          onChange({ ...form, storyblokConnectionId: connectionId, storyblokFolderSlugs: [] })
        }
      />

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...connectorSettingsMessages.folders} />
        </Label>
        {!selectedConnection ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
          </Text>
        ) : isDiscovering ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingFolders} />
          </Row>
        ) : discoverQuery.isError ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.storyblokSpaceLoadError} />
          </Text>
        ) : folders.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.noFolders} />
          </Text>
        ) : (
          <List spacing="1u">
            {folders.map((folder) => (
              <ListItem key={folder.id}>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.storyblokFolderSlugs.includes(folder.fullSlug)}
                    disabled={!storyblokConnected}
                    onCheckedChange={() => toggleFolder(folder.fullSlug)}
                  />
                  <Text tagName="span" lineClamp={1} size="inherit">
                    {folder.name}{" "}
                    <Text tagName="span" tone="subtle" size="inherit">
                      ({folder.fullSlug})
                    </Text>
                  </Text>
                </label>
              </ListItem>
            ))}
          </List>
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.foldersHint} />
        </Text>
      </Rows>

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...connectorSettingsMessages.languages} />
        </Label>
        {!selectedConnection ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
          </Text>
        ) : isDiscovering ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingLanguages} />
          </Row>
        ) : languages.length === 0 ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.noStoryblokLanguages} />
          </Text>
        ) : localeMappingRows.length > 0 ? (
          <List size="small" tone="subtle" spacing="0.5u">
            {localeMappingRows.map((row) => (
              <ListItem key={row.projectLocale}>
                <Language locale={row.projectLocale} />
                {" → "}
                {row.language
                  ? `${row.language.name || row.language.code} (${row.language.code})`
                  : intl.formatMessage(connectorSettingsMessages.noMatchingStoryblokLanguage)}
              </ListItem>
            ))}
          </List>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.pickProjectWithTargets} />
          </Text>
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.storyblokSourceHint} />
        </Text>
      </Rows>

      <ExistingTranslationsField
        id="storyblok-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingStoryblokTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingStoryblokTranslationsHint} />}
        value={form.storyblokExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, storyblokExistingTranslationPolicy: policy })}
      />

      <Text size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.storyblokPushHint} />
      </Text>
    </Box>
  );
}
