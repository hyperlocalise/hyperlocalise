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
import { useEffect, useEffectEvent } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { TextSettingField } from "@/components/settings/text-setting";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingFields } from "@/components/ui/loading-shapes";
import { Section } from "@/components/ui/section";
import { MAX_PLACEHOLDER_PATTERNS } from "@/lib/i18n/placeholder-patterns";
import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "@/packages/files/changing-files/placeholder-patterns-field";

import { projectPlaceholderPatternsSettingsMessages as messages } from "./placeholder-patterns-settings.messages";

/**
 * The project's default custom placeholder patterns. Files without their own patterns use them,
 * so a change applies to those files right away.
 */
export function PlaceholderPatternsSettings({
  patterns: saved,
  loadError,
  canManage,
  onRetry,
  onSave,
  onDirtyChange,
}: {
  /** Undefined until loaded. */
  patterns: readonly string[] | undefined;
  loadError: string | null;
  canManage: boolean;
  onRetry: () => void;
  onSave: (patterns: string[]) => Promise<unknown>;
  /** Whether there is text to lose, so the page can ask before people leave. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const setting = useTextSetting({
    saved: saved?.join("\n") ?? "",
    clean: (text) => readPlaceholderPatternsText(text).patterns.join("\n"),
    // The field says what is wrong in each line.
    check: (text) => (readPlaceholderPatternsText(text).invalid ? "invalid" : null),
    onSave: (text) => onSave(readPlaceholderPatternsText(text).patterns),
    failed: intl.formatMessage(messages.saveFailed),
  });
  const { isDirty } = setting;
  const reportDirty = useEffectEvent((dirty: boolean) => onDirtyChange?.(dirty));
  useEffect(() => reportDirty(isDirty), [isDirty]);
  useEffect(() => () => reportDirty(false), []);

  return (
    <Section
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
    >
      {loadError ? (
        <LoadError size="compact" title={loadError} onRetry={onRetry} />
      ) : saved === undefined ? (
        <LoadingFields fields={1} />
      ) : (
        <Rows spacing="2u">
          <PlaceholderPatternsField
            label={<FormattedMessage {...messages.label} />}
            done={setting.done}
            hint={
              <FormattedMessage {...messages.hint} values={{ max: MAX_PLACEHOLDER_PATTERNS }} />
            }
            text={setting.value}
            readOnly={!canManage}
            showErrors={setting.error !== null}
            control={
              canManage
                ? (field) => (
                    <TextSettingField
                      {...field}
                      label={intl.formatMessage(messages.label)}
                      setting={setting}
                      multiline
                      font="mono"
                      textKind="code"
                    />
                  )
                : undefined
            }
          />
          {setting.failure}
        </Rows>
      )}
    </Section>
  );
}
