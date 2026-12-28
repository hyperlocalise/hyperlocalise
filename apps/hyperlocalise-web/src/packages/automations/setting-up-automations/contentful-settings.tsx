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
import { FormattedMessage, useIntl } from "react-intl";

import { OptionCheckbox, OptionInput, OptionRow } from "@/components/ui/option-row";
import type { ContentfulConnectionOption } from "@/packages/automations/choosing-triggers/contentful-content-types";

import { automationEditorMessages as editorMessages } from "./automation-editor.messages";
import type { AutomationToolSettings } from "./automation-tool";
import { automationToolsMessages as messages } from "./automation-tools.messages";
import { ConnectionValue, LanguagesMenu } from "./tool-values";

type ContentfulProps = {
  connections: readonly ContentfulConnectionOption[];
  settings: AutomationToolSettings;
};

export function ContentfulConnectionValue({
  connections,
  settings: { form, onChange },
}: ContentfulProps) {
  const intl = useIntl();
  return (
    <ConnectionValue
      value={form.contentfulConnectionId}
      connections={connections.map(({ id, displayName, enabled }) => ({
        id,
        label: enabled
          ? displayName
          : intl.formatMessage(editorMessages.connectionDisabledSuffix, { name: displayName }),
      }))}
      onChange={(contentfulConnectionId) =>
        onChange({
          ...form,
          contentfulConnectionId,
          contentfulContentTypeIds:
            connections.find(({ id }) => id === contentfulConnectionId)?.contentTypeIds ??
            form.contentfulContentTypeIds,
        })
      }
    />
  );
}

export function ContentfulLanguagesValue({
  settings: { form, onChange, projectTargetLocales = [] },
}: Pick<ContentfulProps, "settings">) {
  const intl = useIntl();
  return (
    <LanguagesMenu
      values={form.contentfulTargetLocales}
      locales={projectTargetLocales}
      emptyMessage={intl.formatMessage(editorMessages.chooseProjectForTargetLocales)}
      onChange={(contentfulTargetLocales) => onChange({ ...form, contentfulTargetLocales })}
    />
  );
}

/** What the Contentful tool translates, and what it does with the result. */
export function ContentfulSettings({ connections, settings }: ContentfulProps) {
  const intl = useIntl();
  const { disabled, errors, form, onChange } = settings;
  const entryLabel = intl.formatMessage(editorMessages.entryIdLabel);
  return (
    <>
      <OptionRow
        label={<FormattedMessage {...messages.connection} />}
        error={errors.contentfulConnectionId}
      >
        <ContentfulConnectionValue connections={connections} settings={settings} />
      </OptionRow>
      {form.triggerMode === "scheduled" ? (
        <OptionRow label={entryLabel} error={errors.contentfulEntryId}>
          <OptionInput
            label={entryLabel}
            width="full"
            value={form.contentfulEntryId}
            invalid={Boolean(errors.contentfulEntryId)}
            disabled={disabled}
            placeholder={intl.formatMessage(editorMessages.contentfulEntryIdPlaceholder)}
            onValueChange={(contentfulEntryId) => onChange({ ...form, contentfulEntryId })}
          />
        </OptionRow>
      ) : null}
      <OptionRow
        label={<FormattedMessage {...editorMessages.targetLocalesLabel} />}
        error={errors.contentfulTargetLocales}
      >
        <ContentfulLanguagesValue settings={settings} />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.options} />}>
        <OptionCheckbox
          checked={form.contentfulRunQa}
          disabled={disabled}
          onCheckedChange={(contentfulRunQa) => onChange({ ...form, contentfulRunQa })}
        >
          <FormattedMessage {...editorMessages.runQa} />
        </OptionCheckbox>
        <OptionCheckbox
          checked={form.contentfulWriteDrafts}
          disabled={disabled}
          onCheckedChange={(contentfulWriteDrafts) => onChange({ ...form, contentfulWriteDrafts })}
        >
          <FormattedMessage {...editorMessages.writeDrafts} />
        </OptionCheckbox>
        <OptionCheckbox
          checked={form.contentfulOverwriteDraftLocales}
          disabled={disabled}
          onCheckedChange={(contentfulOverwriteDraftLocales) =>
            onChange({ ...form, contentfulOverwriteDraftLocales })
          }
        >
          <FormattedMessage {...editorMessages.overwriteTargets} />
        </OptionCheckbox>
      </OptionRow>
    </>
  );
}
