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
  CalendarBlankIcon,
  FileCodeIcon,
  FileCsvIcon,
  FileXlsIcon,
  KeyIcon,
  PaperclipIcon,
  TextAlignLeftIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";

import { OptionMultiSelect, OptionRow, OptionSelect } from "@/components/ui/option-row";
import {
  MEMORY_EXPORT_METADATA_FIELDS,
  MEMORY_INTERCHANGE_FORMATS,
  type MemoryExportMetadataField,
  type MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";

import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";

// What TMX exports held before the choice existed. Project names are left for the user to add.
export const DEFAULT_EXPORT_METADATA: MemoryExportMetadataField[] = [
  "keys",
  "context",
  "author",
  "dates",
];

const exportFormatMessages = {
  tmx: messages.exportFormatTmx,
  xliff: messages.exportFormatXliff,
  xlsx: messages.exportFormatXlsx,
  csv: messages.exportFormatCsv,
} satisfies Record<MemoryInterchangeFormat, unknown>;

const EXPORT_FORMAT_ICONS: Record<MemoryInterchangeFormat, ReactNode> = {
  tmx: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
  xliff: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
  xlsx: <FileXlsIcon className="size-4 text-success" aria-hidden />,
  csv: <FileCsvIcon className="size-4 text-success" aria-hidden />,
};

const EXPORT_METADATA_ICONS: Record<MemoryExportMetadataField, ReactNode> = {
  keys: <KeyIcon aria-hidden />,
  context: <TextAlignLeftIcon aria-hidden />,
  project: <ProjectsIcon aria-hidden />,
  author: <UserCircleIcon aria-hidden />,
  dates: <CalendarBlankIcon aria-hidden />,
};

const exportFormatNoteMessages = {
  tmx: messages.exportFormatTmxNote,
  xliff: messages.exportFormatXliffNote,
  xlsx: messages.exportFormatXlsxNote,
  csv: messages.exportFormatCsvNote,
} satisfies Record<MemoryInterchangeFormat, unknown>;

const exportMetadataMessages = {
  keys: messages.exportMetadataKeys,
  context: messages.exportMetadataContext,
  project: messages.exportMetadataProject,
  author: messages.exportMetadataAuthor,
  dates: messages.exportMetadataDates,
} satisfies Record<MemoryExportMetadataField, unknown>;

export function TmExportFormatField({
  value,
  formats = MEMORY_INTERCHANGE_FORMATS,
  notes,
  disabled,
  onValueChange,
}: {
  value: MemoryInterchangeFormat;
  formats?: readonly MemoryInterchangeFormat[];
  /** Notes that replace the ones for an export of the whole memory. */
  notes?: Partial<Record<MemoryInterchangeFormat, MessageDescriptor>>;
  disabled?: boolean;
  onValueChange: (value: MemoryInterchangeFormat) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.exportFormatLabel);
  const note = (format: MemoryInterchangeFormat) =>
    intl.formatMessage(notes?.[format] ?? exportFormatNoteMessages[format]);
  return (
    <OptionRow label={label} help={note(value)}>
      <OptionSelect
        label={label}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        options={formats.map((format) => ({
          value: format,
          label: intl.formatMessage(exportFormatMessages[format]),
          description: note(format),
          icon: EXPORT_FORMAT_ICONS[format],
        }))}
      />
    </OptionRow>
  );
}

export function TmExportMetadataField({
  value,
  disabled,
  onValueChange,
}: {
  value: ReadonlySet<MemoryExportMetadataField>;
  disabled?: boolean;
  onValueChange: (value: ReadonlySet<MemoryExportMetadataField>) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.exportMetadataLabel);
  return (
    <OptionRow label={label}>
      <OptionMultiSelect
        label={label}
        value={value}
        icon={<PaperclipIcon />}
        empty={intl.formatMessage(messages.exportMetadataNone)}
        disabled={disabled}
        onValueChange={onValueChange}
        options={MEMORY_EXPORT_METADATA_FIELDS.map((field) => ({
          value: field,
          label: intl.formatMessage(exportMetadataMessages[field]),
          icon: EXPORT_METADATA_ICONS[field],
        }))}
      />
    </OptionRow>
  );
}

/** Goes in the dialog's `warning`: what the file lacks when it is imported again. */
export function tmExportMetadataWarning(value: ReadonlySet<MemoryExportMetadataField>) {
  return value.has("keys") && value.has("context") ? null : (
    <FormattedMessage {...messages.exportMetadataIdentityNote} />
  );
}
