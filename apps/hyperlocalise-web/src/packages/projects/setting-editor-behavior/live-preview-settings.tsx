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
"use client";

import { useEffect, useEffectEvent, useId } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { TextSettingField } from "@/components/settings/text-setting";
import { useTextSetting } from "@/components/settings/use-text-setting";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { LoadingFields } from "@/components/ui/loading-shapes";
import { Section } from "@/components/ui/section";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";

import { projectLivePreviewSettingsMessages as messages } from "./live-preview-settings.messages";
import { MAX_LIVE_PREVIEW_SITES, readLivePreviewSites } from "./live-preview-sites";

const GUIDE_URL = "https://hyperlocalise.dev/platform/developers/live-preview-sdk";

/**
 * The staging websites that may show the project's drafts. The list is the project's consent: no
 * session is signed for a website that is not on it.
 */
export function LivePreviewSettings({
  sites: saved,
  loadFailed,
  canManage,
  onRetry,
  onSave,
  onDirtyChange,
}: {
  /** Undefined until loaded. */
  sites: readonly string[] | undefined;
  loadFailed: boolean;
  canManage: boolean;
  onRetry: () => void;
  onSave: (sites: string[]) => Promise<unknown>;
  /** Whether there is text to lose, so the page can ask before people leave. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const setting = useTextSetting({
    saved: saved?.join("\n") ?? "",
    clean: (text) => readLivePreviewSites(text).sites.join("\n"),
    // The list under the field says what is wrong in each line.
    check: (text) => {
      const { invalidLines, tooMany } = readLivePreviewSites(text);
      return invalidLines.length > 0 || tooMany ? "invalid" : null;
    },
    onSave: (text) => onSave(readLivePreviewSites(text).sites),
    failed: intl.formatMessage(messages.saveFailed),
  });
  const { invalidLines, tooMany } = readLivePreviewSites(setting.value);
  const { isDirty } = setting;
  const reportDirty = useEffectEvent((dirty: boolean) => onDirtyChange?.(dirty));
  useEffect(() => reportDirty(isDirty), [isDirty]);
  useEffect(() => () => reportDirty(false), []);

  return (
    <Section
      title={<FormattedMessage {...messages.title} />}
      description={
        <>
          <FormattedMessage {...messages.description} />{" "}
          <a
            href={GUIDE_URL}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-3 hover:text-foreground"
          >
            <FormattedMessage {...messages.guide} />
          </a>
        </>
      }
    >
      {loadFailed ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(messages.loadFailed)}
          onRetry={onRetry}
        />
      ) : saved === undefined ? (
        <LoadingFields fields={1} />
      ) : (
        <Rows spacing="1u">
          <Box display="flex" alignY="center" spacing="1u">
            <Label htmlFor={fieldId}>
              <FormattedMessage {...messages.label} />
            </Label>
            {setting.done}
          </Box>
          {canManage ? (
            <TextSettingField
              id={fieldId}
              label={intl.formatMessage(messages.label)}
              setting={setting}
              multiline
              font="mono"
              textKind="code"
              describedBy={`${fieldId}-hint`}
              errorId={`${fieldId}-error`}
            />
          ) : (
            <Textarea
              id={fieldId}
              value={setting.value}
              readOnly
              aria-describedby={`${fieldId}-hint`}
              font="mono"
              maxHeight="medium"
              rows={3}
            />
          )}
          <Text id={`${fieldId}-hint`} size="small" tone="subtle">
            <FormattedMessage {...messages.hint} values={{ max: MAX_LIVE_PREVIEW_SITES }} />
          </Text>
          {setting.error ? (
            <Box id={`${fieldId}-error`} role="alert">
              {invalidLines.map((line) => (
                <Text key={line} size="small" tone="critical">
                  <FormattedMessage {...messages.invalidLine} values={{ line }} />
                </Text>
              ))}
              {tooMany ? (
                <Text size="small" tone="critical">
                  <FormattedMessage
                    {...messages.tooMany}
                    values={{ max: MAX_LIVE_PREVIEW_SITES }}
                  />
                </Text>
              ) : null}
            </Box>
          ) : null}
          {setting.failure}
        </Rows>
      )}
    </Section>
  );
}
