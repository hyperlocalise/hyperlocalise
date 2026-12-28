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
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { OptionCheckbox, OptionRow } from "@/components/ui/option-row";
import { ScrollArea } from "@/components/ui/scroll-area";

import type { LoadFailure } from "./file-settings-dialog-props";
import {
  allSheetsAreSkipped,
  chooseAllSheets,
  chooseSheet,
  skippedSheetsOf,
  type ImportSettingsDraft,
} from "./import-filters-draft";
import { importFiltersDialogMessages as messages } from "./import-filters-dialog.messages";

/** The visible sheets of an Excel file, which the app reads from the file. */
export type ImportFiltersSheets = {
  /** Null until they are loaded. */
  names: readonly string[] | null;
  loadFailure?: LoadFailure | null;
};

/** Ticks the sheets that are translated, all of them until somebody clears one. */
export function ImportFiltersSheetsRow({
  sheets,
  draft,
  error,
  disabled,
  onDraftChange,
}: {
  sheets: ImportFiltersSheets;
  draft: ImportSettingsDraft;
  error?: string | null;
  disabled: boolean;
  onDraftChange: (draft: ImportSettingsDraft) => void;
}) {
  const { names, loadFailure } = sheets;
  if (!names) {
    return loadFailure ? (
      <OptionRow label={<FormattedMessage {...messages.excelSheetsLabel} />}>
        <Box width="full" paddingStart="1u">
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.excelSheetsLoadFailed} />}
            description={loadFailure.reason}
            onRetry={loadFailure.onRetry}
            retrying={loadFailure.retrying}
          />
        </Box>
      </OptionRow>
    ) : null;
  }
  // With one sheet there is nothing to choose.
  if (names.length < 2) return null;

  const skipped = skippedSheetsOf(draft, names);
  return (
    <OptionRow
      label={<FormattedMessage {...messages.excelSheetsLabel} />}
      help={<FormattedMessage {...messages.excelSheetsHint} />}
      error={error}
    >
      <Box width="full">
        <ScrollArea maxHeight="medium">
          <Box paddingY="0.5u">
            <Rows spacing="0.5u">
              <OptionCheckbox
                checked={
                  skipped.size === 0
                    ? true
                    : allSheetsAreSkipped(draft, names)
                      ? false
                      : "indeterminate"
                }
                disabled={disabled}
                onCheckedChange={(checked) => onDraftChange(chooseAllSheets(draft, names, checked))}
              >
                <FormattedMessage {...messages.excelSheetsAll} />
              </OptionCheckbox>
              {names.map((name) => (
                <OptionCheckbox
                  key={name}
                  checked={!skipped.has(name)}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    onDraftChange(chooseSheet(draft, names, name, checked))
                  }
                >
                  {name}
                </OptionCheckbox>
              ))}
            </Rows>
          </Box>
        </ScrollArea>
      </Box>
    </OptionRow>
  );
}
