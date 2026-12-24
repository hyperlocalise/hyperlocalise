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
import { useEffect, useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { apiClient } from "@/lib/api-client-instance";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import type { ZendeskConnectionSummary } from "@/lib/zendesk/types";
import { mapProjectLocalesToZendesk, type ZendeskLocaleTarget } from "@/lib/zendesk/zendesk-locale";

import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

type ExistingTranslationPolicy = WorkspaceAutomationFormState["zendeskExistingTranslationPolicy"];

const POLICY_LABELS: Record<ExistingTranslationPolicy, MessageDescriptor> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

const SKIPPED_LABELS: Record<
  NonNullable<ZendeskLocaleTarget["skippedReason"]>,
  MessageDescriptor
> = {
  target_locale_unmapped: connectorSettingsMessages.noMatchingZendeskLanguage,
  target_locale_shared: connectorSettingsMessages.sharedZendeskLanguage,
  target_locale_is_source: connectorSettingsMessages.sharedZendeskLanguage,
};

export function WorkspaceAutomationZendeskSettings({
  organizationSlug,
  form,
  errors,
  zendeskConnected,
  connections,
  projectSourceLocale,
  projectTargetLocales = [],
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  errors: WorkspaceAutomationFieldErrors;
  zendeskConnected: boolean;
  connections: ZendeskConnectionSummary[];
  projectSourceLocale?: string | null;
  projectTargetLocales?: string[];
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const intl = useIntl();
  const connectionId = form.zendeskConnectionId;
  const selectedConnection = connections.find((connection) => connection.id === connectionId);

  const helpCenterQuery = useQuery({
    queryKey: ["zendesk-help-center", organizationSlug, connectionId],
    enabled: Boolean(selectedConnection),
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["zendesk-connections"][
        ":connectionId"
      ]["help-center"].$get({ param: { organizationSlug, connectionId } });
      if (!response.ok) {
        throw new Error("Failed to load the Zendesk help center");
      }
      return (await response.json()).zendeskHelpCenter;
    },
  });
  const helpCenter = helpCenterQuery.data;

  const firstConnectionId = connections[0]?.id;
  useEffect(() => {
    if (!connectionId && firstConnectionId) {
      onChange({ ...form, zendeskConnectionId: firstConnectionId });
    }
  }, [connectionId, firstConnectionId, form, onChange]);

  const mapping = useMemo(
    () =>
      helpCenter
        ? mapProjectLocalesToZendesk({
            projectSourceLocale: projectSourceLocale?.trim() || "en",
            projectTargetLocales,
            zendeskLocales: helpCenter.locales,
          })
        : null,
    [helpCenter, projectSourceLocale, projectTargetLocales],
  );

  function toggleSection(sectionId: string) {
    const selected = form.zendeskSectionIds;
    onChange({
      ...form,
      zendeskSectionIds: selected.includes(sectionId)
        ? selected.filter((id) => id !== sectionId)
        : [...selected, sectionId],
    });
  }

  /** What stands in for the sections or languages until the help center has loaded. */
  function renderHelpCenter(loading: MessageDescriptor, content: () => ReactNode) {
    if (!selectedConnection) {
      return (
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.selectConnectionFirst} />
        </Text>
      );
    }
    if (helpCenterQuery.isPending) {
      return (
        <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
          <Spinner />
          <FormattedMessage {...loading} />
        </Row>
      );
    }
    return helpCenterQuery.isError ? null : content();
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
        <Label htmlFor="zendesk-connection">
          <FormattedMessage {...connectorSettingsMessages.connection} />
        </Label>
        {connections.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...connectorSettingsMessages.connectZendeskFirst} />
          </Text>
        ) : (
          <Select
            value={connectionId || undefined}
            onValueChange={(next) => {
              if (next) {
                onChange({ ...form, zendeskConnectionId: next, zendeskSectionIds: [] });
              }
            }}
            disabled={!zendeskConnected}
          >
            <SelectTrigger
              id="zendesk-connection"
              width="full"
              aria-invalid={Boolean(errors.zendeskConnectionId)}
            >
              <SelectValue
                placeholder={intl.formatMessage(connectorSettingsMessages.selectZendeskConnection)}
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
        {errors.zendeskConnectionId ? (
          <Text data-slot="field-error" size="small" tone="critical">
            {errors.zendeskConnectionId}
          </Text>
        ) : null}
        {helpCenterQuery.isError ? (
          <Text size="small" tone="critical">
            <FormattedMessage {...connectorSettingsMessages.zendeskLoadError} />
          </Text>
        ) : null}
      </Rows>

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...connectorSettingsMessages.zendeskSections} />
        </Label>
        {renderHelpCenter(connectorSettingsMessages.loadingZendeskSections, () =>
          helpCenter?.sections.length ? (
            <ScrollArea overscroll="contain" maxHeight="small" frame="outline">
              <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
                {helpCenter.sections.map((section) => (
                  <label key={section.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.zendeskSectionIds.includes(section.id)}
                      onCheckedChange={() => toggleSection(section.id)}
                    />
                    <Text tagName="span" lineClamp={1} size="inherit">
                      {section.name}{" "}
                      {section.categoryName ? (
                        <Text tagName="span" tone="subtle" size="inherit">
                          ({section.categoryName})
                        </Text>
                      ) : null}
                    </Text>
                  </label>
                ))}
              </Box>
            </ScrollArea>
          ) : (
            <Text size="small" tone="subtle">
              <FormattedMessage {...connectorSettingsMessages.noZendeskSections} />
            </Text>
          ),
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.zendeskSectionsHint} />
        </Text>
      </Rows>

      <SettingCheckbox
        label={connectorSettingsMessages.zendeskIncludeDrafts}
        checked={form.zendeskIncludeDrafts}
        onChange={(checked) => onChange({ ...form, zendeskIncludeDrafts: checked })}
      />

      <Rows spacing="1u">
        <Label>
          <FormattedMessage {...connectorSettingsMessages.languages} />
        </Label>
        {renderHelpCenter(connectorSettingsMessages.loadingLanguages, () =>
          mapping && !mapping.sourceLocale ? (
            <Text size="small" tone="critical">
              <FormattedMessage {...connectorSettingsMessages.zendeskSourceMissing} />
            </Text>
          ) : mapping?.targets.length ? (
            <List size="small" tone="subtle" spacing="0.5u">
              {mapping.targets.map((target) => (
                <ListItem key={target.projectLocale}>
                  {formatLocaleOptionLabel(intl, target.projectLocale)}
                  {" → "}
                  {target.zendeskLocale === null
                    ? intl.formatMessage(SKIPPED_LABELS[target.skippedReason])
                    : target.zendeskLocale}
                </ListItem>
              ))}
            </List>
          ) : (
            <Text size="small" tone="subtle">
              <FormattedMessage {...connectorSettingsMessages.pickProjectWithTargets} />
            </Text>
          ),
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.zendeskLanguagesHint} />
        </Text>
      </Rows>

      <Rows spacing="1u">
        <Label htmlFor="zendesk-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingZendeskTranslations} />
        </Label>
        <Select
          value={form.zendeskExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (policy) {
              onChange({
                ...form,
                zendeskExistingTranslationPolicy: policy as ExistingTranslationPolicy,
              });
            }
          }}
        >
          <SelectTrigger id="zendesk-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(POLICY_LABELS[form.zendeskExistingTranslationPolicy])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(POLICY_LABELS).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingZendeskTranslationsHint} />
        </Text>
      </Rows>

      <SettingCheckbox
        label={connectorSettingsMessages.zendeskPublish}
        hint={connectorSettingsMessages.zendeskPublishHint}
        checked={form.zendeskPublishTranslations}
        onChange={(checked) => onChange({ ...form, zendeskPublishTranslations: checked })}
      />
      <SettingCheckbox
        label={connectorSettingsMessages.zendeskOverwrite}
        hint={connectorSettingsMessages.zendeskOverwriteHint}
        checked={form.zendeskOverwriteRemoteChanges}
        onChange={(checked) => onChange({ ...form, zendeskOverwriteRemoteChanges: checked })}
      />
    </Box>
  );
}

function SettingCheckbox({
  label,
  hint,
  checked,
  onChange,
}: {
  label: MessageDescriptor;
  hint?: MessageDescriptor;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Rows spacing="1u">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} />
        <FormattedMessage {...label} />
      </label>
      {hint ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...hint} />
        </Text>
      ) : null}
    </Rows>
  );
}
