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
import { FloppyDiskIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { useRef, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  OptionCheckbox,
  OptionInput,
  OptionText,
  OptionMultiSelect,
  OptionRow,
  OptionSelect,
} from "@/components/ui/option-row";
import { SortableArrows, SortableHandle, SortableList } from "@/components/ui/sortable-list";

import {
  CUSTOM_FIELD_TYPES,
  isSelectField,
  MAX_FIELD_DESCRIPTION,
  MAX_FIELD_NAME,
  MAX_FIELD_OPTIONS,
  MAX_OPTION_LENGTH,
  type CustomField,
  type CustomFieldDraft,
  type CustomFieldTarget,
  type CustomFieldType,
} from "./custom-field";
import { definingFieldsMessages as messages } from "./defining-fields.messages";
import { fieldTypes } from "./field-type";

/** A choice in the form. `rowId` keeps its place while people type, `id` is what values point to. */
type ChoiceRow = { rowId: string; id?: string; value: string };

type Form = Omit<CustomFieldDraft, "options" | "usedOn"> & {
  choices: ChoiceRow[];
  usedOn: ReadonlySet<CustomFieldTarget>;
};

let lastRow = 0;
const choiceRow = (value = "", id?: string): ChoiceRow => ({
  rowId: `choice-${(lastRow += 1)}`,
  id,
  value,
});

const startForm = (field: CustomField | null, usedOn: readonly CustomFieldTarget[]): Form => ({
  name: field?.name ?? "",
  type: field?.type ?? "text",
  description: field?.description ?? "",
  required: field?.required ?? false,
  usedOn: new Set(field?.usedOn ?? usedOn),
  choices: field?.options.length
    ? field.options.map((option) => choiceRow(option.value, option.id))
    : [choiceRow()],
});

const sameText = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Makes a field, or changes one. The type of a field that exists stays, because values depend on it. */
export function FieldDialog({
  open,
  field = null,
  usedOn,
  otherNames,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  /** The field to change. Null makes a new one. */
  field?: CustomField | null;
  /** Where a new field starts out being used. */
  usedOn: readonly CustomFieldTarget[];
  /** The names of the other fields. Two fields with one name could not be told apart. */
  otherNames: readonly string[];
  isSaving: boolean;
  /** Why the last save didn't work. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: CustomFieldDraft) => void;
}) {
  const intl = useIntl();
  const [form, setForm] = useState(() => startForm(field, usedOn));
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(startForm(field, usedOn));
      setTried(false);
    }
  }
  const change = (next: Partial<Form>) => setForm((now) => ({ ...now, ...next }));

  const isSelect = isSelectField(form);
  const filled = form.choices.filter((choice) => choice.value.trim());
  const nameError = !form.name.trim()
    ? messages.nameMissing
    : otherNames.some((name) => sameText(name, form.name))
      ? messages.nameTaken
      : null;
  const repeated = filled.some((choice, index) =>
    filled.slice(0, index).some((earlier) => sameText(earlier.value, choice.value)),
  );
  const choicesError = !isSelect
    ? null
    : filled.length === 0
      ? messages.choicesMissing
      : repeated
        ? messages.choicesRepeated
        : null;
  const usedOnError = form.usedOn.size === 0 ? messages.usedOnMissing : null;
  const shown = (error: typeof messages.nameMissing | null) =>
    tried && error ? intl.formatMessage(error) : undefined;

  const keptIds = new Set(filled.map((choice) => choice.id));
  const removed = field?.options.filter((option) => !keptIds.has(option.id)) ?? [];
  const leaves = (["job", "project"] as const).filter(
    (target) => field?.usedOn.includes(target) && !form.usedOn.has(target),
  );
  const type = fieldTypes[form.type];
  const TypeIcon = type.icon;

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!isSaving) onOpenChange(next);
      }}
      title={<FormattedMessage {...(field ? messages.editTitle : messages.newTitle)} />}
      description={<FormattedMessage {...messages.dialogDescription} />}
      submitIcon={
        field ? <FloppyDiskIcon data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />
      }
      submitLabel={<FormattedMessage {...(field ? messages.saveField : messages.addField)} />}
      pending={isSaving}
      failure={failure}
      warning={
        removed.length > 0 ? (
          <FormattedMessage
            {...messages.choicesRemoved}
            values={{
              count: removed.length,
              names: intl.formatList(
                removed.slice(0, 3).map((option) => option.value),
                { type: "unit" },
              ),
            }}
          />
        ) : leaves.length > 0 && form.usedOn.size > 0 ? (
          <FormattedMessage
            {...(leaves[0] === "job" ? messages.leavesJobs : messages.leavesProjects)}
          />
        ) : undefined
      }
      onSubmit={() => {
        setTried(true);
        if (nameError || choicesError || usedOnError) return;
        onSubmit({
          name: form.name.trim(),
          type: form.type,
          description: form.description.trim(),
          required: form.required,
          usedOn: (["project", "job"] as const).filter((target) => form.usedOn.has(target)),
          options: isSelect
            ? filled.map(({ id, value }) => ({ ...(id ? { id } : {}), value: value.trim() }))
            : [],
        });
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.name)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={form.name}
        maxLength={MAX_FIELD_NAME}
        disabled={isSaving}
        error={shown(nameError)}
        onValueChange={(name) => change({ name })}
      />
      <OptionRow
        label={<FormattedMessage {...messages.type} />}
        help={<FormattedMessage {...(field ? messages.typeFixed : type.hint)} />}
      >
        {field ? (
          <Box display="flex" alignY="center" spacing="1u" minHeight="control" paddingStart="1u">
            <TypeIcon aria-hidden className="size-4" />
            <FormattedMessage {...type.label} />
          </Box>
        ) : (
          <OptionSelect<CustomFieldType>
            label={intl.formatMessage(messages.type)}
            value={form.type}
            disabled={isSaving}
            onValueChange={(next) => change({ type: next })}
            options={CUSTOM_FIELD_TYPES.map((value) => {
              const { icon: OptionIcon, label } = fieldTypes[value];
              return {
                value,
                label: intl.formatMessage(label),
                icon: <OptionIcon className="size-4" />,
              };
            })}
          />
        )}
      </OptionRow>
      {isSelect ? (
        <OptionRow
          label={<FormattedMessage {...messages.choices} />}
          help={<FormattedMessage {...messages.choicesHelp} />}
          error={shown(choicesError)}
        >
          <ChoiceList
            choices={form.choices}
            disabled={isSaving}
            invalid={tried && choicesError !== null}
            onChange={(choices) => change({ choices })}
          />
        </OptionRow>
      ) : null}
      <OptionRow label={<FormattedMessage {...messages.usedOn} />} error={shown(usedOnError)}>
        <OptionMultiSelect<CustomFieldTarget>
          label={intl.formatMessage(messages.usedOn)}
          value={form.usedOn}
          empty={intl.formatMessage(messages.usedOnNothing)}
          disabled={isSaving}
          options={[
            { value: "job", label: intl.formatMessage(messages.jobs) },
            { value: "project", label: intl.formatMessage(messages.projects) },
          ]}
          onValueChange={(next) => change({ usedOn: next })}
        />
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.required} />}>
        <OptionCheckbox
          checked={form.required}
          disabled={isSaving}
          onCheckedChange={(required) => change({ required })}
        >
          <FormattedMessage {...messages.requiredHelp} />
        </OptionCheckbox>
      </OptionRow>
      <OptionRow label={<FormattedMessage {...messages.help} />}>
        <OptionText
          label={intl.formatMessage(messages.help)}
          placeholder={intl.formatMessage(messages.helpPlaceholder)}
          maxLength={MAX_FIELD_DESCRIPTION}
          value={form.description}
          disabled={isSaving}
          onValueChange={(description) => change({ description })}
        />
      </OptionRow>
    </FormDialog>
  );
}

/** The choices, one in each line. A list pasted from a sheet or a text fills a line for each. */
function ChoiceList({
  choices,
  disabled,
  invalid,
  onChange,
}: {
  choices: readonly ChoiceRow[];
  disabled: boolean;
  invalid: boolean;
  onChange: (choices: ChoiceRow[]) => void;
}) {
  const intl = useIntl();
  const list = useRef<HTMLDivElement>(null);
  const focus = (index: number) =>
    requestAnimationFrame(() => list.current?.querySelectorAll("input")[index]?.focus());
  const full = choices.length >= MAX_FIELD_OPTIONS;

  const addAfter = (index: number) => {
    if (full) return;
    onChange([...choices.slice(0, index + 1), choiceRow(), ...choices.slice(index + 1)]);
    focus(index + 1);
  };
  const remove = (index: number) => {
    const next = choices.filter((_, other) => other !== index);
    onChange(next.length > 0 ? next : [choiceRow()]);
    focus(Math.max(0, index - 1));
  };
  const paste = (index: number, text: string) => {
    const lines = text
      .split(/[\r\n\t]+/)
      .map((line) => line.trim().slice(0, MAX_OPTION_LENGTH))
      .filter(Boolean);
    const current = choices[index]!;
    const room = MAX_FIELD_OPTIONS - choices.length;
    const [first = "", ...rest] = current.value.trim() ? ["", ...lines] : lines;
    onChange([
      ...choices.slice(0, index),
      current.value.trim() ? current : { ...current, value: first },
      ...rest.slice(0, room).map((line) => choiceRow(line)),
      ...choices.slice(index + 1),
    ]);
    focus(index + Math.min(rest.length, room));
  };

  return (
    <Box width="full">
      <Rows spacing="0.5u" ref={list}>
        <SortableList
          maxHeight="medium"
          spacing="0"
          disabled={disabled}
          items={choices}
          keyOf={(choice) => choice.rowId}
          nameOf={(choice, index) =>
            choice.value.trim() ||
            intl.formatMessage(messages.choiceNumber, { position: index + 1 })
          }
          onReorder={onChange}
        >
          {(choice, index) => {
            const position = index + 1;
            return (
              <Row
                spacing="0.5u"
                alignY="center"
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text/plain");
                  if (!/[\r\n\t]/.test(text.trim())) return;
                  event.preventDefault();
                  paste(index, text);
                }}
              >
                <SortableHandle />
                <OptionInput
                  label={intl.formatMessage(messages.choiceNumber, { position })}
                  width="full"
                  placeholder={
                    index === 0 ? intl.formatMessage(messages.choicePlaceholder) : undefined
                  }
                  maxLength={MAX_OPTION_LENGTH}
                  value={choice.value}
                  disabled={disabled}
                  invalid={invalid && !choice.value.trim() && choices.length === 1}
                  onValueChange={(value) =>
                    onChange(choices.map((row) => (row === choice ? { ...row, value } : row)))
                  }
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    // Enter goes on to the next choice, and Command or Control with it still saves.
                    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
                      event.preventDefault();
                      if (choice.value.trim()) addAfter(index);
                    }
                    if (event.key === "Backspace" && !choice.value && choices.length > 1) {
                      event.preventDefault();
                      remove(index);
                    }
                  }}
                />
                <SortableArrows />
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-sm"
                  disabled={disabled || (choices.length === 1 && !choice.value)}
                  aria-label={intl.formatMessage(messages.removeChoice, {
                    choice: choice.value.trim() || String(position),
                  })}
                  onClick={() => remove(index)}
                >
                  <XIcon />
                </Button>
              </Row>
            );
          }}
        </SortableList>
        <Button
          type="button"
          variant="quiet"
          size="sm"
          width="content"
          disabled={disabled || full}
          onClick={() => addAfter(choices.length - 1)}
        >
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addChoice} />
        </Button>
      </Rows>
    </Box>
  );
}
