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
import { DownloadSimpleIcon, GlobeIcon, TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { StatusIcon } from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";

import {
  ExportFormatField,
  ExportMetadataField,
  exportMetadataWarning,
} from "./choosing-details/export-fields";
import { exportMemoryDialogMessages as messages } from "./export-memory-dialog.messages";
import { exportedLocalePair, type MemoryExportOptions } from "./memory-export";

/** How many entries the file would hold now. */
export type MemoryExportEstimate = number | "loading" | "failed";

/** Exports a whole memory, or one pair of its locales, to a file. */
export function ExportMemoryDialog({
  open,
  options,
  onOptionsChange,
  localeCoverage,
  estimate,
  onExport,
  onClose,
}: {
  open: boolean;
  /** Start with `initialMemoryExportOptions`. */
  options: MemoryExportOptions;
  onOptionsChange: (options: MemoryExportOptions) => void;
  /** The locales of the memory. */
  localeCoverage: string[];
  estimate: MemoryExportEstimate;
  /** Starts the export. Reject with an `Error` whose message says why it did not. */
  onExport: (options: MemoryExportOptions) => Promise<unknown>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const exporting = useAction({
    onStart: failure.clear,
    run: onExport,
    onDone: onClose,
    onFail: (_, error) => failure.show(intl.formatMessage(messages.exportFailed), error),
  });
  const change = (patch: Partial<MemoryExportOptions>) => onOptionsChange({ ...options, ...patch });
  const pair = exportedLocalePair(options);
  const locales = memoryLocaleOptions([...localeCoverage, options.sourceLocale]);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        failure.clear();
        if (!nextOpen) onClose();
      }}
      failure={failure.notice}
      title={<FormattedMessage {...messages.exportTitle} />}
      description={<FormattedMessage {...messages.exportDescription} />}
      submitLabel={<FormattedMessage {...messages.exportDownload} />}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      pending={exporting.isPending}
      warning={exportMetadataWarning(options.metadata)}
      note={
        typeof estimate === "number" ? (
          <FormattedMessage {...messages.exportEstimate} values={{ count: estimate }} />
        ) : (
          <FormattedMessage
            {...(estimate === "failed"
              ? messages.exportEstimateFailed
              : messages.exportEstimateLoading)}
          />
        )
      }
      onSubmit={() => exporting.start(options)}
    >
      <Box>
        <ExportFormatField
          value={options.format}
          disabled={exporting.isPending}
          onValueChange={(format) => change({ format })}
        />
        <OptionRow label={<FormattedMessage {...messages.exportLocalesLabel} />}>
          <LocaleMenu
            showCaret
            allowOther
            name={intl.formatMessage(messages.sourceLocaleLabel)}
            icon={<GlobeIcon />}
            value={pair?.sourceLocale ?? null}
            locales={locales}
            all={
              options.format === "xliff"
                ? undefined
                : {
                    label: intl.formatMessage(messages.exportLocalesAll),
                    onSelect: () => change({ allLocales: true }),
                  }
            }
            disabled={exporting.isPending}
            onValueChange={(sourceLocale) => change({ sourceLocale, allLocales: false })}
          />
          {pair ? (
            <>
              <Text tagName="span" size="inherit" tone="subtle">
                <FormattedMessage {...messages.exportLocalesTo} />
              </Text>
              <LocaleMenu
                showCaret
                allowOther
                name={intl.formatMessage(messages.targetLocaleLabel)}
                icon={<TranslateIcon />}
                value={pair.targetLocale}
                locales={locales}
                disabled={exporting.isPending}
                onValueChange={(targetLocale) => change({ targetLocale })}
              />
            </>
          ) : null}
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.exportReviewStatusLabel} />}>
          <OptionSelect
            label={intl.formatMessage(messages.exportReviewStatusLabel)}
            value={options.reviewStatus}
            disabled={exporting.isPending}
            onValueChange={(reviewStatus) => change({ reviewStatus })}
            options={[
              {
                value: "approved",
                label: intl.formatMessage(messages.exportReviewStatusApproved),
                icon: <StatusIcon status="passed" />,
              },
              {
                value: "all",
                label: intl.formatMessage(messages.exportReviewStatusAll),
                icon: <TranslationMemoriesIcon className="size-4" aria-hidden />,
              },
            ]}
          />
        </OptionRow>
        <ExportMetadataField
          value={options.metadata}
          disabled={exporting.isPending}
          onValueChange={(metadata) => change({ metadata })}
        />
      </Box>
    </FormDialog>
  );
}
