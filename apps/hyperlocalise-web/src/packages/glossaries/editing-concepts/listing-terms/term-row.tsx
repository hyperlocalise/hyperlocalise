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
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusDot } from "@/components/ui/status-dot";
import { TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";
import {
  glossaryTermStatusValues,
  type GlossaryTermStatus,
} from "@/lib/glossary/glossary-term-properties";
import {
  GenderDisplay,
  GenderPicker,
  GLOSSARY_TERM_STATUS_INTENTS,
  PartOfSpeechDisplay,
  PartOfSpeechPicker,
  StatusLabel,
  TermTypeDisplay,
  TermTypePicker,
} from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import type { TermDraft } from "../glossary-concept-store";

/** How many columns a row that spans the whole table needs. */
export const TERM_COLUMNS = 6;

export function TermTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>
          <FormattedMessage {...messages.termLabel} />
        </TableHead>
        <TableHead>
          <FormattedMessage {...messages.partOfSpeechLabel} />
        </TableHead>
        <TableHead>
          <FormattedMessage {...messages.genderLabel} />
        </TableHead>
        <TableHead>
          <FormattedMessage {...messages.typeLabel} />
        </TableHead>
        <TableHead>
          <FormattedMessage {...messages.statusLabel} />
        </TableHead>
        <TableHead width="icon" hideLabel>
          <FormattedMessage {...messages.termActionsColumn} />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

/** One term as a row of fields, or as text for people who can't change it. */
export function TermRow({
  draft,
  editable = true,
  changed = false,
  autoFocus,
  required,
  onChange,
  action,
}: {
  draft: TermDraft;
  editable?: boolean;
  /** Marks a term with changes that are not saved. */
  changed?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  onChange: (patch: Partial<TermDraft>) => void;
  action: ReactNode;
}) {
  const intl = useIntl();
  return (
    <TableRow>
      <TableCell>
        {editable ? (
          <Textarea
            size="compact"
            resize="vertical"
            aria-label={intl.formatMessage(messages.termLabel)}
            placeholder={intl.formatMessage(messages.termLabel)}
            autoFocus={autoFocus}
            required={required}
            value={draft.term}
            onChange={(event) =>
              onChange({
                term: event.target.value,
              })
            }
          />
        ) : (
          <Text tagName="span" weight="medium" size="inherit">
            {draft.term}
          </Text>
        )}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.partOfSpeechLabel} />}>
        {editable ? (
          <PartOfSpeechPicker
            value={draft.partOfSpeech}
            onValueChange={(value) =>
              onChange({
                partOfSpeech: value,
              })
            }
          />
        ) : (
          <PartOfSpeechDisplay value={draft.partOfSpeech} />
        )}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.genderLabel} />}>
        {editable ? (
          <GenderPicker
            value={draft.gender ?? ""}
            onValueChange={(value) => onChange({ gender: value })}
          />
        ) : (
          <GenderDisplay value={draft.gender} />
        )}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.typeLabel} />}>
        {editable ? (
          <TermTypePicker
            value={draft.termType ?? ""}
            onValueChange={(value) => onChange({ termType: value })}
          />
        ) : (
          <TermTypeDisplay value={draft.termType} />
        )}
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.statusLabel} />}>
        {editable ? (
          <Select
            value={draft.status}
            onValueChange={(value) =>
              onChange({
                status: (value ?? "draft") as GlossaryTermStatus,
              })
            }
          >
            <SelectTrigger
              aria-label={intl.formatMessage(messages.statusLabel)}
              showIcon={false}
              variant="ghost"
              size="sm"
            >
              <SelectValue>
                <StatusLabel status={draft.status} />
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {glossaryTermStatusValues.map((option) => (
                <SelectItem key={option} value={option}>
                  <StatusLabel status={option} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          // oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is.
          <Badge intent={GLOSSARY_TERM_STATUS_INTENTS[draft.status]} appearance="muted" size="sm">
            <StatusLabel status={draft.status} />
          </Badge>
        )}
      </TableCell>
      <TableCell align="end">
        <Row spacing="1u" alignX="end" alignY="center" width="auto">
          {changed ? <StatusDot tone="success" /> : null}
          {action}
        </Row>
      </TableCell>
    </TableRow>
  );
}

/** Shows or hides the details of a term. */
export function TermDetailsToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const intl = useIntl();
  return (
    <Button
      type="button"
      size="icon-xs"
      variant="outline"
      aria-expanded={open}
      aria-label={intl.formatMessage(open ? messages.collapseTerm : messages.expandTerm)}
      onClick={onToggle}
    >
      <CaretDownIcon className={open ? "" : "-rotate-90"} />
    </Button>
  );
}
