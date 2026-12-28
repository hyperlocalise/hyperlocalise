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
import { useMemo, useState } from "react";
import { BracketsCurlyIcon, CodeIcon, FloppyDiskIcon, MagicWandIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { type MessageFormat, messageFormats } from "@/lib/i18n/message-format";
import { MAX_PLACEHOLDER_PATTERNS } from "@/lib/i18n/placeholder-patterns";

import type { FileSettingsDialogProps } from "./file-settings-dialog-props";
import { placeholderFormatDialogMessages as messages } from "./placeholder-format-dialog.messages";
import {
  PlaceholderPatternsField,
  readPlaceholderPatternsText,
} from "./placeholder-patterns-field";

const FORMAT_ICONS = {
  auto: <MagicWandIcon aria-hidden className="size-4 text-primary" />,
  icu: <BracketsCurlyIcon aria-hidden className="size-4 text-primary" />,
  i18next: <CodeIcon aria-hidden className="size-4 text-primary" />,
} satisfies Record<MessageFormat, unknown>;

const FORMAT_LABELS: Record<MessageFormat, MessageDescriptor> = {
  auto: messages.formatAuto,
  icu: messages.formatIcu,
  i18next: messages.formatI18next,
};

const FORMAT_HINTS: Record<MessageFormat, MessageDescriptor> = {
  auto: messages.formatAutoHint,
  icu: messages.formatIcuHint,
  i18next: messages.formatI18nextHint,
};

export type PlaceholderSettings = {
  messageFormat: MessageFormat;
  /** The patterns the file uses: its own, or the project's. */
  placeholderPatterns: string[];
  usesProjectPlaceholderPatterns: boolean;
  projectPlaceholderPatterns: string[];
};

export type PlaceholderSettingsUpdate = {
  messageFormat: MessageFormat;
  /** The file's own patterns; null uses the project's. */
  placeholderPatterns: string[] | null;
};

/** How placeholders are written in a file, and what else counts as one. */
export function PlaceholderFormatDialog({
  open,
  onOpenChange,
  settings,
  loadFailure,
  saving = false,
  failure,
  onSave,
}: FileSettingsDialogProps<PlaceholderSettings, PlaceholderSettingsUpdate>) {
  const intl = useIntl();
  const [selected, setSelected] = useState<MessageFormat | null>(null);
  const [patternsDraft, setPatternsDraft] = useState<string | null>(null);
  const [usesProjectDraft, setUsesProjectDraft] = useState<boolean | null>(null);

  const messageFormat = selected ?? settings?.messageFormat ?? null;
  const usesProjectPatterns = usesProjectDraft ?? settings?.usesProjectPlaceholderPatterns ?? false;
  const projectPatternsText = settings?.projectPlaceholderPatterns.join("\n") ?? "";
  const patternsText = usesProjectPatterns
    ? projectPatternsText
    : (patternsDraft ?? settings?.placeholderPatterns.join("\n") ?? "");
  const patternsDraftState = useMemo(
    () => readPlaceholderPatternsText(patternsText),
    [patternsText],
  );

  const formatLabel = intl.formatMessage(messages.formatLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={messageFormat === null}
      // The example under the patterns is not saved.
      hasChanges={
        settings != null &&
        (messageFormat !== settings.messageFormat ||
          usesProjectPatterns !== settings.usesProjectPlaceholderPatterns ||
          (!usesProjectPatterns && patternsText !== settings.placeholderPatterns.join("\n")))
      }
      pending={saving}
      failure={failure}
      onSubmit={() => {
        if (messageFormat) {
          onSave({
            messageFormat,
            placeholderPatterns: usesProjectPatterns ? null : patternsDraftState.patterns,
          });
        }
      }}
    >
      {loadFailure && !settings ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={loadFailure.reason}
          onRetry={loadFailure.onRetry}
          retrying={loadFailure.retrying}
        />
      ) : messageFormat === null ? (
        <Skeleton height={64} width="full" />
      ) : (
        <>
          <Box>
            <OptionRow
              label={formatLabel}
              help={<FormattedMessage {...FORMAT_HINTS[messageFormat]} />}
            >
              <OptionSelect
                label={formatLabel}
                value={messageFormat}
                disabled={saving}
                onValueChange={setSelected}
                options={messageFormats.map((format) => ({
                  value: format,
                  label: intl.formatMessage(FORMAT_LABELS[format]),
                  icon: FORMAT_ICONS[format],
                }))}
              />
            </OptionRow>
            <OptionRow label={<FormattedMessage {...messages.patternsRowLabel} />}>
              <OptionCheckbox
                checked={usesProjectPatterns}
                disabled={saving}
                onCheckedChange={(next) => {
                  if (!next && patternsDraft === null && settings) {
                    // Start the file's own list from what it uses now.
                    setPatternsDraft(settings.placeholderPatterns.join("\n"));
                  }
                  setUsesProjectDraft(next);
                }}
              >
                <FormattedMessage {...messages.useProjectPatterns} />
              </OptionCheckbox>
            </OptionRow>
          </Box>
          <PlaceholderPatternsField
            label={<FormattedMessage {...messages.patternsLabel} />}
            hint={
              usesProjectPatterns ? (
                projectPatternsText === "" ? (
                  <FormattedMessage {...messages.projectPatternsEmptyHint} />
                ) : (
                  <FormattedMessage {...messages.projectPatternsHint} />
                )
              ) : (
                <FormattedMessage
                  {...messages.patternsHint}
                  values={{ max: MAX_PLACEHOLDER_PATTERNS }}
                />
              )
            }
            text={patternsText}
            readOnly={usesProjectPatterns}
            disabled={saving}
            onTextChange={setPatternsDraft}
          />
        </>
      )}
    </FormDialog>
  );
}
