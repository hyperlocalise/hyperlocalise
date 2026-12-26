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
import { useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { WebflowConnectionSummary, WebflowLocale } from "@/lib/webflow/types";
import { resolveWebflowLocaleKey } from "@/lib/webflow/webflow-locale";
import { ConnectionField } from "@/packages/automations/choosing-content/connection-field";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";

import { useWebflowContent } from "./use-webflow-tool";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

function applyWebflowConnection(
  form: WorkspaceAutomationFormState,
  connection: WebflowConnectionSummary,
  primaryTag: string | null,
): WorkspaceAutomationFormState {
  return {
    ...form,
    webflowConnectionId: connection.id,
    webflowSiteId: connection.siteId,
    webflowCollectionIds: connection.collectionIds.length > 0 ? [...connection.collectionIds] : [],
    webflowSourceLocale: primaryTag ?? form.webflowSourceLocale,
  };
}

export function WorkspaceAutomationWebflowSettings({
  organizationSlug,
  form,
  errors,
  webflowConnected,
  connections,
  projectSourceLocale,
  projectTargetLocales,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  webflowConnected: boolean;
  connections: WebflowConnectionSummary[];
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const { collections, discoverQuery, discovery, isDiscovering, primaryTag } = useWebflowContent({
    organizationSlug,
    form,
    webflowConnected,
  });

  const localeMappingRows = useMemo(() => {
    const secondary: WebflowLocale[] = discovery?.locales?.secondary ?? [];
    const projectSource = projectSourceLocale?.trim() || "";
    const targets = (projectTargetLocales ?? []).filter((locale) => locale.trim().length > 0);
    return [
      ...(projectSource
        ? [
            {
              projectLocale: projectSource,
              webflowLocale: primaryTag
                ? resolveWebflowLocaleKey(projectSource, [
                    ...(discovery?.locales ? [discovery.locales.primary] : []),
                    ...secondary,
                  ])
                : null,
              role: "source" as const,
            },
          ]
        : []),
      ...targets.map((projectLocale) => ({
        projectLocale,
        webflowLocale: resolveWebflowLocaleKey(projectLocale, secondary),
        role: "target" as const,
      })),
    ];
  }, [discovery, primaryTag, projectSourceLocale, projectTargetLocales]);

  function toggleCollection(collectionId: string) {
    const selected = form.webflowCollectionIds.includes(collectionId);
    onChange({
      ...form,
      webflowCollectionIds: selected
        ? form.webflowCollectionIds.filter((id) => id !== collectionId)
        : [...form.webflowCollectionIds, collectionId],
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
        id="webflow-connection"
        value={form.webflowConnectionId}
        connections={connections}
        placeholder={intl.formatMessage(connectorSettingsMessages.selectWebflowConnection)}
        emptyHint={<FormattedMessage {...connectorSettingsMessages.connectWebflowFirst} />}
        error={errors.webflowConnectionId}
        disabled={!webflowConnected}
        onChange={(connectionId) => {
          const connection = connections.find((entry) => entry.id === connectionId);
          if (connection) {
            onChange(applyWebflowConnection(form, connection, primaryTag));
          }
        }}
      />

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...connectorSettingsMessages.webflowCollections} />
        </Label>
        {!form.webflowConnectionId ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
          </Text>
        ) : isDiscovering ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingCollections} />
          </Row>
        ) : discoverQuery.isError ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.webflowCollectionsLoadError} />
          </Text>
        ) : collections.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.noWebflowCollections} />
          </Text>
        ) : (
          <List spacing="1u">
            {collections.map((collection) => {
              const checked = form.webflowCollectionIds.includes(collection.id);
              return (
                <ListItem key={collection.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={checked}
                      disabled={!webflowConnected}
                      onCheckedChange={() => toggleCollection(collection.id)}
                    />
                    <Text tagName="span" lineClamp={1} size="inherit">
                      {collection.displayName || collection.slug}
                    </Text>
                  </label>
                </ListItem>
              );
            })}
          </List>
        )}
        {errors.webflowCollectionIds ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.webflowCollectionIds}
          </Text>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.webflowCollectionsHint} />
          </Text>
        )}
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="webflow-source-locale">
          <FormattedMessage {...connectorSettingsMessages.webflowSourceLocale} />
        </Label>
        {!form.webflowConnectionId ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
          </Text>
        ) : isDiscovering ? (
          <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
            <Spinner />
            <FormattedMessage {...connectorSettingsMessages.loadingSiteLocales} />
          </Row>
        ) : discoverQuery.isError || !primaryTag ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.siteLocaleLoadError} />
          </Text>
        ) : (
          <Input
            id="webflow-source-locale"
            value={formatLocaleOptionLabel(intl, primaryTag)}
            disabled
            readOnly
            aria-invalid={Boolean(errors.webflowSourceLocale)}
          />
        )}
        {errors.webflowSourceLocale ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.webflowSourceLocale}
          </Text>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.webflowSourceLocaleHint} />
          </Text>
        )}
        {localeMappingRows.length > 0 ? (
          <List size="small" tone="subtle" spacing="0.5u">
            {localeMappingRows.map((row) => (
              <ListItem key={`${row.role}-${row.projectLocale}`}>
                {row.role === "source"
                  ? intl.formatMessage(connectorSettingsMessages.sourceLanguage, {
                      language: formatLocaleOptionLabel(intl, row.projectLocale),
                    })
                  : formatLocaleOptionLabel(intl, row.projectLocale)}
                {" → "}
                {row.webflowLocale
                  ? formatLocaleOptionLabel(intl, row.webflowLocale.tag)
                  : intl.formatMessage(connectorSettingsMessages.unmappedSkipped)}
              </ListItem>
            ))}
          </List>
        ) : null}
      </Rows>

      <ExistingTranslationsField
        id="webflow-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingWebflowTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingWebflowTranslationsHint} />}
        value={form.webflowExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, webflowExistingTranslationPolicy: policy })}
      />

      <Rows spacing="1u">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={form.webflowPublishOnPush}
            disabled={!webflowConnected}
            onCheckedChange={(checked) =>
              onChange({ ...form, webflowPublishOnPush: checked === true })
            }
          />
          <Text tagName="span" size="inherit">
            <FormattedMessage {...connectorSettingsMessages.publishPushedLocales} />
          </Text>
        </label>
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.publishPushedLocalesHint} />
        </Text>
      </Rows>
    </Box>
  );
}
