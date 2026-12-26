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
import { NoValue } from "@/components/ui/no-value";
import { Column } from "@/components/ui/layout/column";
import { useMemo, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  glossaryGenderValues,
  glossaryPartOfSpeechValues,
  glossaryTermStatusValues,
  glossaryTermTypeValues,
  type GlossaryPartOfSpeech,
  type GlossaryTermStatus,
  type GlossaryTermType,
} from "@/lib/glossary/glossary-term-properties";
import { cn } from "@/lib/primitives/cn";

import { glossaryTermPropertyPickersMessages as messages } from "./glossary-term-property-pickers.messages";

export type GlossaryTermMetadataDraft = {
  partOfSpeech: string;
  gender: string | null;
  termType: string | null;
  status: GlossaryTermStatus;
};

const genderOptions = glossaryGenderValues;
const termTypeOptions = glossaryTermTypeValues;
const partOfSpeechOptions = glossaryPartOfSpeechValues;
const statusOptions = glossaryTermStatusValues;

export function readableEnumLabel(value: string) {
  const label = value.replace(/_/g, " ");
  return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : label;
}

const partOfSpeechMarks: Record<string, string> = {
  noun: "N",
  "proper noun": "PN",
  verb: "V",
  auxiliary: "Aux",
  adjective: "Adj",
  adverb: "Adv",
  pronoun: "Pro",
  adposition: "Adp",
  preposition: "Prep",
  conjunction: "Conj",
  "coordinating conjunction": "CConj",
  "subordinating conjunction": "SConj",
  determiner: "Det",
  interjection: "Int",
  numeral: "Num",
  particle: "Part",
  article: "Art",
  abbreviation: "Abbr",
  phrase: "Phr",
  other: "Other",
};

function partOfSpeechMark(value: string) {
  return partOfSpeechMarks[value.trim().toLowerCase()] ?? "Other";
}

const genderMarks: Record<string, string> = {
  masculine: "M",
  feminine: "F",
  neuter: "N",
  other: "O",
};

function genderMark(value: string) {
  return genderMarks[value.trim().toLowerCase()] ?? "O";
}

const termTypeMarks: Record<GlossaryTermType, string> = {
  "full form": "FF",
  acronym: "AC",
  abbreviation: "AB",
  "short form": "SF",
  phrase: "PH",
  variant: "VAR",
};

const termTypeDescriptionMessages: Record<GlossaryTermType, MessageDescriptor> = {
  "full form": messages.termTypeFullFormDescription,
  acronym: messages.termTypeAcronymDescription,
  abbreviation: messages.termTypeAbbreviationDescription,
  "short form": messages.termTypeShortFormDescription,
  phrase: messages.termTypePhraseDescription,
  variant: messages.termTypeVariantDescription,
};

function termTypeMark(value: string) {
  return termTypeMarks[value.trim().toLowerCase() as GlossaryTermType] ?? "VAR";
}

/** The badge color of a term's status. */
export const GLOSSARY_TERM_STATUS_INTENTS = {
  preferred: "success",
  admitted: "info",
  draft: "warning",
  not_recommended: "destructive",
  obsolete: "neutral",
} as const satisfies Record<GlossaryTermStatus, SemanticIntent>;

function TermMark({ mark }: { mark: string }) {
  return (
    <Badge variant="outline" size="sm" aria-hidden="true">
      {mark}
    </Badge>
  );
}

function PartOfSpeechMark({ value }: { value: string }) {
  return <TermMark mark={partOfSpeechMark(value)} />;
}

function GenderMark({ value }: { value: string }) {
  return <TermMark mark={genderMark(value)} />;
}

export function PartOfSpeechDisplay({ value }: { value: string | null | undefined }) {
  if (!value) {
    return <NoValue />;
  }

  return (
    <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
      <Column tagName="span" width="2.5rem" alignY="center">
        <Row tagName="span" spacing="0" alignY="center">
          <PartOfSpeechMark value={value} />
        </Row>
      </Column>
      <Text tagName="span" lineClamp={1} size="inherit">
        {readableEnumLabel(value)}
      </Text>
    </Row>
  );
}

export function GenderDisplay({ value }: { value: string | null | undefined }) {
  if (!value) {
    return <NoValue />;
  }

  return (
    <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
      <Column tagName="span" width="2.5rem" alignY="center">
        <Row tagName="span" spacing="0" alignY="center">
          <GenderMark value={value} />
        </Row>
      </Column>
      <Text tagName="span" lineClamp={1} size="inherit">
        {readableEnumLabel(value)}
      </Text>
    </Row>
  );
}

export function TermTypeDisplay({ value }: { value: string | null | undefined }) {
  if (!value) {
    return <NoValue />;
  }

  return (
    <Text tagName="span" lineClamp={1} size="inherit">
      {readableEnumLabel(value)}
    </Text>
  );
}

export function TermStatusIcon({
  status,
  className,
}: {
  status: GlossaryTermStatus;
  className?: string;
}) {
  const iconClassName = cn("size-4 shrink-0", className);

  if (status === "preferred") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={iconClassName} aria-hidden="true">
        <circle cx="8" cy="8" r="7" className="fill-success" />
        <path
          d="m5 8.2 2 2 4-4"
          stroke="white"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === "admitted") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={iconClassName} aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-info" strokeWidth="1.75" />
        <circle cx="8" cy="8" r="2.25" className="fill-info" />
      </svg>
    );
  }

  if (status === "draft") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={iconClassName} aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-warning" strokeWidth="1.75" />
        <path d="M8 2a6 6 0 0 1 0 12Z" className="fill-warning" />
      </svg>
    );
  }

  if (status === "not_recommended") {
    return (
      <svg viewBox="0 0 16 16" fill="none" className={iconClassName} aria-hidden="true">
        <circle cx="8" cy="8" r="6" className="stroke-destructive" strokeWidth="1.75" />
        <path
          d="M5.5 8h5"
          className="stroke-destructive"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 16 16" fill="none" className={iconClassName} aria-hidden="true">
      <circle cx="8" cy="8" r="7" className="fill-neutral" />
      <path d="m5.5 5.5 5 5m0-5-5 5" stroke="white" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function StatusLabel({
  status,
  className,
}: {
  status: GlossaryTermStatus;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <TermStatusIcon status={status} />
      <Text tagName="span" size="inherit">
        {readableEnumLabel(status)}
      </Text>
    </span>
  );
}

function partOfSpeechOptionsFor(value: string) {
  return value && !partOfSpeechOptions.includes(value as GlossaryPartOfSpeech)
    ? [value, ...partOfSpeechOptions]
    : partOfSpeechOptions;
}

export function PartOfSpeechPicker({
  value,
  onValueChange,
  disabled = false,
  showName = false,
}: {
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  /** Says what it is while it is empty, where no column heading does. */
  showName?: boolean;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const options = useMemo(() => partOfSpeechOptionsFor(value), [value]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setSearch("");
    }
  };

  const selectValue = (nextValue: string) => {
    onValueChange(nextValue);
    handleOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.pickerName, {
              name: intl.formatMessage(messages.partOfSpeechLabel),
              value: value ? readableEnumLabel(value) : intl.formatMessage(messages.notSet),
            })}
            size="sm"
            width="shrink"
            weight="regular"
          />
        }
      >
        {value ? (
          <Text tagName="span" lineClamp={1} size="inherit">
            {readableEnumLabel(value)}
          </Text>
        ) : (
          <Text tagName="span" lineClamp={1} tone="subtle" size="inherit">
            {intl.formatMessage(showName ? messages.partOfSpeechLabel : messages.setValue)}
          </Text>
        )}
        <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={4} padding="0">
        <Command query={search} onQueryChange={setSearch}>
          <CommandInput placeholder={intl.formatMessage(messages.partOfSpeechSearchPlaceholder)} />
          <CommandList aria-label={intl.formatMessage(messages.partOfSpeechLabel)}>
            <CommandGroup>
              <CommandItems
                items={options}
                search={(option) => ({
                  label: readableEnumLabel(option),
                  keywords: [partOfSpeechMark(option)],
                })}
              >
                {(option) => (
                  <CommandItem
                    key={option}
                    value={option}
                    checked={value === option}
                    aria-label={readableEnumLabel(option)}
                    onSelect={() => selectValue(option)}
                  >
                    <PartOfSpeechDisplay value={option} />
                  </CommandItem>
                )}
              </CommandItems>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>{intl.formatMessage(messages.partOfSpeechNoMatches)}</CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function GenderPicker({
  value,
  onValueChange,
  disabled = false,
  showName = false,
}: {
  value: string;
  onValueChange: (value: string | null) => void;
  disabled?: boolean;
  /** Says what it is while it is empty, where no column heading does. */
  showName?: boolean;
}) {
  const intl = useIntl();

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger
        showIcon={false}
        aria-label={intl.formatMessage(messages.pickerName, {
          name: intl.formatMessage(messages.genderLabel),
          value: value ? readableEnumLabel(value) : intl.formatMessage(messages.notSet),
        })}
        variant="ghost"
        size="sm"
      >
        {value ? (
          <Text tagName="span" lineClamp={1} size="inherit">
            {readableEnumLabel(value)}
          </Text>
        ) : (
          <Text tagName="span" lineClamp={1} tone="subtle" size="inherit">
            {intl.formatMessage(showName ? messages.genderLabel : messages.setValue)}
          </Text>
        )}
        <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </SelectTrigger>
      <SelectContent width="content" align="start" alignItemWithTrigger={false}>
        {genderOptions.map((option) => (
          <SelectItem key={option} value={option} label={readableEnumLabel(option)}>
            <GenderDisplay value={option} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TermTypePicker({
  value,
  onValueChange,
  disabled = false,
  showName = false,
}: {
  value: string;
  onValueChange: (value: string | null) => void;
  disabled?: boolean;
  /** Says what it is while it is empty, where no column heading does. */
  showName?: boolean;
}) {
  const intl = useIntl();

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger
        showIcon={false}
        aria-label={intl.formatMessage(messages.pickerName, {
          name: intl.formatMessage(messages.typeLabel),
          value: value ? readableEnumLabel(value) : intl.formatMessage(messages.notSet),
        })}
        variant="ghost"
        size="sm"
      >
        {value ? (
          <Text tagName="span" lineClamp={1} size="inherit">
            {readableEnumLabel(value)}
          </Text>
        ) : (
          <Text tagName="span" lineClamp={1} tone="subtle" size="inherit">
            {intl.formatMessage(showName ? messages.typeLabel : messages.setValue)}
          </Text>
        )}
        <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </SelectTrigger>
      <SelectContent width="content" align="start" alignItemWithTrigger={false}>
        {termTypeOptions.map((option) => (
          <SelectItem key={option} value={option} label={readableEnumLabel(option)}>
            <span className="flex min-w-0 items-start gap-2 whitespace-normal">
              <span className="flex w-10 shrink-0 pt-0.5">
                <TermMark mark={termTypeMark(option)} />
              </span>
              <Box tagName="span" minWidth="0">
                <Text tagName="span" display="block" size="inherit">
                  {readableEnumLabel(option)}
                </Text>
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  {intl.formatMessage(termTypeDescriptionMessages[option])}
                </Text>
              </Box>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TermStatusPicker({
  value,
  onValueChange,
  disabled = false,
  "aria-label": ariaLabel,
}: {
  value: GlossaryTermStatus;
  onValueChange: (value: GlossaryTermStatus) => void;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(nextValue) => {
        if (nextValue) {
          onValueChange(nextValue as GlossaryTermStatus);
        }
      }}
      disabled={disabled}
    >
      <SelectTrigger showIcon={false} variant="ghost" size="sm" aria-label={ariaLabel}>
        <SelectValue>
          <StatusLabel status={value} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {statusOptions.map((option) => (
          <SelectItem key={option} value={option}>
            <StatusLabel status={option} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function GlossaryTermMetadataFields({
  value,
  onChange,
  disabled = false,
}: {
  value: GlossaryTermMetadataDraft;
  onChange: (value: GlossaryTermMetadataDraft) => void;
  disabled?: boolean;
}) {
  const intl = useIntl();

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <TermStatusPicker
        value={value.status}
        onValueChange={(status) => onChange({ ...value, status })}
        disabled={disabled}
        aria-label={intl.formatMessage(messages.statusLabel)}
      />
      <GenderPicker
        showName
        value={value.gender ?? ""}
        onValueChange={(gender) => onChange({ ...value, gender })}
        disabled={disabled}
      />
      <TermTypePicker
        showName
        value={value.termType ?? ""}
        onValueChange={(termType) => onChange({ ...value, termType })}
        disabled={disabled}
      />
      <PartOfSpeechPicker
        showName
        value={value.partOfSpeech}
        onValueChange={(partOfSpeech) => onChange({ ...value, partOfSpeech })}
        disabled={disabled}
      />
    </Row>
  );
}

export function glossaryTermMetadataToPayload(metadata: GlossaryTermMetadataDraft) {
  return {
    status: metadata.status,
    ...(metadata.gender ? { gender: metadata.gender as (typeof genderOptions)[number] } : {}),
    ...(metadata.termType
      ? { termType: metadata.termType as (typeof termTypeOptions)[number] }
      : {}),
    ...(metadata.partOfSpeech ? { partOfSpeech: metadata.partOfSpeech } : {}),
  };
}
