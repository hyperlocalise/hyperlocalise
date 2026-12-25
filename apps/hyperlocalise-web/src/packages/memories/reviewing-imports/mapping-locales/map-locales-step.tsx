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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  initialMemoryImportLocaleMapping,
  memoryImportMappingKeepsUnits,
  type MemoryImportFileLocale,
  type MemoryImportLocaleMapping,
} from "../memory-import-review";

import type { MemoryImportOptions } from "@/packages/memories/importing-entries/memory-import-options";
import { MemoryImportOptionsFields } from "@/packages/memories/importing-entries/memory-import-options-fields";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";
import type { MemoryImportChoices } from "../memory-import";
import { ImportLocaleSelect } from "./import-locale-select";
import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";

/** Step 1 of an import: where each language of the file is saved, and with which status. */
export function MapLocalesStep({
  locales,
  localeCoverage,
  chosenMapping,
  initialOptions,
  previewing,
  cancelling,
  onPreview,
  onCancel,
  failure,
}: {
  locales: MemoryImportFileLocale[];
  /** The memory's own locales. A memory without any is empty, so nothing can be a duplicate. */
  localeCoverage: string[];
  chosenMapping: MemoryImportLocaleMapping | null;
  initialOptions: MemoryImportOptions;
  previewing: boolean;
  cancelling: boolean;
  onPreview: (choices: MemoryImportChoices) => void;
  onCancel: () => void;
  failure?: ReactNode;
}) {
  const intl = useIntl();
  const [mapping, setMapping] = useState(() =>
    initialMemoryImportLocaleMapping(locales, chosenMapping),
  );
  const [options, setOptions] = useState(initialOptions);
  const busy = previewing || cancelling;
  const keepsUnits = memoryImportMappingKeepsUnits(locales, mapping);
  const localeOptions = memoryLocaleOptions([
    ...localeCoverage,
    ...locales.map(({ locale }) => locale),
  ]);

  return (
    <Section
      title={<FormattedMessage {...messages.mapTitle} />}
      description={<FormattedMessage {...messages.mapDescription} />}
      actions={
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage {...messages.stepMap} />
        </Text>
      }
    >
      <Rows spacing="3u">
        <Table
          frame="outline"
          stackBelow="small"
          aria-label={intl.formatMessage(messages.mapTitle)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.fileLocaleColumn} />
              </TableHead>
              <TableHead numeric width="narrow">
                <FormattedMessage {...messages.unitsColumn} />
              </TableHead>
              <TableHead width="half">
                <FormattedMessage {...messages.saveAsColumn} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {locales.map((fileLocale) => {
              const language = formatLocaleDisplayName(intl, fileLocale.locale);
              return (
                <TableRow key={fileLocale.locale}>
                  <TableRowHeader>
                    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                      <Language locale={fileLocale.locale} />
                      {fileLocale.sourceUnits > 0 ? (
                        <Badge variant="secondary">
                          <FormattedMessage {...messages.sourceLanguage} />
                        </Badge>
                      ) : null}
                    </Row>
                  </TableRowHeader>
                  <TableCell numeric label={<FormattedMessage {...messages.unitsColumn} />}>
                    {intl.formatNumber(fileLocale.sourceUnits + fileLocale.targetUnits)}
                  </TableCell>
                  <TableCell label={<FormattedMessage {...messages.saveAsColumn} />}>
                    <ImportLocaleSelect
                      label={intl.formatMessage(messages.saveLocaleAs, { language })}
                      value={mapping[fileLocale.locale] ?? null}
                      locales={localeOptions}
                      disabled={busy}
                      onValueChange={(locale) =>
                        setMapping((current) => ({ ...current, [fileLocale.locale]: locale }))
                      }
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <MemoryImportOptionsFields
          value={options}
          disabled={busy}
          showConflictMode={localeCoverage.length > 0}
          onValueChange={setOptions}
        />
        <Rows spacing="1u">
          {keepsUnits ? null : (
            <Text role="status" size="small" tone="subtle">
              <FormattedMessage {...messages.nothingKept} />
            </Text>
          )}
          {failure}
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              type="button"
              pending={previewing}
              disabled={busy || !keepsUnits}
              onClick={() => onPreview({ ...options, localeMapping: mapping })}
            >
              <FormattedMessage {...messages.preview} />
            </Button>
            <Button
              type="button"
              variant="quiet"
              pending={cancelling}
              disabled={busy}
              onClick={onCancel}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
          </Row>
        </Rows>
      </Rows>
    </Section>
  );
}
