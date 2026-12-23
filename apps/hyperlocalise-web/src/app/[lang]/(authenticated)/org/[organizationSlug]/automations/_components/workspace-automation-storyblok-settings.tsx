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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { resolveStoryblokLanguage } from "@/lib/storyblok/storyblok-locale";
import type { StoryblokConnectionSummary } from "@/lib/storyblok/types";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const STORYBLOK_EXISTING_TRANSLATION_POLICY_LABELS = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
} as const;

type StoryblokExistingTranslationPolicy = keyof typeof STORYBLOK_EXISTING_TRANSLATION_POLICY_LABELS;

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
      <Rows spacing="1u">
        <Label htmlFor="storyblok-connection">
          <FormattedMessage {...connectorSettingsMessages.connection} />
        </Label>
        {connections.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.connectStoryblokFirst} />
          </Text>
        ) : (
          <Select
            value={form.storyblokConnectionId || undefined}
            onValueChange={(connectionId) => {
              if (!connectionId) {
                return;
              }
              onChange({ ...form, storyblokConnectionId: connectionId, storyblokFolderSlugs: [] });
            }}
            disabled={!storyblokConnected}
          >
            <SelectTrigger
              id="storyblok-connection"
              width="full"
              aria-invalid={Boolean(errors.storyblokConnectionId)}
            >
              <SelectValue
                placeholder={intl.formatMessage(
                  connectorSettingsMessages.selectStoryblokConnection,
                )}
              >
                {selectedConnection?.displayName}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {connections.map((connection) => (
                <SelectItem
                  key={connection.id}
                  value={connection.id}
                  label={connection.displayName}
                >
                  {connection.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {errors.storyblokConnectionId ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.storyblokConnectionId}
          </Text>
        ) : null}
      </Rows>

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
          <List spacing="0.75u">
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
        <Text size="xsmall" tone="subtle">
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
          <List size="xsmall" tone="subtle" spacing="0.5u">
            {localeMappingRows.map((row) => (
              <ListItem key={row.projectLocale}>
                {formatLocaleOptionLabel(intl, row.projectLocale)}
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
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.storyblokSourceHint} />
        </Text>
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="storyblok-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingStoryblokTranslations} />
        </Label>
        <Select
          value={form.storyblokExistingTranslationPolicy}
          onValueChange={(policy) => {
            const next = policy as StoryblokExistingTranslationPolicy;
            if (next !== "seed_empty" && next !== "refresh_imported" && next !== "overwrite_all") {
              return;
            }
            onChange({ ...form, storyblokExistingTranslationPolicy: next });
          }}
        >
          <SelectTrigger id="storyblok-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                STORYBLOK_EXISTING_TRANSLATION_POLICY_LABELS[
                  form.storyblokExistingTranslationPolicy
                ],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(STORYBLOK_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [StoryblokExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingStoryblokTranslationsHint} />
        </Text>
      </Rows>

      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.storyblokPushHint} />
      </Text>
    </Box>
  );
}
