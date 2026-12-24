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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  MEMORY_EXPORT_METADATA_FIELDS,
  MEMORY_INTERCHANGE_FORMATS,
  type MemoryExportMetadataField,
  type MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";

import { tmImportExportPanelMessages as messages } from "./tm-import-export-panel.messages";
import { OptionToggle } from "./tm-import-options";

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
  return (
    <Box display="grid" spacing="1u">
      <OptionToggle
        label={intl.formatMessage(messages.exportFormatLabel)}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        options={formats.map((format) => ({
          value: format,
          label: intl.formatMessage(exportFormatMessages[format]),
        }))}
      />
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...(notes?.[value] ?? exportFormatNoteMessages[value])} />
      </Text>
    </Box>
  );
}

export function TmExportMetadataFields({
  value,
  disabled,
  onValueChange,
}: {
  value: ReadonlySet<MemoryExportMetadataField>;
  disabled?: boolean;
  onValueChange: (value: ReadonlySet<MemoryExportMetadataField>) => void;
}) {
  const change = (field: MemoryExportMetadataField, included: boolean) => {
    const next = new Set(value);
    if (included) next.add(field);
    else next.delete(field);
    onValueChange(next);
  };
  return (
    <fieldset className="grid gap-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-medium text-foreground">
        <FormattedMessage {...messages.exportMetadataLabel} />
      </legend>
      <Row spacing="2u" spacingY="1u" wrap="wrap" constrainChildren={false} width="auto">
        {MEMORY_EXPORT_METADATA_FIELDS.map((field) => (
          <Row key={field} spacing="1u" alignY="center" width="auto">
            <Checkbox
              id={`tm-export-metadata-${field}`}
              checked={value.has(field)}
              disabled={disabled}
              onCheckedChange={(checked) => change(field, checked === true)}
            />
            <Label htmlFor={`tm-export-metadata-${field}`} weight="regular">
              <FormattedMessage {...exportMetadataMessages[field]} />
            </Label>
          </Row>
        ))}
      </Row>
      {!value.has("keys") || !value.has("context") ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.exportMetadataIdentityNote} />
        </Text>
      ) : null}
    </fieldset>
  );
}
