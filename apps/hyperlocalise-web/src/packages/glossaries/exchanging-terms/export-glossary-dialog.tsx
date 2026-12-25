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
  FileXlsIcon,
  FunnelSimpleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { GlossariesIcon } from "@/components/ui/app-icons";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";

import { exportGlossaryDialogMessages as messages } from "./export-glossary-dialog.messages";

export type GlossaryExportFormat = "csv" | "tbx" | "xlsx";
/** All concepts, or only the ones the list shows. */
export type GlossaryExportScope = "complete" | "filtered";

const FORMATS = [
  {
    value: "tbx",
    note: messages.exportFormatTbxNote,
    icon: <FileCodeIcon className="size-4 text-primary" aria-hidden />,
  },
  {
    value: "csv",
    note: messages.exportFormatCsvNote,
    icon: <FileCsvIcon className="size-4 text-success" aria-hidden />,
  },
  {
    value: "xlsx",
    note: messages.exportFormatXlsxNote,
    icon: <FileXlsIcon className="size-4 text-success" aria-hidden />,
  },
] as const satisfies readonly { value: GlossaryExportFormat; [key: string]: unknown }[];

/** Picks the file type and which concepts go in it. */
export function ExportGlossaryDialog({
  open,
  onOpenChange,
  format,
  onFormatChange,
  scope,
  onScopeChange,
  canExportFiltered,
  filterCount,
  pending,
  failure,
  onExport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  format: GlossaryExportFormat;
  onFormatChange: (format: GlossaryExportFormat) => void;
  scope: GlossaryExportScope;
  onScopeChange: (scope: GlossaryExportScope) => void;
  canExportFiltered: boolean;
  /** How many filters the list has on. */
  filterCount: number;
  pending: boolean;
  /** Why the last try failed, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onExport: () => void;
}) {
  const { formatMessage: t } = useIntl();
  const formatNote = FORMATS.find((option) => option.value === format)?.note;
  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
      size="lg"
      title={<FormattedMessage {...messages.exportGlossaryTitle} />}
      description={<FormattedMessage {...messages.exportGlossaryDescription} />}
      failure={failure}
      submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.exportStart} />}
      submitDisabled={scope === "filtered" && !canExportFiltered}
      pending={pending}
      onSubmit={onExport}
    >
      <Box>
        <OptionRow
          label={t(messages.exportFormatLabel)}
          help={formatNote ? t(formatNote) : undefined}
        >
          <OptionSelect
            label={t(messages.exportFormatLabel)}
            value={format}
            disabled={pending}
            onValueChange={onFormatChange}
            options={FORMATS.map(({ value, note, icon }) => ({
              value,
              label: value.toUpperCase(),
              description: t(note),
              icon,
            }))}
          />
        </OptionRow>
        <OptionRow
          label={t(messages.exportScopeLabel)}
          help={
            !canExportFiltered
              ? t(messages.exportFilteredHint)
              : scope === "filtered"
                ? t(messages.exportFilteredSummary)
                : undefined
          }
        >
          <OptionSelect
            label={t(messages.exportScopeLabel)}
            value={scope}
            disabled={pending || !canExportFiltered}
            onValueChange={onScopeChange}
            options={[
              {
                value: "complete",
                label: t(messages.exportScopeComplete),
                icon: <GlossariesIcon className="size-4" aria-hidden />,
              },
              {
                value: "filtered",
                label: `${t(messages.exportScopeFiltered)}${filterCount > 0 ? ` (${filterCount})` : ""}`,
                icon: <FunnelSimpleIcon className="size-4 text-primary" aria-hidden />,
              },
            ]}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
}
