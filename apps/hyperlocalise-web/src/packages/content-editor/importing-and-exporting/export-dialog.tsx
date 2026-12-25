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
import type { ReactNode } from "react";
import {
  DownloadSimpleIcon,
  FileCodeIcon,
  FileCsvIcon,
  FileDocIcon,
  FileXlsIcon,
  FunnelSimpleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PropertyPill } from "@/components/ui/property-menu";
import {
  contentEditorFilteredExportFormats,
  type ContentEditorFilteredExportFormat,
} from "@/lib/projects/content-editor/content-editor-filtered-export";

import { contentEditorExportDialogMessages as messages } from "./export-dialog.messages";

/** What each format is for, which its name alone doesn't say. */
const FORMATS: Record<
  ContentEditorFilteredExportFormat,
  { icon: ReactNode; note: MessageDescriptor }
> = {
  csv: {
    icon: <FileCsvIcon className="size-4 text-success" aria-hidden />,
    note: messages.csvNote,
  },
  docx: {
    icon: <FileDocIcon className="size-4 text-info" aria-hidden />,
    note: messages.docxNote,
  },
  tmx: {
    icon: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
    note: messages.tmxNote,
  },
  xlf: {
    icon: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
    note: messages.xlfNote,
  },
  xliff: {
    icon: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
    note: messages.xliffNote,
  },
  xlsx: {
    icon: <FileXlsIcon className="size-4 text-success" aria-hidden />,
    note: messages.xlsxNote,
  },
};

export function ContentEditorExportDialog({
  open,
  onOpenChange,
  filterLabel,
  format,
  onFormatChange,
  isDownloading = false,
  onDownload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filterLabel: string;
  format: ContentEditorFilteredExportFormat;
  onFormatChange: (format: ContentEditorFilteredExportFormat) => void;
  isDownloading?: boolean;
  onDownload: (format: ContentEditorFilteredExportFormat) => void;
}) {
  const intl = useIntl();

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} values={{ filter: filterLabel }} />}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.download} />}
      note={<FormattedMessage {...messages.importAgain} />}
      pending={isDownloading}
      onSubmit={() => {
        onDownload(format);
        onOpenChange(false);
      }}
    >
      <Box>
        <OptionRow label={<FormattedMessage {...messages.stringsLabel} />}>
          <PropertyPill disabled icon={<FunnelSimpleIcon />}>
            {filterLabel}
          </PropertyPill>
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.formatLabel} />}
          help={<FormattedMessage {...FORMATS[format].note} />}
        >
          <OptionSelect
            label={intl.formatMessage(messages.formatLabel)}
            value={format}
            disabled={isDownloading}
            onValueChange={onFormatChange}
            options={contentEditorFilteredExportFormats.map((option) => ({
              value: option,
              label: option.toUpperCase(),
              description: intl.formatMessage(FORMATS[option].note),
              icon: FORMATS[option].icon,
            }))}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
