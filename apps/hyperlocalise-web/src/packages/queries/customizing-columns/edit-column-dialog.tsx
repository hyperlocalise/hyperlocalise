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
import { useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { FloppyDiskIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { useAction } from "@/hooks/use-action";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueColumnIconPicker } from "@/packages/queries/customizing-columns/issue-column-icon-picker";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { SortableArrows, SortableHandle, SortableList } from "@/components/ui/sortable-list";

import type { IssueSheetColumn } from "@/packages/queries/answering-queries/issue-sheet-column-types";
import { projectIssueColumnEditDialogMessages as messages } from "./edit-column-dialog.messages";
import {
  type ChoiceDraft,
  choiceDrafts,
  choiceProblems,
  optionsFromDrafts,
} from "./column-choices";

/**
 * The name of a column, and the icon and choices of one that the project added. Give it a new `key`
 * each time it opens.
 */
export function EditColumnDialog({
  open,
  onOpenChange,
  column,
  custom,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  column: IssueSheetColumn;
  /** The project added it itself, so its icon and choices can change too. */
  custom: boolean;
  /** An error says why it was not saved, or nothing. */
  onSave: (changes: {
    label: string;
    icon?: string | null;
    config?: { options: { id: string; label: string }[] };
  }) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const hasChoices = custom && column.type === "select";
  const savedChoices = column.config.options ?? [];

  const [name, setName] = useState(column.label);
  const [icon, setIcon] = useState(column.icon);
  const [choices, setChoices] = useState(() => choiceDrafts(savedChoices));
  const [addedCount, setAddedCount] = useState(0);
  const [attempted, setAttempted] = useState(false);

  const label = name.trim();
  const options = optionsFromDrafts(choices);
  const problems = choiceProblems(choices);
  const kinds = new Set(problems.values());
  const nameError = label ? undefined : intl.formatMessage(messages.nameMissing);
  const choicesError = !hasChoices
    ? null
    : options.length === 0
      ? intl.formatMessage(messages.choicesMissing)
      : kinds.has("empty")
        ? intl.formatMessage(messages.choiceNameMissing)
        : kinds.has("repeated")
          ? intl.formatMessage(messages.choiceRepeated)
          : null;
  const removed = savedChoices.filter(({ id }) => !choices.some(({ option }) => option?.id === id));

  function addChoice(index: number) {
    const added: ChoiceDraft = { key: `new-${addedCount}`, label: "" };
    setAddedCount(addedCount + 1);
    setChoices(choices.toSpliced(index, 0, added));
  }

  const save = useAction({
    onStart: failure.clear,
    run: () =>
      onSave({
        label,
        ...(custom ? { icon } : {}),
        ...(hasChoices ? { config: { options } } : {}),
      }),
    onDone: () => onOpenChange(false),
    onFail: (_, error) =>
      failure.show(intl.formatMessage(messages.saveFailed), (error as Error).message),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={failure.notice}
      warning={
        removed.length > 0 ? (
          <FormattedMessage
            {...messages.removed}
            values={{ choices: intl.formatList(removed.map((choice) => choice.label)) }}
          />
        ) : undefined
      }
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError && !choicesError) save.start(undefined);
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.name)}
        placeholder={intl.formatMessage(messages.name)}
        value={name}
        onValueChange={setName}
        error={attempted ? nameError : undefined}
      />
      {custom ? (
        <OptionRow label={<FormattedMessage {...messages.icon} />}>
          <Box paddingStart="1u">
            <IssueColumnIconPicker value={icon} onChange={setIcon} />
          </Box>
        </OptionRow>
      ) : null}
      {hasChoices ? (
        <OptionRow
          label={<FormattedMessage {...messages.choices} />}
          error={attempted ? choicesError : null}
        >
          <SortableList
            spacing="0"
            disabled={save.isPending}
            items={choices}
            keyOf={(choice) => choice.key}
            nameOf={(choice, index) =>
              choice.label.trim() || intl.formatMessage(messages.choice, { number: index + 1 })
            }
            onReorder={setChoices}
          >
            {(choice, index) => {
              const number = intl.formatMessage(messages.choice, { number: index + 1 });
              return (
                <Row spacing="0.5u" alignY="center">
                  <SortableHandle />
                  <OptionInput
                    label={number}
                    width="full"
                    autoFocus={!choice.option}
                    value={choice.label}
                    invalid={attempted && problems.has(choice.key)}
                    onValueChange={(next) =>
                      setChoices(
                        choices.map((entry) =>
                          entry.key === choice.key ? { ...entry, label: next } : entry,
                        ),
                      )
                    }
                    onKeyDown={(event) => {
                      // Enter goes to a new line, as in a list. ⌘Enter saves.
                      if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
                      if (isComposing(event)) return;
                      event.preventDefault();
                      if (choice.label.trim()) addChoice(index + 1);
                    }}
                  />
                  <SortableArrows />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={intl.formatMessage(messages.removeChoice, {
                      choice: choice.label.trim() || number,
                    })}
                    onClick={() => setChoices(choices.filter(({ key }) => key !== choice.key))}
                  >
                    <XIcon />
                  </Button>
                </Row>
              );
            }}
          </SortableList>
          <Button
            type="button"
            variant="ghost"
            size="compact"
            onClick={() => addChoice(choices.length)}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addChoice} />
          </Button>
        </OptionRow>
      ) : null}
    </FormDialog>
  );
}
