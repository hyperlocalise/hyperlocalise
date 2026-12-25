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
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueColumnIconPicker } from "@/packages/queries/customizing-columns/issue-column-icon-picker";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { uniqueIssueSheetColumnKey } from "@/lib/projects/issue-sheet/issue-sheet-csv-import";

import { IssueSheetColumnTypeIcon } from "./issue-sheet-column-type-icon";
import { issueSheetCreateColumnDialogMessages as messages } from "./issue-sheet-create-column-dialog.messages";
import { issueSheetSharedMessages as sharedMessages } from "./issue-sheet-shared.messages";

type ColumnType = "text" | "long_text" | "select" | "user";

const NEW_COLUMN = {
  label: "",
  icon: null as string | null,
  type: "text" as ColumnType,
  choices: "",
};

/** Adds a column of the project to its queries. Its key is made from the name. */
export function IssueSheetCreateColumnDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  existingKeys,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  existingKeys: readonly string[];
  onCreated: (columnId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const failure = useFailureNotice();
  const [column, setColumn] = useState(NEW_COLUMN);
  const [attempted, setAttempted] = useState(false);
  const label = column.label.trim();
  const choices = [
    ...new Set(
      column.choices
        .split(",")
        .map((choice) => choice.trim())
        .filter(Boolean),
    ),
  ];
  const nameError = label ? undefined : intl.formatMessage(messages.nameMissing);
  const choicesError =
    column.type === "select" && choices.length === 0
      ? intl.formatMessage(messages.choicesMissing)
      : null;
  const patch = (next: Partial<typeof NEW_COLUMN>) =>
    setColumn((current) => ({ ...current, ...next }));

  const changeOpen = (next: boolean) => {
    if (!next) {
      setColumn(NEW_COLUMN);
      setAttempted(false);
      failure.clear();
    }
    onOpenChange(next);
  };

  const createColumn = useMutation({
    mutationFn: async () => {
      try {
        return await goSvcClient.issueSheet.columns.create(organizationSlug, projectId, {
          key: uniqueIssueSheetColumnKey(label, new Set(), existingKeys),
          label,
          type: column.type,
          icon: column.icon,
          config:
            column.type === "select"
              ? { options: choices.map((choice) => ({ id: choice, label: choice })) }
              : {},
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, ""), { cause: error });
      }
    },
    onMutate: failure.clear,
    onSuccess: async ({ column: created }) => {
      // The new column shows in the list behind the dialog.
      await onCreated(created.id);
      changeOpen(false);
    },
    onError: (error) => failure.show(intl.formatMessage(messages.createFailed), error.message),
  });

  const typeLabel = intl.formatMessage(messages.type);
  const choicesLabel = intl.formatMessage(messages.choices);
  return (
    <FormDialog
      open={open}
      onOpenChange={changeOpen}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={failure.notice}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.submit} />}
      pending={createColumn.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError && !choicesError) createColumn.mutate();
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.name)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={column.label}
        onValueChange={(next) => patch({ label: next })}
        error={attempted ? nameError : undefined}
      />
      <OptionRow
        label={typeLabel}
        help={
          <FormattedMessage
            {...{
              text: messages.textHelp,
              long_text: messages.longTextHelp,
              select: messages.selectHelp,
              user: messages.userHelp,
            }[column.type]}
          />
        }
      >
        <OptionSelect<ColumnType>
          label={typeLabel}
          value={column.type}
          onValueChange={(type) => patch({ type })}
          options={[
            {
              value: "text",
              label: intl.formatMessage(sharedMessages.columnTypeText),
              icon: <IssueSheetColumnTypeIcon type="text" />,
            },
            {
              value: "long_text",
              label: intl.formatMessage(sharedMessages.columnTypeLongText),
              icon: <IssueSheetColumnTypeIcon type="long_text" />,
            },
            {
              value: "select",
              label: intl.formatMessage(sharedMessages.columnTypeSelect),
              icon: <IssueSheetColumnTypeIcon type="select" />,
            },
            {
              value: "user",
              label: intl.formatMessage(messages.person),
              icon: <IssueSheetColumnTypeIcon type="user" />,
            },
          ]}
        />
      </OptionRow>
      {column.type === "select" ? (
        <OptionRow
          label={choicesLabel}
          error={attempted ? choicesError : null}
          help={<FormattedMessage {...messages.choicesHelp} />}
        >
          <OptionInput
            label={choicesLabel}
            width="full"
            placeholder={intl.formatMessage(messages.choicesPlaceholder)}
            value={column.choices}
            invalid={attempted && Boolean(choicesError)}
            onValueChange={(next) => patch({ choices: next })}
          />
        </OptionRow>
      ) : null}
      <OptionRow label={<FormattedMessage {...messages.icon} />}>
        <Box paddingStart="1u">
          <IssueColumnIconPicker value={column.icon} onChange={(icon) => patch({ icon })} />
        </Box>
      </OptionRow>
    </FormDialog>
  );
}
