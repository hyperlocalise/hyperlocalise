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
import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
import type { WebflowConnectionSummary, WebflowLocale } from "@/lib/webflow/types";
import { resolveWebflowLocaleKey } from "@/lib/webflow/webflow-locale";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const WEBFLOW_EXISTING_TRANSLATION_POLICY_LABELS = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
} as const;

type WebflowExistingTranslationPolicy = keyof typeof WEBFLOW_EXISTING_TRANSLATION_POLICY_LABELS;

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
  const { client, loading: sessionLoading } = useGoSvcClient();
  const selectedConnection = connections.find(
    (connection) => connection.id === form.webflowConnectionId,
  );

  const canDiscover = form.webflowEnabled && webflowConnected && Boolean(form.webflowConnectionId);
  const discoverQuery = useQuery({
    queryKey: ["webflow-discover", organizationSlug, form.webflowConnectionId],
    enabled: canDiscover && !sessionLoading,
    queryFn: async ({ signal }) => {
      const body = await client.cms.discoverWebflow(
        organizationSlug,
        { connectionId: form.webflowConnectionId },
        { signal },
      );
      return body.webflowDiscovery;
    },
  });

  const isDiscovering = canDiscover && discoverQuery.isPending;
  const discovery = discoverQuery.data ?? null;
  const collections = useMemo(() => discovery?.collections ?? [], [discovery?.collections]);
  const primaryTag = discovery?.locales?.primary.tag ?? null;

  // Default to every collection: an empty selection is invalid ("Choose at
  // least one Webflow collection"), so pre-check all of them once per
  // connection. The applied key lets the user uncheck everything afterwards
  // without the default fighting back.
  //
  // The source locale is the live site primary locale, never a saved snapshot:
  // always sync it from discovery so a changed site primary flows through. Both
  // go in one change: a second one would start from the same form and undo the
  // first.
  const autoSelectedCollectionsKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const next = { ...form };
    const collectionIds = collections.map((collection) => collection.id);
    const key = `${form.webflowConnectionId ?? ""}|${collectionIds.join(",")}`;
    if (
      collectionIds.length > 0 &&
      form.webflowCollectionIds.length === 0 &&
      autoSelectedCollectionsKeyRef.current !== key
    ) {
      autoSelectedCollectionsKeyRef.current = key;
      next.webflowCollectionIds = collectionIds;
    }
    if (primaryTag) {
      next.webflowSourceLocale = primaryTag;
    }
    if (
      next.webflowCollectionIds !== form.webflowCollectionIds ||
      next.webflowSourceLocale !== form.webflowSourceLocale
    ) {
      onChange(next);
    }
  }, [collections, form, onChange, primaryTag]);

  useEffect(() => {
    if (!form.webflowEnabled || !webflowConnected || form.webflowConnectionId) {
      return;
    }
    const first = connections[0];
    if (!first) {
      return;
    }
    onChange({ ...form, webflowConnectionId: first.id, webflowSiteId: first.siteId });
  }, [connections, form, onChange, webflowConnected]);

  useEffect(() => {
    if (!selectedConnection || form.webflowSiteId === selectedConnection.siteId) {
      return;
    }
    onChange({ ...form, webflowSiteId: selectedConnection.siteId });
  }, [form, onChange, selectedConnection]);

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
      <Rows spacing="1u">
        <Label htmlFor="webflow-connection">
          <FormattedMessage {...connectorSettingsMessages.connection} />
        </Label>
        {connections.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.connectWebflowFirst} />
          </Text>
        ) : (
          <Select
            value={form.webflowConnectionId || undefined}
            onValueChange={(connectionId) => {
              if (!connectionId) {
                return;
              }
              const connection = connections.find((entry) => entry.id === connectionId);
              if (!connection) {
                return;
              }
              onChange(applyWebflowConnection(form, connection, primaryTag));
            }}
            disabled={!webflowConnected}
          >
            <SelectTrigger
              id="webflow-connection"
              width="full"
              aria-invalid={Boolean(errors.webflowConnectionId)}
            >
              <SelectValue
                placeholder={intl.formatMessage(connectorSettingsMessages.selectWebflowConnection)}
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
        {errors.webflowConnectionId ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.webflowConnectionId}
          </Text>
        ) : null}
      </Rows>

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
          <List spacing="0.75u">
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
          <Text size="xsmall" tone="subtle">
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
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.webflowSourceLocaleHint} />
          </Text>
        )}
        {localeMappingRows.length > 0 ? (
          <List size="xsmall" tone="subtle" spacing="0.5u">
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

      <Rows spacing="1u">
        <Label htmlFor="webflow-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingWebflowTranslations} />
        </Label>
        <Select
          value={form.webflowExistingTranslationPolicy}
          onValueChange={(policy) => {
            const next = policy as WebflowExistingTranslationPolicy;
            if (next !== "seed_empty" && next !== "refresh_imported" && next !== "overwrite_all") {
              return;
            }
            onChange({ ...form, webflowExistingTranslationPolicy: next });
          }}
        >
          <SelectTrigger id="webflow-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                WEBFLOW_EXISTING_TRANSLATION_POLICY_LABELS[form.webflowExistingTranslationPolicy],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(WEBFLOW_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [WebflowExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingWebflowTranslationsHint} />
        </Text>
      </Rows>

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
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.publishPushedLocalesHint} />
        </Text>
      </Rows>
    </Box>
  );
}
